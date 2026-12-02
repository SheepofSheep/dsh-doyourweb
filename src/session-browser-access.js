import { randomUUID } from "node:crypto";
import { sessionWebUrl } from "../extension/protocol.js";
import { clip } from "./output.js";

export class SessionBrowserAccess {
  constructor(bridge, { maxSessions = 200 } = {}) {
    this.bridge = bridge;
    this.maxSessions = maxSessions;
    this.sessions = new Map();
    this.onInventory = profileId => {
      const profile = bridge.profiles.get(profileId);
      for (const [sessionId, scope] of this.sessions) {
        if (scope.profile !== undefined) {
          if (scope.profile !== profileId) continue;
          if (!profile?.windows.has(scope.windowId)) this.clear(sessionId);
          else for (const [ref, grant] of scope.grants) {
            const tab = profile.tabs.get(grant.tabId);
            if (!this.eligible(scope, tab, profileId)) {
              grant.controller.abort(new Error("The browser tab left the authorized window or web pages"));
              scope.grants.delete(ref);
            }
          }
          continue;
        }
        // Unpinned session mode: keep the switch on across window changes, only revoke tabs that left.
        for (const [ref, grant] of scope.grants) {
          if (grant.profile !== profileId) continue;
          const tab = profile?.tabs.get(grant.tabId);
          if (!this.eligible(scope, tab, profileId)) {
            grant.controller.abort(new Error("The browser tab left the authorized window or web pages"));
            scope.grants.delete(ref);
          }
        }
      }
    };
    bridge.on("inventoryChanged", this.onInventory);
  }

  close() {
    this.bridge.off("inventoryChanged", this.onInventory);
    for (const sessionId of this.sessions.keys()) this.clear(sessionId);
  }

  clear(sessionId) {
    const scope = this.sessions.get(sessionId);
    this.sessions.delete(sessionId);
    scope?.controller.abort(new Error("Browser access for this conversation changed"));
    for (const grant of scope?.grants.values() || []) grant.controller.abort(scope.controller.signal.reason);
  }

  state(sessionId) {
    const windows = this.bridge.accessWindows();
    const scope = this.sessions.get(sessionId);
    if (!scope) return { enabled: false, windows };
    if (scope.profile !== undefined && !windows.some(window => window.profile === scope.profile && window.windowId === scope.windowId)) {
      return { enabled: false, windows };
    }
    return { enabled: scope.enabled, ...(scope.profile !== undefined ? { profile: scope.profile, windowId: scope.windowId } : {}), windows };
  }

  set({ sessionId, enabled, profile, windowId }) {
    if (!sessionId || typeof enabled !== "boolean" || (profile === undefined) !== (windowId === undefined)) {
      throw new Error("Choose a valid browser access setting for the current conversation");
    }
    if (profile !== undefined && !this.bridge.profiles.get(profile)?.windows.has(windowId)) {
      throw new Error("The selected browser window is unavailable. Connect or update the DoYourWeb extension.");
    }
    const before = this.sessions.get(sessionId);
    if (!before || before.enabled !== enabled || before.profile !== profile || before.windowId !== windowId) {
      this.clear(sessionId);
      if (enabled || profile !== undefined) {
        this.sessions.set(sessionId, { enabled, profile, windowId, grants: new Map(), controller: new AbortController() });
        while (this.sessions.size > this.maxSessions) this.clear(this.sessions.keys().next().value);
      }
    }
    return this.state(sessionId);
  }

  get(sessionId) { return this.sessions.get(sessionId)?.grants; }

  eligible(scope, tab, profileId) {
    if (!tab || !sessionWebUrl(tab.url, this.bridge.port)) return false;
    if (scope.profile !== undefined) return profileId === scope.profile && tab.windowId === scope.windowId;
    return this.bridge.profiles.get(profileId)?.windows.has(tab.windowId) === true;
  }

  pickOpenTarget(scope) {
    if (scope.profile !== undefined) {
      const profile = this.bridge.profiles.get(scope.profile);
      if (!profile?.windows.has(scope.windowId)) return undefined;
      return { profile, windowId: scope.windowId };
    }
    const windows = this.bridge.accessWindows();
    if (!windows.length) return undefined;
    // Prefer the window containing the most recently accessed tab across connected profiles.
    let best = windows[0], bestAccess = -1;
    for (const candidate of windows) {
      const profile = this.bridge.profiles.get(candidate.profile);
      if (!profile) continue;
      for (const tab of profile.tabs.values()) {
        if (tab.windowId === candidate.windowId && (tab.lastAccessed || 0) > bestAccess) {
          bestAccess = tab.lastAccessed || 0;
          best = candidate;
        }
      }
    }
    const profile = this.bridge.profiles.get(best.profile);
    return profile?.windows.has(best.windowId) ? { profile, windowId: best.windowId } : undefined;
  }

