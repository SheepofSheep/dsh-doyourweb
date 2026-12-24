import test from "node:test";
import { EventEmitter } from "node:events";
import assert from "node:assert/strict";
import os from "node:os";
import { watchActivity } from "../src/activity-feed.js";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import {
  ActivityTracker,
  describeBrowserStep,
  isActiveForegroundGuard,
  resolveActivityProgress,
  resolveMatrixPattern,
} from "../src/activity-tracker.js";
import { BrowserEngine } from "../src/engine.js";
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
    sessionId: "s-2", channel: "app", tool: "app_call",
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

  assert.doesNotMatch(JSON.stringify(describeBrowserStep({ op: "fill", value: "private-input" })), /private-input/);
  assert.doesNotMatch(JSON.stringify(describeBrowserStep({ op: "navigate", value: "https://example.com/?private-input" })), /private-input/);
  const maskedFill = describeBrowserStep({ op: "fill", value: "super-secret-pass" }, { targetName: "密码", sensitive: true });
  assert.doesNotMatch(maskedFill.detail, /super-secret-pass/);
  assert.match(maskedFill.badge, /密码/);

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

test("BrowserEngine updates isolated-world HUD, hides HUD during capture, and cancels via ActivityTracker", async t => {
  const artifactDir = await mkdtemp(path.join(os.tmpdir(), "dyw-captures-"));
  t.after(() => rm(artifactDir, { force: true, recursive: true }));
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
      evaluate: async () => ({ name: "Submit", sensitive: false, rect: { x: 100, y: 120, width: 80, height: 32 } }),
      click: async ({ signal }) => {
        releaseClick();
        await new Promise((resolve, reject) => {
          if (signal?.aborted) return reject(signal.reason);
          signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      },
    }),
  };

  const bridge = Object.assign(new EventEmitter(), {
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
  });

  const engine = new BrowserEngine(bridge, { activity: tracker, artifactDir });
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
  const presses = () => cdpCalls.filter(c => c.params?.expression?.startsWith("window.__dshActivity?.press("));
  bridge.emit("mousePressed", "another-tab", 9, 8);
  assert.equal(presses().length, 0);
  bridge.emit("mousePressed", "dsh-browser://edge/1", 123, 132);
  assert.deepEqual(presses().map(c => c.params.expression), ["window.__dshActivity?.press(123,132)"]);
  assert.equal(notifications.some(n => n.state.active && n.state.action?.includes("Submit")), true);

  assert.equal(tracker.stop({ sessionId: "s-1" }).stopped, true);
  const res = await actPromise;
  assert.equal(bridge.listenerCount("mousePressed"), 0);
  assert.equal(res.cancelled, true);
  assert.equal(res.uncertainStep, 0, "an in-flight click may have reached the page");
  assert.equal(tracker.snapshot({ sessionId: "s-1" }).active.length, 0);
  assert.equal(tracker.snapshot({ sessionId: "s-1" }).recent[0].status, "cancelled");
  assert.equal(notifications.at(-1).state.active, false);
  tracker.close();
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
          id: "a1", sessionId: "s1", channel: "app", tool: "app_call",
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
          id: "f1", sessionId: "s1", channel: "app", tool: "app_call",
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

test("dock and panel share one non-overlapping activity request per session and pause when hidden", async t => {
  const previous = globalThis.document;
  const doc = globalThis.document = new EventTarget();
  t.after(() => { globalThis.document = previous; });
  const requests = [];
  const service = () => ({ activity: ({ sessionId }) => new Promise(resolve => requests.push({ sessionId, resolve })) });
  const seen = [];
  const dock = watchActivity(service, "one", value => seen.push(["dock", value.revision]));
  const panel = watchActivity(service, "one", value => seen.push(["panel", value.revision]));
  const other = watchActivity(service, "two", () => assert.fail("unmounted listener"));
  const visibility = hidden => { doc.hidden = hidden; doc.dispatchEvent(new Event("visibilitychange")); };
  const reply = async (i, revision) => {
    requests[i].resolve({ ok: true, value: { revision, active: [], recent: [] } });
    await new Promise(resolve => setImmediate(resolve));
  };
  visibility(false);
  assert.deepEqual(requests.map(r => r.sessionId), ["one", "two"]);
  other();
  await reply(1, 1);
  await reply(0, 0);
  visibility(true);
  assert.equal(requests.length, 2);
  visibility(false);
  await reply(2, 0);
  assert.deepEqual(seen, [["dock", 0], ["panel", 0]]);
  dock();
  visibility(false);
  await reply(3, 1);
  assert.deepEqual(seen.at(-1), ["panel", 1]);
  panel();
  visibility(false);
  assert.equal(requests.length, 4);
});
