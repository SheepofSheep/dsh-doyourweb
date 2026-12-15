import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import {
  ActivityTracker,
  describeBrowserStep,
  describeDesktopStep,
  isActiveForegroundGuard,
  resolveActivityProgress,
  resolveMatrixPattern,
} from "../src/activity-tracker.js";
import { BrowserEngine } from "../src/engine.js";
import { Applications } from "../src/apps/service.js";
import { installActivity } from "../extension/activity.js";

const root = fileURLToPath(new URL("..", import.meta.url));

test("ActivityTracker tracks session-scoped operations, steps, cancellation and step descriptions", () => {
  const tracker = new ActivityTracker();
  let stopped = false;
  const runA = tracker.begin({
    sessionId: "s-1", channel: "browser", tool: "browser_act",
    targetRef: "dsh-browser://edge/1", targetLabel: "GitHub", targetSublabel: "Edge · github.com",
    action: "准备操作", stepTotal: 2, focusable: true,
  }, { onStop: () => { stopped = true; return true; } });
  const runB = tracker.begin({
    sessionId: "s-2", channel: "desktop", tool: "app_mouse",
    targetRef: "dsh-app://win/1", targetLabel: "Notepad", action: "后台点击",
  });

  runA.step({ index: 1, total: 2, label: "点击「提交」", detail: "#submit" });
  const snap1 = tracker.snapshot({ sessionId: "s-1" });
  assert.equal(snap1.active.length, 1);
  assert.equal(snap1.active[0].targetLabel, "GitHub");
  assert.equal(snap1.active[0].action, "点击「提交」");
  assert.equal(snap1.active[0].stepIndex, 1);
  assert.equal(snap1.active[0].stepTotal, 2);
  assert.equal(snap1.active[0].stoppable, true);
  assert.equal(snap1.active[0].steps.length, 1);
  assert.ok(snap1.active[0].progress > 0 && snap1.active[0].progress < 1);
  runA.update({ foregroundRequired: true, notice: "前台操控中 · 请保持此窗口在前台" });
  assert.equal(tracker.snapshot({ sessionId: "s-1" }).active[0].foregroundRequired, true);
  assert.match(tracker.snapshot({ sessionId: "s-1" }).active[0].notice, /保持此窗口在前台/);

  const stopRes = tracker.stop({ sessionId: "s-1" });
  assert.equal(stopRes.stopped, true);
  assert.equal(stopped, true);
  runA.finish("cancelled", "已停止操作");
  runB.finish("completed");

  const snapAfter = tracker.snapshot({ sessionId: "s-1" });
  assert.equal(snapAfter.active.length, 0);
  assert.equal(snapAfter.recent.length, 1);
  assert.equal(snapAfter.recent[0].status, "cancelled");

  const maskedFill = describeBrowserStep({ op: "fill", value: "super-secret-pass" }, { targetName: "密码", sensitive: true });
  assert.doesNotMatch(maskedFill.detail, /super-secret-pass/);
  assert.match(maskedFill.badge, /密码/);

  const dragDesc = describeDesktopStep("drag", { from_x: 10, from_y: 20, to_x: 200, to_y: 180 }, { foreground: false });
  assert.match(dragDesc.action, /拖拽窗口内容/);
  assert.match(dragDesc.detail, /\(10, 20\) → \(200, 180\)/);
  assert.equal(dragDesc.op, "drag");

  // Single-source-of-truth domain helpers: progress, matrix pattern, and active-only foreground guard.
  assert.equal(resolveActivityProgress({ status: "running", progress: 0 }), 0);
  assert.equal(resolveActivityProgress({ status: "running", stepIndex: 2, stepTotal: 2 }), 83);
  assert.equal(resolveActivityProgress({ status: "completed", progress: 0.2 }), 100);
  assert.equal(resolveMatrixPattern({ status: "running", op: "read" }), "scan");
  assert.equal(resolveMatrixPattern({ status: "running", op: "fill" }), "flow");
  assert.equal(resolveMatrixPattern({ status: "running", op: "click" }), "pulse");
  assert.equal(resolveMatrixPattern({ status: "waiting", op: "click" }), "waiting");
  assert.equal(resolveMatrixPattern({ status: "completed" }), "completed");
  assert.equal(resolveMatrixPattern({ status: "failed" }), "failed");
  assert.equal(isActiveForegroundGuard({ status: "running", foregroundRequired: true }), true);
  assert.equal(isActiveForegroundGuard({ status: "waiting", notice: "请确认" }), true);
  assert.equal(isActiveForegroundGuard({ status: "failed", foregroundRequired: true, notice: "前台操控中" }), false);
  assert.equal(isActiveForegroundGuard({ status: "completed", foregroundRequired: true, notice: "前台操控中" }), false);
  tracker.close();
});

