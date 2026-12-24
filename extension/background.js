import { config } from "./config.js";
import { bridgeProtocolRevision, sessionWebUrl } from "./protocol.js";

let socket;
let profile;
let browserSession;
let timer;
let retryTimer;
let ready;
let cleanup = Promise.resolve();
let retry = 1000;
let stopped = false;
let inventoryTimer;
let availableTabs = 0;
let inventoryGeneration = 0;
let inventoryRead = Promise.resolve();
// Pairing state: the token is stored in browser storage, never in a shipped file,
// and is only accepted from the DSH setup page after the user compares its code.
let token = config.token || "";
let port = config.port || 43187;
let pairing;
let hostCompatibility;
const favicons = new Map();
const tabRevisions = new Map();
const popupBatches = new Map();
const attached = new Set();
const tabActivities = new Map();
let attachmentWrites = Promise.resolve();
function rememberAttachments() {
  const ownedTabs = [...attached];
  attachmentWrites = attachmentWrites.then(() => chrome.storage.session.set({ ownedTabs }));
  return attachmentWrites;
}
const popupRequests = new Map();
const browser = navigator.userAgent.includes("Edg/") ? "Edge" : "Chrome";

function send(message, connection = socket) {
  if (connection?.readyState === WebSocket.OPEN) connection.send(JSON.stringify(message));
}

