import { sessionWebUrl } from "../extension/protocol.js";
import { clip } from "./output.js";

export class SessionBrowserAccess {
  constructor(bridge, { maxSessions = 200 } = {}) {
    this.bridge = bridge;
    this.maxSessions = maxSessions;
    this.sessions = new Map();
    this.opening = new Map();
    this.onInventory = profileId => {
      const profile = bridge.profiles.get(profileId);
      for (const [sessionId, scope] of this.sessions) {
        if (scope.profile !== undefined && scope.profile !== profileId) continue;
        if (scope.profile && !profile?.windows.has(scope.windowId)) this.clear(sessionId);
        else this.sync(scope, profileId);
      }
    };
    bridge.on("inventoryChanged", this.onInventory);
  }

  sync(scope, profileId) {
    if (!scope.enabled) return;
    const tabs = this.bridge.profiles.get(profileId)?.tabs;
    for (const [ref, grant] of scope.grants) {
      if (grant.profile === profileId && !this.eligible(scope, tabs?.get(grant.tabId), profileId)) {
        grant.controller.abort(new Error("The browser tab left the authorized scope"));
        scope.grants.delete(ref);
      }
    }
    for (const tab of tabs?.values() || []) {
      if (scope.grants.has(tab.ref) || !this.eligible(scope, tab, profileId)) continue;
      const controller = new AbortController();
      scope.grants.set(tab.ref, { profile: profileId, tabId: tab.id, controller, signal: controller.signal, assertUrl: value => {
        controller.signal.throwIfAborted();
        if (!sessionWebUrl(value, this.bridge.port)) throw new Error("Browser access in this conversation is limited to regular HTTP/HTTPS pages without credentials");
      } });
    }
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
        for (const id of this.bridge.profiles.keys()) this.sync(this.sessions.get(sessionId), id);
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

  async authorize(kind, value, { agent, signal, newTab = false }) {
    const scope = this.sessions.get(agent.session.id);
    if (!scope?.enabled) throw new Error("Ask the user to enable browser access in the Browser sidebar for this conversation. They can also select an existing tab with @.");
    signal = signal ? AbortSignal.any([signal, scope.controller.signal]) : scope.controller.signal;
    signal.throwIfAborted();
    const describe = tab => ({ tab: tab.ref, title: clip(tab.title || "", 128), url: clip(tab.url, 512) });
    const tabs = [];
    for (const profile of this.bridge.profiles.values()) {
      for (const tab of profile.tabs.values()) if (scope.grants.has(tab.ref)) tabs.push(tab);
    }
    if (kind === "find") {
      const keywords = value.trim().normalize("NFKC").toLowerCase().split(/\s+/);
      const matches = tabs.filter(tab => {
        const text = (tab.title + " " + tab.url).normalize("NFKC").toLowerCase();
        return keywords.every(keyword => text.includes(keyword));
      });
      if (!matches.length) return { status: "no_match" };
      if (matches.length > 1) return { status: "ambiguous", count: matches.length, matches: matches.slice(0, 6).map(describe) };
      return { status: "authorized", ...describe(matches[0]) };
    }
    const url = sessionWebUrl(value, this.bridge.port);
    if (!url) throw new Error("browser_open requires a regular HTTP/HTTPS URL without credentials or a DoYourWeb management address");
    const target = this.pickOpenTarget(scope);
    if (!target) throw new Error("No connected browser window is available.");
    const { profile, windowId } = target;
    const existing = !newTab && tabs.find(tab => tab.url === url.href);
    if (existing) {
      await this.bridge.focus(existing.ref);
      signal.throwIfAborted();
      if (!scope.grants.has(existing.ref)) throw new Error("The matching tab left the authorized scope.");
      return { status: "authorized", ...describe(existing), reused: true };
    }
    const key = JSON.stringify([profile.id, windowId, url.href]);
    let pending = !newTab && this.opening.get(key);
    if (!pending) {
      pending = this.bridge.openTab(profile, windowId, url.href);
      if (!newTab) this.opening.set(key, pending);
    }
    let tab;
    try { tab = await pending; }
    finally { if (this.opening.get(key) === pending) this.opening.delete(key); }
    signal.throwIfAborted();
    this.sync(scope, profile.id);
    if (this.bridge.profiles.get(profile.id) !== profile || !scope.grants.has(tab.ref)) throw new Error("The browser tab or window changed. Check DoYourWeb before retrying.");
    return { status: "authorized", ...describe(tab) };
  }
}
