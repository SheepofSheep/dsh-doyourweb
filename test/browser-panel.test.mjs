import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const root = fileURLToPath(new URL("..", import.meta.url));

async function loadPanel() {
  const result = await build({
    entryPoints: [path.join(root, "test", "fixtures", "browser-panel-render.mjs")],
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    target: "node22",
    logLevel: "silent",
    plugins: [{
      name: "browser-panel-test-stubs",
      setup(builder) {
        builder.onResolve({ filter: /^react$/ }, () => ({
          path: path.join(root, "test", "fixtures", "browser-panel-react.mjs"),
        }));
      },
    }],
  });
  const bundle = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(bundle).toString("base64")}#${crypto.randomUUID()}`);
}

test("BrowserPanel renders non-empty tabs without undefined authorization state", async () => {
  const { renderBrowserPanel } = await loadPanel();
  const service = () => ({
    list: async () => ({ ok: true, value: { connected: true, tabs: [{
      ref: "dsh-browser://edge/1", title: "示例网页", url: "https://example.com/", browser: "Edge", authorized: true,
    }] } }),
  });
  const props = { service, conversation: {}, sessionId: "session-1", watchTabs: undefined };
  const first = renderBrowserPanel(props);
  for (const effect of first.effects) await effect?.();
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.doesNotThrow(() => renderBrowserPanel(props));
  const { tree } = renderBrowserPanel(props);
  const rendered = JSON.stringify(tree);
  assert.match(rendered, /示例网页/);
  assert.doesNotMatch(rendered, /无法载入/);
});

test("sidebar preferences rename, hide and restore navigation while keeping the right panel and guide", async () => {
  const { registerBrowserPanel } = await loadPanel();
  const originalWindow = globalThis.window, originalDocument = globalThis.document;
  const originalCancelFrame = globalThis.cancelAnimationFrame;
  const stored = new Map(), slots = new Map(), provided = new Map(), definitions = new Map(), disposers = [];
  const opened = [], selected = [];
  let activeSession = true;
  globalThis.window = { localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) } };
  globalThis.document = { createElement: () => ({ remove() {} }), head: { appendChild() {} } };
  globalThis.cancelAnimationFrame = () => {};
  const ctx = {
    get: key => provided.get(key), provide: (key, value) => provided.set(key, value),
    effect: factory => { const dispose = factory(); if (dispose) disposers.push(dispose); return dispose; },
    inputTriggers: { registerSource: () => () => {} }, inject: (_keys, callback) => callback(ctx),
    slots: {
      inject: (_name, factory) => factory(),
      register(definition, component) {
        const key = `${definition.name}/${definition.id || definition.key}`;
        assert.equal(slots.has(key), false, `duplicate slot: ${key}`);
        slots.set(key, { definition, component });
        return () => slots.delete(key);
      },
    },
    sidebarRightTabs: { register: definition => { definitions.set(definition.id, definition); return () => definitions.delete(definition.id); } },
    sidebarRight: { openTab: kind => opened.push(kind) }, layout: { selectPanel: key => selected.push(key) },
    sessions: { list: { getSnapshot: () => ({ byId: activeSession ? { current: { retainedBy: { mainView: 1 } } } : {} }) } },
    uiConversation: { userText: { register: () => () => {} } },
  };
  try {
    registerBrowserPanel(ctx);
    const navKey = "sidebar.panellist/doyourweb-browser", panelKey = "sidebar.right.pane.tab/doyourweb-browser";
    const panel = slots.get(panelKey), prefs = panel.definition.inject("current").preferences;
    assert.equal(slots.get(navKey).definition.label, "浏览器");
    assert.equal(definitions.get("doyourweb-browser").guide[0].title(), "浏览器 · DoYourWeb");
    assert.equal(definitions.get("doyourweb-applications").guide[0].title(), "使用程序 · DoYourWeb");
    const applicationPanel = slots.get("sidebar.right.pane.tab/doyourweb-applications").definition.inject("current");
    assert.equal(applicationPanel.initialView, "apps");
    assert.equal(applicationPanel.panelId, "doyourweb-applications");
    assert.equal(prefs.save({ showSidebarPanel: true, sidebarLabel: "  我的网页  " }), true);
    assert.equal(slots.get(navKey).definition.label, "我的网页");
    assert.equal(prefs.save({ showSidebarPanel: false, sidebarLabel: "我的网页" }), true);
    assert.equal(slots.has(navKey), false);
    assert.equal(slots.get(panelKey), panel, "hiding navigation must not tear down the session panel");
    provided.get("doyourwebOpenBrowser")();
    assert.deepEqual(opened, ["doyourweb-browser"]);
    provided.get("doyourwebOpenApplications")();
    assert.deepEqual(opened, ["doyourweb-browser", "doyourweb-applications"]);
    activeSession = false;
    provided.get("doyourwebOpenBrowser")();
    assert.deepEqual(selected, ["doyourweb-browser"], "without a conversation, open the existing global fallback");
    const saved = JSON.parse(stored.get("dsh-doyourweb:sidebar"));
    assert.deepEqual(saved, { showSidebarPanel: false, sidebarLabel: "我的网页" });
    for (const dispose of disposers.splice(0).reverse()) dispose();
    slots.clear();
    registerBrowserPanel(ctx);
    assert.equal(slots.has(navKey), false, "a fresh activation must restore the saved hidden preference");
    const restored = slots.get(panelKey).definition.inject("current").preferences;
    assert.equal(restored.get().sidebarLabel, "我的网页");
    assert.equal(restored.save({ showSidebarPanel: true, sidebarLabel: "" }), true);
    assert.equal(slots.get(navKey).definition.label, "浏览器");
    window.localStorage.setItem = () => { throw new Error("Storage blocked"); };
    assert.equal(restored.save({ showSidebarPanel: false, sidebarLabel: "Lost" }), false);
    assert.equal(slots.get(navKey).definition.label, "浏览器", "failed persistence leaves the active entry unchanged");
  } finally {
    for (const dispose of disposers.reverse()) dispose();
    globalThis.window = originalWindow; globalThis.document = originalDocument;
    globalThis.cancelAnimationFrame = originalCancelFrame;
  }
});