function popupRequest(connection, method, params, timeoutMs, timeout) {
  if (!connection || socket !== connection || connection.readyState !== WebSocket.OPEN) throw new Error("DSH 连接已断开");
  return new Promise(resolve => {
    const id = crypto.randomUUID();
    const deadline = setTimeout(() => finish({ error: timeout }), timeoutMs);
    const finish = result => { clearTimeout(deadline); popupRequests.delete(id); resolve(result); };
    popupRequests.set(id, finish);
    try { send({ id, method, params }, connection); }
    catch (error) { finish({ error: error.message }); }
  });
}
let fileAccess = false;
function supported(tab) { return !tab.incognito && (/^https?:\/\//.test(tab.url || "") || (fileAccess && /^file:\/\//.test(tab.url || ""))); }

function faviconKey(tab) { return `${tab.url}\n${tab.favIconUrl || ""}`; }

async function cachedFavicon(tab) {
  const key = faviconKey(tab);
  if (favicons.has(key)) return favicons.get(key).pending;
  const entry = {};
  entry.pending = (async () => {
    try {
      const url = new URL(chrome.runtime.getURL("_favicon/"));
      url.searchParams.set("pageUrl", tab.url);
      url.searchParams.set("size", "16");
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (!response.ok) return;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length > 8192) return;
      // Chromium's cached favicon endpoint can omit Content-Type.
      if ([137, 80, 78, 71, 13, 10, 26, 10].some((byte, index) => bytes[index] !== byte)) return;
      entry.image = `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
      return entry.image;
    } catch { /* Sites without a cached favicon use the DSH globe icon. */ }
  })();
  favicons.set(key, entry);
  return entry.pending;
}

async function inventory({ icons = true } = {}) {
  const connection = socket;
  if (!token || connection?.readyState !== WebSocket.OPEN) return;
  const published = inventoryRead.then(async () => {
    if (socket !== connection) return;
    const generation = ++inventoryGeneration;
    fileAccess = await chrome.extension.isAllowedFileSchemeAccess();
    const [allTabs, allWindows] = await Promise.all([chrome.tabs.query({}), chrome.windows.getAll({ windowTypes: ["normal"] })]);
    const tabs = allTabs.filter(supported);
    const windows = allWindows.filter(window => !window.incognito).map(window => ({ id: window.id }));
    if (socket !== connection) return;
    availableTabs = tabs.length;
    const liveKeys = new Set(tabs.map(faviconKey));
    for (const key of favicons.keys()) if (!liveKeys.has(key)) favicons.delete(key);
    const rows = tabs.map(tab => ({
      id: tab.id, title: tab.title, url: tab.url, windowId: tab.windowId, active: tab.active,
      lastAccessed: tab.lastAccessed, incognito: false, discarded: tab.discarded === true,
      frozen: tab.frozen === true, status: tab.status, revision: tabRevisions.get(tab.id) || 0,
      favicon: favicons.get(faviconKey(tab))?.image,
    }));
    // Publish each metadata refresh before its caller can request an action on a new tab.
    const params = { profile, browserSession, browser, protocolRevision: bridgeProtocolRevision,
      extensionVersion: chrome.runtime.getManifest().version, windows };
    send({ method: "dsh.inventory", params: { ...params, tabs: rows } }, connection);
    return { generation, tabs, rows, params };
  });
  inventoryRead = published.catch(() => {});
  const metadata = await published;
  if (!icons || !metadata) return;
  const { generation, tabs, rows, params } = metadata;
  const images = await Promise.all(tabs.map(cachedFavicon));
  if (socket !== connection || generation !== inventoryGeneration) return;
  if (images.some((image, index) => image !== rows[index].favicon)) {
    send({ method: "dsh.inventory", params: { ...params, tabs: rows.map((tab, index) => ({ ...tab, favicon: images[index] })) } }, connection);
  }
}

function scheduleInventory() {
  clearTimeout(inventoryTimer);
  inventoryTimer = setTimeout(() => void inventory().catch(console.warn), 150);
}

async function requestPageAction(type, tab) {
  if (!tab?.id || tab.incognito) throw new Error("请切换到普通浏览器窗口中的网页后再试");
  if (!token || socket?.readyState !== WebSocket.OPEN || pairing) throw new Error("请先连接 DSH");
  const connection = socket;
  if (type === "stop-operation") return popupRequest(connection, "dsh.activity.stop", { tabId: tab.id },
    3000, "未收到 DSH 的停止确认，请检查当前操作状态");

  if (tab.url?.startsWith("file:") && !await chrome.extension.isAllowedFileSchemeAccess()) {
    throw new Error("在浏览器扩展详情中开启“允许访问文件网址”后，再批注本地 HTML。");
  }
  if (!/^(https?|file):\/\//.test(tab.url || "") || /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|microsoftedge\.microsoft\.com\/addons)(\/|$)/i.test(tab.url)) {
    throw new Error("浏览器设置、新标签页和扩展商店无法批注。请切换到普通网页或本地 HTML。");
  }
  await inventory({ icons: false });
  return popupRequest(connection, "dsh.annotation.start", { tabId: tab.id },
    20000, "DSH 尚未确认打开批注，请查看当前网页或稍后再试。");
}

async function command(message, connection) {
  const args = message.params || [];
  const target = args[0];
  switch (message.method) {
    case "chrome.debugger.attach": {
      const tab = await chrome.tabs.get(target.tabId);
      fileAccess = await chrome.extension.isAllowedFileSchemeAccess();
      if (!supported(tab)) throw new Error("Use a regular web or local file tab; enable Allow access to file URLs in extension details for local pages");
      if (tab.discarded || tab.frozen || tab.status === "unloaded") throw new Error("This tab is asleep. Open it to wake it, then select it with @ again.");
      if (!attached.has(target.tabId)) {
        await chrome.debugger.attach(target, "1.3");
        if (socket !== connection || stopped) {
          await chrome.debugger.detach(target).catch(() => {});
          throw new Error("Browser bridge disconnected during attachment");
        }
        attached.add(target.tabId);
        await rememberAttachments();
        await chrome.action.setBadgeText({ tabId: target.tabId, text: "DSH" });
        await chrome.action.setBadgeBackgroundColor({ tabId: target.tabId, color: "#237841" });
      }
      return {};
    }
    case "chrome.debugger.detach":
      popupBatches.delete(target.tabId);
      if (attached.delete(target.tabId)) {
        await rememberAttachments();
        await chrome.debugger.detach(target).catch(() => {});
        await chrome.action.setBadgeText({ tabId: target.tabId, text: "" }).catch(() => {});
      }
      return {};
    case "chrome.debugger.sendCommand":
      if (!attached.has(target.tabId)) throw new Error("Tab is not attached");
      if (args[1] === "Input.dispatchMouseEvent" && args[2]?.type === "mousePressed"
        || args[1] === "Input.dispatchKeyEvent" && ["keyDown", "rawKeyDown"].includes(args[2]?.type)) {
        popupBatches.set(target.tabId, { started: Date.now(), children: new Map() });
      }
      return chrome.debugger.sendCommand(target, args[1], args[2]);
    case "dsh.collectPopups": {
      const batch = popupBatches.get(target);
      if (!batch || !attached.has(target)) return { ids: [], closed: 0 };
      const urls = args[1];
      if (batch.children.size < urls.length) await new Promise(resolve => {
        batch.ready = () => { if (batch.children.size >= urls.length) resolve(); };
        setTimeout(resolve, 250);
      });
      const source = await chrome.tabs.get(target);
      const ids = [];
      let closed = 0;
      const seen = new Set();
      for (const [id, child] of batch.children) {
        const tab = await chrome.tabs.get(id).catch(() => undefined);
        if (!tab || tab.openerTabId !== target || tab.windowId !== source.windowId || tab.incognito) continue;
        const url = tab.pendingUrl || tab.url;
        if (!sessionWebUrl(url, port) || !urls.includes(url)) continue;
        if (seen.has(url) && urls.filter(item => item === url).length > 1 && !child.activated
          && !tab.active && !tab.pinned && !tab.audible && !attached.has(id) && tab.status === "loading") {
          await chrome.tabs.remove(id);
          closed++;
        } else {
          seen.add(url);
          ids.push(id);
        }
      }
      popupBatches.delete(target);
      await inventory({ icons: false });
      return { ids, closed };
    }
    case "dsh.openTab": {
      const url = sessionWebUrl(args[1], port);
      if (!url) throw new Error("A regular HTTP/HTTPS URL without credentials is required");
      const window = await chrome.windows.get(target);
      if (window.incognito || window.type !== "normal") throw new Error("Select a normal browser window in DoYourWeb");
      if (socket !== connection || stopped) throw new Error("Browser extension disconnected");
      const tab = await chrome.tabs.create({ windowId: window.id, url: url.href, active: false });
      // Chrome can report only pendingUrl on creation. Publish the tab before
      // returning once a supported URL has been committed by the browser.
      if (!supported(tab)) {
        const load = new Promise((resolve, reject) => {
          const finish = callback => value => {
            clearTimeout(deadline);
            chrome.tabs.onUpdated.removeListener(updated);
            chrome.tabs.onRemoved.removeListener(removed);
            callback(value);
          };
          const complete = finish(resolve), fail = finish(reject);
          const committed = current => current.url && current.url !== "about:blank";
          const updated = (id, _changes, current) => { if (id === tab.id && committed(current)) complete(); };
          const removed = id => { if (id === tab.id) fail(new Error("The new browser tab was closed")); };
          const deadline = setTimeout(() => fail(new Error("The new tab did not become ready; it may still be open")), 10000);
          chrome.tabs.onUpdated.addListener(updated);
          chrome.tabs.onRemoved.addListener(removed);
          void chrome.tabs.get(tab.id).then(current => { if (committed(current)) complete(); }, fail);
        });
        await load;
      }
      await inventory({ icons: false });
      return { tabId: tab.id };
    }
    case "dsh.tabState": {
      const tab = await chrome.tabs.get(target).catch(() => undefined);
      if (!tab || tab.incognito || tab.pendingUrl) return {};
      return { title: tab.title, url: tab.url, windowId: tab.windowId, revision: tabRevisions.get(target) || 0 };
    }
    case "dsh.focus": {
      const tab = await chrome.tabs.get(target);
      if (!supported(tab)) throw new Error("Tab is unsupported");
      await chrome.tabs.update(tab.id, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      return {};
    }
    default: throw new Error("Unsupported browser bridge command");
  }
}

function disconnect() {
  const connection = socket;
  socket = undefined;
  pairing = undefined;
  hostCompatibility = undefined;
  clearInterval(timer);
  clearTimeout(retryTimer);
  clearTimeout(inventoryTimer);
  inventoryRead = Promise.resolve();
  for (const finish of popupRequests.values()) finish({ error: "DSH 连接已断开" });
  connection?.close();
  const tabIds = [...attached];
  attached.clear();
  tabActivities.clear();
  cleanup = cleanup.then(async () => {
    await rememberAttachments();
    await Promise.all(tabIds.map(async tabId => {
    await chrome.debugger.detach({ tabId }).catch(() => {});
    await chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
    }));
  });
  void updateStatus();
  return cleanup;
}

async function updateStatus() {
  const connected = !!token && socket?.readyState === WebSocket.OPEN && !pairing;
  const title = stopped ? "\u5df2\u6682\u505c"
    : pairing ? `\u914d\u5bf9\u4e2d \u00b7 ${pairing.code}`
      : !token ? "\u672a\u914d\u5bf9" : connected ? "\u5df2\u8fde\u63a5" : "\u7b49\u5f85 DSH";
  await chrome.action.setTitle({ title: `DSH DoYourWeb - ${title}` });
  // A badge holds about four characters, so a six-digit code is shown in the
  // popup and the tooltip instead. Rendering it truncated would make the user
  // compare a prefix and defeat the point of the code.
  await chrome.action.setBadgeText({ text: pairing ? "PAIR" : connected || stopped ? "" : "OFF" });
  await chrome.action.setBadgeBackgroundColor({ color: pairing ? "#b45309" : "#6b7280" });
}

async function connect() {
  await ready;
  await cleanup;
  if (stopped || socket && [WebSocket.OPEN, WebSocket.CONNECTING].includes(socket.readyState)) return;
  clearTimeout(retryTimer);
  // No token means "please pair me"; the bridge answers with a code to confirm.
  const protocols = token ? ["dsh-browser", token] : ["dsh-browser"];
  const connection = new WebSocket(`ws://127.0.0.1:${port}/extension`, protocols);
  socket = connection;
  connection.onopen = () => {
    if (socket !== connection) return connection.close();
    retry = 1000;
    pairing = undefined;
    void updateStatus();
    if (token) void inventory().catch(console.warn);
    timer = setInterval(() => send({ method: "dsh.ping" }, connection), 20000);
    if (token) send({ method: "dsh.ping" }, connection);
  };
  connection.onmessage = async event => {
    if (socket !== connection) return;
    let message;
    try {
      message = JSON.parse(event.data);
      if (message.method === "dsh.pong") {
        const version = typeof message.params?.version === "string" ? message.params.version.slice(0, 40) : "未知";
        hostCompatibility = { hostVersion: version, compatibilityWarning:
          message.params?.protocolRevision !== bridgeProtocolRevision ? "主机与扩展的协议修订不同或主机较旧，请同步更新。"
            : version !== chrome.runtime.getManifest().version ? "主机与扩展版本不同，请同步更新。" : "" };
        return;
      }
      if (message.method === "dsh.activity.state") {
        const params = message.params || {};
        if (Number.isSafeInteger(params.tabId)) {
          if (params.active) {
            tabActivities.set(params.tabId, {
              action: typeof params.action === "string" ? params.action : "正在操作页面",
              detail: typeof params.detail === "string" ? params.detail : "",
              stepIndex: Number.isSafeInteger(params.stepIndex) ? params.stepIndex : undefined,
              stepTotal: Number.isSafeInteger(params.stepTotal) ? params.stepTotal : undefined,
              progress: typeof params.progress === "number" && Number.isFinite(params.progress) ? params.progress : undefined,
              stoppable: params.stoppable === true,
            });
            void chrome.action.setBadgeText({ tabId: params.tabId, text: "ACT" }).catch(() => {});
            void chrome.action.setBadgeBackgroundColor({ tabId: params.tabId, color: "#325fc2" }).catch(() => {});
          } else {
            tabActivities.delete(params.tabId);
            void chrome.action.setBadgeText({ tabId: params.tabId, text: attached.has(params.tabId) ? "DSH" : "" }).catch(() => {});
            if (attached.has(params.tabId)) void chrome.action.setBadgeBackgroundColor({ tabId: params.tabId, color: "#237841" }).catch(() => {});
          }
        }
        return;
      }
      if (message.method === "dsh.pairing") {
        pairing = message.params;
        void updateStatus();
        return;
      }
      if (message.method === "dsh.paired") {
        token = message.params.token;
        port = message.params.port || port;
        retry = 1000;
        await chrome.storage.local.set({ token, port });
        connection.close();
        return;
      }
      if (typeof message.id === "string" && !message.method) {
        const result = message.error ? { error: message.error } : message.result;
        const finish = popupRequests.get(message.id);
        if (finish) finish(result);
        return;
      }
      if (!Number.isSafeInteger(message.id)) return;
      const diagnostic = phase => { if (message.diagnostics === true) send({ method: "dsh.diagnostic",
        params: { id: message.id, phase, version: chrome.runtime.getManifest().version } }, connection); };
      diagnostic("extension_receive");
      // finally also reports API rejection; raw errors stay in the existing command response only.
      let result;
      try { result = await command(message, connection); }
      finally { diagnostic("api_settle"); }
      diagnostic("extension_response");
      send({ id: message.id, result: result ?? {} }, connection);
    } catch (error) { if (message?.id) send({ id: message.id, error: error.message }, connection); }
  };
  connection.onerror = () => {};
  connection.onclose = async () => {
    if (socket !== connection) return;
    await disconnect();
    if (!stopped && !socket) {
      // While unpaired, retry quickly so loading the extension before or after
      // opening /setup surfaces a fresh pairing code automatically within seconds.
      const cap = token ? 30000 : 2500;
      const delayMs = Math.min(cap, retry);
      retryTimer = setTimeout(() => void connect().catch(console.warn), delayMs);
      retry = Math.min(cap, retry * 2);
    }
  };
}

chrome.debugger.onEvent.addListener((source, method, params) => {
  if (attached.has(source.tabId)) send({ method: "chrome.debugger.onEvent", params: [source, method, params] });
});
chrome.debugger.onDetach.addListener((source, reason) => {
  popupBatches.delete(source.tabId);
  const controlled = attached.delete(source.tabId);
  tabActivities.delete(source.tabId);
  if (controlled) void rememberAttachments().catch(console.warn);
  void chrome.action.setBadgeText({ tabId: source.tabId, text: "" }).catch(() => {});
  if (controlled) send({ method: "chrome.debugger.onDetach", params: [source, reason] });
});
chrome.tabs.onUpdated.addListener((tabId, change = {}) => {
  if (change.status === "loading" || change.url) tabRevisions.set(tabId, (tabRevisions.get(tabId) || 0) + 1);
  scheduleInventory();
});
chrome.tabs.onCreated.addListener(tab => {
  for (const [opener, batch] of popupBatches) {
    if (Date.now() - batch.started >= 3000) popupBatches.delete(opener);
    else if (tab.openerTabId === opener || tab.openerTabId === undefined) {
      batch.children.set(tab.id, { activated: tab.active });
      batch.ready?.();
    }
  }
  scheduleInventory();
});
chrome.tabs.onRemoved.addListener(tabId => { popupBatches.delete(tabId); tabRevisions.delete(tabId); tabActivities.delete(tabId); scheduleInventory(); });
chrome.tabs.onActivated.addListener(({ tabId }) => {
  for (const batch of popupBatches.values()) {
    const child = batch.children.get(tabId);
    if (child) child.activated = true;
  }
  scheduleInventory();
});
chrome.tabs.onAttached.addListener(scheduleInventory);
chrome.tabs.onDetached.addListener(scheduleInventory);
chrome.windows.onCreated.addListener(scheduleInventory);
chrome.windows.onRemoved.addListener(scheduleInventory);
const reconnect = () => { void connect().catch(console.warn); };
chrome.runtime.onStartup.addListener(reconnect);
chrome.runtime.onInstalled.addListener(() => { retry = 1000; reconnect(); });
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === "reconnect") reconnect(); });
chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  if (_sender.id !== chrome.runtime.id || (_sender.url && _sender.url !== chrome.runtime.getURL("popup.html"))) return;
  if (!["status", "toggle", "unpair", "port", "annotate", "stop-operation"].includes(message.type)) return;
  void (async () => {
    await ready;
    const connected = !!token && socket?.readyState === WebSocket.OPEN && !pairing;
    if (message.type === "annotate" || message.type === "stop-operation") {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      respond(await requestPageAction(message.type, tab));
      return;
    }
    if (message.type === "status") {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
      const currentActivity = activeTab?.id ? tabActivities.get(activeTab.id) : undefined;
      respond({ connected, availableTabs, controlledTabs: attached.size, activeOperations: tabActivities.size,
        ...(currentActivity ? { currentActivity } : {}),
        stopped, paired: !!token,
        extensionVersion: chrome.runtime.getManifest().version,
        ...(connected ? hostCompatibility : {}),
        pairing: pairing === undefined ? undefined : { code: pairing.code, expiresAt: pairing.expiresAt }, port });
      return;
    }
    if (message.type === "unpair") {
      token = "";
      pairing = undefined;
      await chrome.storage.local.remove(["token"]);
      await disconnect();
      await connect();
      await updateStatus();
      respond({ ok: true });
      return;
    }
    if (message.type === "port") {
      const next = Number(message.port);
      if (!Number.isSafeInteger(next) || next < 1 || next > 65535) throw new Error("端口必须是 1-65535 之间的整数");
      port = next;
      await chrome.storage.local.set({ port });
      await disconnect();
      await connect();
      respond({ ok: true });
      return;
    }
    stopped = message.stopped === true;
    await chrome.storage.local.set({ stopped });
    if (stopped) await disconnect(); else await connect();
    await updateStatus();
    respond({ ok: true });
  })().catch(error => respond({ error: error.message }));
  return true;
});