test("BrowserEngine updates isolated-world HUD, hides HUD during capture, and cancels via ActivityTracker", async () => {
  const tracker = new ActivityTracker();
  const cdpCalls = [];
  const notifications = [];
  let releaseClick;
  const clickStarted = new Promise(resolve => { releaseClick = resolve; });
  let screenshotSawHidden = false;
  let hudHidden = false;

  const page = {
    evaluate: async () => ({ epoch: 1, url: "https://example.com" }),
    title: async () => "Demo",
    url: () => "https://example.com",
    screenshot: async () => {
      screenshotSawHidden = hudHidden;
      return Buffer.from("png");
    },
    locator: () => ({
      ariaSnapshot: async () => '- button "Submit" [ref=e1]',
      boundingBox: async () => ({ x: 100, y: 120, width: 80, height: 32 }),
      evaluate: async () => ({ name: "Submit", sensitive: false }),
      click: async ({ signal }) => {
        releaseClick();
        await new Promise((resolve, reject) => {
          if (signal?.aborted) return reject(signal.reason);
          signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      },
    }),
  };

  const bridge = {
    resolve: () => ({ tab: { title: "Demo", url: "https://example.com", browser: "Edge" } }),
    page: async () => page,
    cdp: () => ({
      send: async (method, params) => {
        cdpCalls.push({ method, params });
        if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "f1" } } };
        if (method === "Page.createIsolatedWorld") return { executionContextId: 42 };
        if (method === "Runtime.evaluate") {
          if (params.expression.includes("setHidden(true)")) hudHidden = true;
          if (params.expression.includes("setHidden(false)")) hudHidden = false;
          return { result: { value: true } };
        }
        return {};
      },
      detach: async () => {},
    }),
    notifyActivity: (ref, state) => notifications.push({ ref, state }),
  };

  const engine = new BrowserEngine(bridge, { activity: tracker, artifactDir: path.join(root, ".local", "test-captures") });
  const read = await engine.read("dsh-browser://edge/1", { sessionId: "s-1" });

  // Capture must hide HUD while screenshot runs and restore afterward.
  await engine.capture("dsh-browser://edge/1", { sessionId: "s-1", pageAccess: { assertUrl() {} } });
  assert.equal(screenshotSawHidden, true);
  assert.equal(hudHidden, false);

  // Start an in-flight click and stop it via ActivityTracker.
  const actPromise = engine.act("dsh-browser://edge/1", {
    sessionId: "s-1",
    snapshot: read.snapshot,
    observe: "summary",
    steps: [{ op: "click", ref: "e1" }],
  });
  await clickStarted;
  const live = tracker.snapshot({ sessionId: "s-1" });
  assert.equal(live.active.length, 1);
  assert.match(live.active[0].action, /点击「Submit」/);
  assert.equal(cdpCalls.some(c => c.method === "Runtime.evaluate" && c.params?.expression?.includes('"ripple":true')), true);
  assert.equal(notifications.some(n => n.state.active && n.state.action?.includes("Submit")), true);

  assert.equal(tracker.stop({ sessionId: "s-1" }).stopped, true);
  const res = await actPromise;
  assert.equal(res.cancelled, true);
  assert.equal(tracker.snapshot({ sessionId: "s-1" }).active.length, 0);
  assert.equal(tracker.snapshot({ sessionId: "s-1" }).recent[0].status, "cancelled");
  assert.equal(notifications.at(-1).state.active, false);
  tracker.close();
});