test("tutorial and settings stay local, and only Connection settings opens the authenticated page", async () => {
  const { renderBrowserPanel, BrowserGuide } = await loadPanel();
  const originalWindow = globalThis.window, opened = [];
  let setupCalls = 0;
  globalThis.window = { open: (...args) => opened.push(args) };
  const service = () => ({
    list: async () => ({ ok: true, value: { tabs: [], connected: false } }),
    apps: async () => assert.fail("local views must not enumerate apps"),
    setup: async () => { setupCalls++; return { ok: true, value: { url: "https://example.com/setup#example" } }; },
  });
  const props = { service };
  const nodes = node => Array.isArray(node) ? node.flatMap(nodes) : node && typeof node === "object"
    ? [node, ...nodes(node.props?.children)] : [];
  try {
    let render = renderBrowserPanel(props);
    nodes(render.tree).find(node => node.props?.id === "doyourweb-browser-guide").props.onClick();
    render = renderBrowserPanel(props);
    for (const effect of render.effects) await effect?.();
    render = renderBrowserPanel(props);
    assert.equal(nodes(render.tree).some(node => node.type === BrowserGuide), true);
    assert.equal(setupCalls, 0);
    assert.deepEqual(opened, []);
    const guide = JSON.stringify(BrowserGuide());
    assert.match(guide, /CDP/); assert.match(guide, /WebMCP/); assert.match(guide, /CLI/);
    assert.doesNotMatch(guide, /[A-Za-z]:\\|\/Users\/|\/home\/|\b\d{6}\b|#approve=/);
    assert.equal(nodes(BrowserGuide()).filter(node => node.props?.role === "img").length, 4);
    const host = await readFile(path.join(root, "src", "host.js"), "utf8");
    for (const [, tool] of host.matchAll(/ctx\.tools\.register\(tool\("([^"]+)"/g)) {
      assert.ok(guide.includes(tool), `tutorial must document the registered tool ${tool}`);
    }
    for (const command of ["/browser", "/usecomputer", "/apps"]) assert.ok(guide.includes(command));
    nodes(render.tree).find(node => node.props?.id === "doyourweb-browser-settings").props.onClick();
    render = renderBrowserPanel(props);
    for (const effect of render.effects) await effect?.();
    assert.equal(setupCalls, 0);
    nodes(render.tree).find(node => node.type === "button" && node.props.children === "连接设置").props.onClick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(setupCalls, 1);
    assert.deepEqual(opened, [["https://example.com/setup#example", "_blank", "noopener"]]);
  } finally { globalThis.window = originalWindow; }
});

test("search picks only current results, respects IME and adds a reference without submitting", async () => {
  const { renderBrowserPanel } = await loadPanel();
  const inserted = [];
  const tab = { ref: "dsh-browser://edge/1", title: "测试网页", url: "https://example.com/docs", browser: "Edge" };
  const props = { sessionId: "s", service: () => ({ list: async () => ({ ok: true, value: { tabs: [tab] } }) }),
    conversation: { input: { shell: () => ({ state: { getSnapshot: () => ({ draftRev: 1 }) },
      insertReference: value => inserted.push(value) }) } } };
  const nodes = node => Array.isArray(node) ? node.flatMap(nodes) : node?.props ? [node, ...nodes(node.props.children)] : [];
  for (const effect of renderBrowserPanel(props).effects) await effect();
  await new Promise(resolve => setImmediate(resolve));
  const elements = () => nodes(renderBrowserPanel(props).tree);
  const search = () => elements().find(row => row.props.type === "search").props;
  let focused = false;
  const row = { focus: () => { focused = true; } };
  const input = { focus() {}, closest: () => ({ querySelector: () => input, querySelectorAll: () => [row] }) };
  const key = (key, isComposing = false) => search().onKeyDown({ key, currentTarget: input, nativeEvent: { isComposing }, preventDefault() {} });
  key("ArrowDown");
  assert.equal(focused, true);
  key("Enter", true);
  assert.equal(inserted.length, 0);
  key("Enter");
  assert.equal(inserted[0].ref, "@[测试网页](dsh-browser://edge/1)");
  search().onChange({ target: { value: "另一个页面" } });
  assert.equal(elements().some(node => node.props.className === "dyw-object"), false);
  key("Enter");
  assert.equal(inserted.length, 1);
  key("Escape");
  assert.equal(search().value, "");
});