// MV3 service workers register listeners synchronously and cannot use top-level await.
ready = (async () => {
  const stored = await chrome.storage.local.get(["profile", "stopped", "token", "port"]);
  profile = stored.profile || crypto.randomUUID();
  // Session storage survives worker suspension, but never a full browser restart.
  const session = await chrome.storage.session.get(["browserSession", "ownedTabs"]);
  browserSession = session.browserSession || crypto.randomUUID();
  await chrome.storage.session.set({ browserSession });
  // A worker restart loses its relay and event consumers. Release only sessions
  // this extension recorded AND still owns; attached alone includes DevTools and
  // other extensions. sendCommand fails when this extension has no session.
  const targets = await chrome.debugger.getTargets();
  const previouslyOwned = new Set(Array.isArray(session.ownedTabs) ? session.ownedTabs.filter(Number.isSafeInteger) : []);
  for (const target of targets) {
    if (!target.attached || !previouslyOwned.has(target.tabId)) continue;
    const ours = await chrome.debugger.sendCommand({ tabId: target.tabId }, "Target.getTargetInfo").then(() => true, () => false);
    if (ours) await chrome.debugger.detach({ tabId: target.tabId });
    await chrome.action.setBadgeText({ tabId: target.tabId, text: "" });
  }
  await rememberAttachments();
  stopped = stored.stopped === true;
  token = stored.token || config.token || "";
  port = stored.port || config.port || 43187;
  await chrome.storage.local.set({ profile });
  if (!await chrome.alarms.get("reconnect")) await chrome.alarms.create("reconnect", { periodInMinutes: 0.5 });
  await updateStatus();
})();
reconnect();