test("Applications desktop actions drive ActivityTracker and DesktopOverlay and hide overlay before screenshots", async () => {
  const tracker = new ActivityTracker();
  const overlayEvents = [];
  const overlay = {
    show: state => overlayEvents.push({ type: "show", ...state }),
    hide: async sync => overlayEvents.push({ type: "hide", sync: !!sync }),
    close: () => overlayEvents.push({ type: "close" }),
  };
  const app = { ref: "dsh-app://win/1", pid: 100, windowId: "200", started: "1", name: "paint", displayName: "Paint", title: "Canvas", x: 100, y: 50, width: 800, height: 600, minimized: false };
  const inventory = {
    resolve: async () => app,
    ensureWindow: async () => app,
    showWindow: async () => true,
  };
  const tools = new Map([
    ["get_window_state", { name: "get_window_state", inputSchema: { properties: { pid: { type: "number" }, window_id: { type: "string" }, include_screenshot: { type: "boolean" }, include_accessibility_tree: { type: "boolean" } } } }],
    ["click", { name: "click", inputSchema: { properties: { pid: { type: "number" }, window_id: { type: "string" }, x: { type: "number" }, y: { type: "number" }, delivery_mode: { type: "string" } } } }],
  ]);
  const transport = {
    tools,
    connect: async () => {},
    close: async () => {},
    call: async (tool, args) => {
      if (tool === "get_window_state") {
        return {
          structuredContent: { snapshot_id: "snap-1", window_bounds: { x: 100, y: 50, w: 800, h: 600 }, screenshot_width: 800, screenshot_height: 600, elements: [] },
          content: args.include_screenshot ? [{ type: "image", data: Buffer.from("png").toString("base64"), mimeType: "image/png" }] : [],
        };
      }
      return { structuredContent: { effect: "applied", delivery: { delivered_count: 1 } }, content: [] };
    },
  };

  const apps = new Applications({
    home: path.join(root, ".local", "test-apps-overlay"),
    inventory,
    activity: tracker,
    overlay,
    connect: () => transport,
  });
  // Pre-approve cua-driver connection directly so test focuses on desktop visual signaling.
  apps.connections.set("conn-1", { id: "conn-1", app: app.ref, session: "s-app", candidate: { id: "cua-driver", kind: "desktop", label: "Cua Driver" }, transport });

  const visualRead = await apps.desktop(app.ref, { screenshot: true }, { session: "s-app" });
  assert.ok(visualRead.snapshot);
  assert.equal(overlayEvents.some(e => e.type === "hide" && e.sync === true), true, "screenshot read hides overlay synchronously");

  overlayEvents.length = 0;
  const clickRes = await apps.mouse(app.ref, { snapshot: visualRead.snapshot, steps: [{ action: "click", x: 200, y: 150 }] }, { session: "s-app" });
  assert.equal(clickRes.status, "completed");
  const clickShow = overlayEvents.find(e => e.type === "show" && e.click);
  assert.ok(clickShow, "mouse click sends screen cursor & ripple coordinates to desktop overlay");
  assert.deepEqual(clickShow.click, { x: 300, y: 200 });
  assert.deepEqual(clickShow.bounds, { x: 100, y: 50, width: 800, height: 600 });
  assert.equal(overlayEvents.at(-1).type, "hide");
  assert.equal(tracker.snapshot({ sessionId: "s-app" }).recent[0].tool, "app_mouse");

  // Foreground operation emits explicit foreground-keep notice on tracker and desktop overlay.
  const visualRead2 = await apps.desktop(app.ref, { screenshot: true, refresh: true }, { session: "s-app" });
  apps.ask = async ({ questions }) => ({ answers: [{ id: questions[0].id, selected: ["允许"] }] });
  overlayEvents.length = 0;
  const fgRes = await apps.mouse(app.ref, { snapshot: visualRead2.snapshot, foreground: true, steps: [{ action: "click", x: 120, y: 90 }] }, { session: "s-app", agent: {} });
  assert.equal(fgRes.status, "completed");
  assert.equal(overlayEvents.some(e => e.type === "show" && /保持此窗口在前台/.test(e.foregroundNotice || "")), true);
  assert.equal(tracker.snapshot({ sessionId: "s-app" }).recent[0].foregroundRequired, true);
  assert.match(tracker.snapshot({ sessionId: "s-app" }).recent[0].notice, /保持此窗口在前台/);

  await apps.close();
  assert.equal(overlayEvents.at(-1).type, "close");
});