  async authorize(kind, value, { agent, signal }, ask) {
    const scope = this.sessions.get(agent.session.id);
    if (!scope?.enabled) {
      throw new Error("Ask the user to enable browser access in the Browser sidebar for this conversation. They can also select an existing tab with @.");
    }
    const scopeSignal = scope.controller.signal;
    signal = signal ? AbortSignal.any([signal, scopeSignal]) : scopeSignal;
    signal.throwIfAborted();
    let profile, tab;
    if (kind === "open") {
      const target = this.pickOpenTarget(scope);
      if (!target) {
        throw new Error("No connected browser window is available. Connect the DoYourWeb extension in the Browser sidebar or select a tab with @.");
      }
      profile = target.profile;
      const url = sessionWebUrl(value, this.bridge.port);
      if (!url) throw new Error("browser_open requires a regular HTTP/HTTPS URL without credentials or a DoYourWeb management address");
      tab = await this.bridge.openTab(profile, target.windowId, url.href);
    } else {
      const profiles = scope.profile !== undefined
        ? [this.bridge.profiles.get(scope.profile)].filter(p => p?.windows.has(scope.windowId))
        : [...this.bridge.profiles.values()].filter(p => p.windows.size > 0);
      if (!profiles.length) {
        throw new Error("No connected browser window is available. Connect the DoYourWeb extension in the Browser sidebar or select a tab with @.");
      }
      const keywords = value.trim().normalize("NFKC").toLowerCase().split(/\s+/);
      const candidates = [];
      for (const owner of profiles) {
        for (const item of owner.tabs.values()) {
          if (!this.eligible(scope, item, owner.id)) continue;
          const text = `${item.title || ""} ${item.url}`.normalize("NFKC").toLowerCase();
          if (keywords.every(keyword => text.includes(keyword))) candidates.push({ profile: owner, tab: item });
        }
      }
      if (!candidates.length) return { status: "no_match", message: "No matching web page in connected browser windows. Try the page's title or site name, or ask the user to select it with @." };
      if (candidates.length > 6) return { status: "refine", message: "Too many matching tabs. Use a more specific page title or site name." };
      if (!ask) return { status: "use_reference", message: "Native tab confirmation is unavailable. Ask the user to select the tab with @." };
      const id = randomUUID();
      const choices = candidates.map(({ tab: item }, index) => ({
        label: `${index + 1}. ${clip(item.title || new URL(item.url).hostname, 120)}`,
        description: clip(item.url, 200),
      }));
      let answer;
      try {
        answer = await ask({ agent, signal, questions: [{ id, header: "选择网页", question: "允许本会话访问哪个标签页？",
          options: [...choices, { label: "不授权" }] }] });
      } catch (error) {
        signal.throwIfAborted();
        if (!["NO_PROVIDER", "DELEGATED_CALLER"].includes(error.code)) throw error;
        return { status: "use_reference", message: "Native tab confirmation is unavailable. Ask the user to select the tab with @." };
      }
      signal.throwIfAborted();
      const selected = answer?.answers?.find(answer => answer.id === id)?.selected;
      const index = selected?.length === 1 ? choices.findIndex(choice => choice.label === selected[0]) : -1;
      if (index < 0) return { status: "denied" };
      const chosen = candidates[index];
      profile = chosen.profile;
      const shown = chosen.tab;
      const current = await this.bridge.request(profile, "dsh.tabState", [shown.id]);
      signal.throwIfAborted();
      tab = profile.tabs.get(shown.id);
      if ([current, tab].some(item => item?.url !== shown.url || item?.title !== shown.title
        || item?.windowId !== shown.windowId || item?.revision !== shown.revision)) {
        return { status: "changed", message: "The selected tab changed during confirmation. Ask for a fresh selection." };
      }
    }
    signal.throwIfAborted();
    if (this.bridge.profiles.get(profile.id) !== profile || !this.eligible(scope, tab, profile.id)) {
      throw new Error("The browser tab or window changed. Check DoYourWeb before retrying.");
    }
    if (!scope.grants.has(tab.ref)) {
      const controller = new AbortController();
      scope.grants.set(tab.ref, { profile: profile.id, tabId: tab.id, controller, signal: controller.signal, assertUrl: value => {
        controller.signal.throwIfAborted();
        if (!sessionWebUrl(value, this.bridge.port)) throw new Error("Browser access in this conversation is limited to regular HTTP/HTTPS pages without credentials");
      } });
    }
    return { status: "authorized", tab: tab.ref, title: clip(tab.title || "", 128), url: clip(tab.url, 512) };
  }
}