test("ActivityDock supports persistent standby, auto-hide, disable switch, custom style and left icon", async () => {
  const result = await build({
    stdin: {
      contents: `
        import { ActivityDock, createDockPreferences, sanitizeDockSettings } from "./src/activity-dock.js";
        import { registerBrowserPanel } from "./src/browser-panel.js";
        import { beginRender, collectEffects } from "./test/fixtures/browser-panel-react.mjs";
        export { registerBrowserPanel, createDockPreferences, sanitizeDockSettings };
        export function renderDock(props) {
          beginRender();
          const expand = node => {
            if (!node || typeof node !== "object") return node;
            if (Array.isArray(node)) return node.map(expand);
            if (typeof node.type === "function") return expand(node.type(node.props || {}));
            if (node.props && "children" in node.props) {
              return { ...node, props: { ...node.props, children: expand(node.props.children) } };
            }
            return node;
          };
          const tree = expand(ActivityDock(props));
          return { tree, effects: collectEffects() };
        }
      `,
      resolveDir: root,
      loader: "js",
    },
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    target: "node22",
    logLevel: "silent",
    plugins: [{
      name: "dock-stubs",
      setup(builder) {
        builder.onResolve({ filter: /^react$/ }, () => ({ path: path.join(root, "test", "fixtures", "browser-panel-react.mjs") }));
        builder.onResolve({ filter: /^@deepseek-ai\/dsh-client-ui-primitives$/ }, () => ({ path: path.join(root, "test", "fixtures", "browser-panel-primitives.mjs") }));
      },
    }],
  });
  const mod = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}#${crypto.randomUUID()}`);

  // Sanitization rejects unsafe SVG data URLs and invalid styles/icon modes.
  const sanitized = mod.sanitizeDockSettings({
    enabled: true, alwaysVisible: false, style: "invalid", iconMode: "image",
    customIconText: "🚀🔥ABC", customIconImage: "data:image/svg+xml;base64,PHN2Zz4=",
  });
  assert.equal(sanitized.style, "glass");
  assert.equal(sanitized.customIconText, "🚀🔥");
  assert.equal(sanitized.customIconImage, "");

  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const dockPreferences = mod.createDockPreferences(storage);
  assert.equal(dockPreferences.get().alwaysVisible, true, "dock defaults to persistent standby mode");

  const stopped = [];
  const service = () => ({
    activity: async () => ({
      ok: true,
      value: {
        revision: 2,
        active: [{
          id: "a1", sessionId: "s1", channel: "desktop", tool: "app_mouse",
          targetRef: "dsh-app://win/9", targetLabel: "DeepSeek Docs", targetSublabel: "窗口 · 前台",
          status: "running", action: "点击「API 文档」", detail: "a.docs", stepIndex: 2, stepTotal: 4, progress: 0.42,
          foregroundRequired: true, notice: "前台操控中 · 请保持此窗口在前台，勿切换或遮挡",
          startedAt: Date.now() - 1200, updatedAt: Date.now(), stoppable: true, focusable: true,
          steps: [{ index: 1, label: "读取页面结构", status: "completed", startedAt: Date.now() - 1200, endedAt: Date.now() - 800 }],
        }],
        recent: [],
      },
    }),
    stopActivity: async req => { stopped.push(req); return { ok: true, value: { stopped: true } }; },
    focus: async () => ({ ok: true, value: { ok: true } }),
  });

  // 1. Default persistent mode renders calm Dot-Matrix standby bar before activity arrives.
  const first = mod.renderDock({ service, sessionId: "s1", dockPreferences });
  const firstSerialized = JSON.stringify(first.tree);
  assert.match(firstSerialized, /"data-status":"idle"/);
  assert.match(firstSerialized, /dyw-dm-grid/);
  assert.match(firstSerialized, /待命/);

  // 2. Run effects to receive live activity + apply custom pill style & emoji icon.
  dockPreferences.save({ style: "pill", iconMode: "emoji", customIconText: "⚡" });
  for (const effect of first.effects) await effect?.();
  await new Promise(resolve => setImmediate(resolve));
  const second = mod.renderDock({ service, sessionId: "s1", dockPreferences });
  const serialized = JSON.stringify(second.tree);
  assert.match(serialized, /"data-variant":"pill"/);
  assert.match(serialized, /"data-guard":"true"/);
  assert.match(serialized, /⚡/);
  assert.match(serialized, /DeepSeek Docs/);
  assert.match(serialized, /点击「API 文档」/);
  assert.match(serialized, /2\/4/);
  assert.match(serialized, /保持此窗口在前台/);
  assert.match(serialized, /dyw-led-rail/);
  assert.match(serialized, /"type":"progress"/);
  assert.match(serialized, /"inert":true/);
  assert.match(serialized, /停止/);

  // 3. Failed/completed records with historical foregroundRequired must NOT raise an active foreground guard.
  const failedService = () => ({
    activity: async () => ({
      ok: true,
      value: {
        revision: 3,
        active: [],
        recent: [{
          id: "f1", sessionId: "s1", channel: "desktop", tool: "app_mouse",
          targetLabel: "WeChat", status: "failed", action: "后台输入被拒绝",
          foregroundRequired: true, notice: "前台操控中 · 请保持此窗口在前台",
          startedAt: Date.now() - 1000, endedAt: Date.now(), updatedAt: Date.now(),
          stoppable: false, focusable: true, steps: [],
        }],
      },
    }),
  });
  dockPreferences.save({ style: "glass", iconMode: "auto" });
  const thirdInit = mod.renderDock({ service: failedService, sessionId: "s1", dockPreferences });
  for (const effect of thirdInit.effects) await effect?.();
  await new Promise(resolve => setImmediate(resolve));
  const third = mod.renderDock({ service: failedService, sessionId: "s1", dockPreferences });
  const failedSerialized = JSON.stringify(third.tree);
  assert.match(failedSerialized, /"data-status":"failed"/);
  assert.doesNotMatch(failedSerialized, /"data-guard":"true"/);
  assert.doesNotMatch(failedSerialized, /保持前台/);

  // 4. Disabling the dock switch hides it completely.
  dockPreferences.save({ enabled: false });
  const disabled = mod.renderDock({ service, sessionId: "s1", dockPreferences });
  assert.equal(disabled.tree, null);
});

test("extension popup displays live activity banner and emphasizes stop button", async () => {
  const source = await readFile(new URL("../extension/popup.js", import.meta.url), "utf8");
  const elements = new Map();
  const element = selector => {
    if (!elements.has(selector)) elements.set(selector, { dataset: {}, listeners: {}, value: "43187", reportValidity: () => true,
      removeAttribute() { delete this.value; },
      addEventListener(type, listener) { this.listeners[type] = listener; } });
    return elements.get(selector);
  };
  let poll;
  const document = { querySelector: element, hidden: false, addEventListener() {} };
  const state = {
    connected: true, availableTabs: 3, controlledTabs: 1, port: 43187,
    currentActivity: { action: "点击「提交」", stepIndex: 2, stepTotal: 5, progress: 0.4, stoppable: true },
  };
  const context = { document, window: { addEventListener() {} }, console,
    chrome: { runtime: { getManifest: () => ({ version: "0.3.0" }), sendMessage: async () => state },
      extension: { isAllowedFileSchemeAccess: async () => true } },
    setInterval: callback => { poll = callback; return 1; }, clearInterval() {} };
  await vm.runInNewContext(`(async () => {${source}\n})()`, context);
  assert.equal(element("#live-activity").hidden, false);
  assert.equal(element("#live-activity-text").textContent, "点击「提交」");
  assert.equal(element("#live-activity-step").hidden, false);
  assert.equal(element("#live-activity-step").textContent, "2/5 · 40%");
  assert.equal(element("#live-activity-progress").value, 40);
  assert.equal(element("#stop-operation").dataset.active, "true");
  assert.match(element("#stop-operation").textContent, /停止并接管/);

  delete state.currentActivity;
  poll(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(element("#live-activity").hidden, true);
  assert.equal(element("#stop-operation").dataset.active, "false");
});

test("installActivity is self-contained and serializable for isolated-world evaluation", () => {
  const source = installActivity.toString();
  assert.match(source, /window\.__dshActivity/);
  assert.match(source, /prefers-color-scheme:dark/);
  assert.match(source, /prefers-reduced-motion/);
  assert.match(source, /setHidden/);
});
