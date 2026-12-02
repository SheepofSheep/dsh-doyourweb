export class SessionApplicationAccess {
  constructor(applications, { maxSessions = 200 } = {}) {
    this.applications = applications;
    this.maxSessions = maxSessions;
    this.sessions = new Map();
    this.revisions = new Map();
  }

  bump(sessionId) {
    const next = (this.revisions.get(sessionId) || 0) + 1;
    this.revisions.set(sessionId, next);
    if (this.revisions.size > this.maxSessions * 2) this.revisions.delete(this.revisions.keys().next().value);
    return next;
  }

  clear(sessionId) {
    this.bump(sessionId);
    const scope = this.sessions.get(sessionId);
    this.sessions.delete(sessionId);
    scope?.grants?.clear();
    scope?.controller.abort(new Error("Application access for this conversation changed"));
  }

  close() { for (const sessionId of this.sessions.keys()) this.clear(sessionId); }

  get(sessionId) {
    const scope = this.sessions.get(sessionId);
    return scope?.enabled ? scope : undefined;
  }

  permits(sessionId, ref) {
    const scope = this.get(sessionId);
    if (!scope) return false;
    return scope.app === ref || scope.grants.has(ref);
  }

  async state(sessionId, signal) {
    const apps = await this.applications.list("", signal);
    const scope = this.sessions.get(sessionId);
    if (scope?.app && !apps.some(app => app.ref === scope.app)) this.clear(sessionId);
    const current = this.sessions.get(sessionId);
    return { enabled: current?.enabled ?? false, ...(current?.app ? { app: current.app } : {}), apps };
  }

  async set({ sessionId, enabled, app }, signal) {
    if (!sessionId || typeof enabled !== "boolean") throw new Error("Choose a valid application access setting for the current conversation");
    if (!enabled) this.clear(sessionId);
    const revision = this.bump(sessionId);
    const apps = await this.applications.list("", signal);
    signal?.throwIfAborted();
    if (this.revisions.get(sessionId) !== revision) {
      const current = this.sessions.get(sessionId);
      return { enabled: current?.enabled ?? false, ...(current?.app ? { app: current.app } : {}), apps };
    }
    if (app && !apps.some(candidate => candidate.ref === app)) throw new Error("The selected application is unavailable. Refresh the application list.");
    const before = this.sessions.get(sessionId);
    if (!before || before.app !== app || before.enabled !== enabled) {
      this.clear(sessionId);
      if (enabled || app) {
        this.sessions.set(sessionId, { app, enabled, grants: new Set(), controller: new AbortController() });
        while (this.sessions.size > this.maxSessions) this.clear(this.sessions.keys().next().value);
      }
    }
    return { enabled, ...(app ? { app } : {}), apps };
  }

  async find(sessionId, signal, query = "") {
    const scope = this.get(sessionId);
    if (!scope) throw new Error("Enable application access in /usecomputer for this conversation, or ask the user to reference an app with @.");
    signal = signal ? AbortSignal.any([signal, scope.controller.signal]) : scope.controller.signal;
    signal.throwIfAborted();
    if (scope.app) {
      const app = (await this.applications.list("", signal)).find(item => item.ref === scope.app);
      signal.throwIfAborted();
      if (!app) {
        this.clear(sessionId);
        throw new Error("The selected application is unavailable. Ask the user to choose it again in /usecomputer.");
      }
      return { status: "authorized", app: app.ref, label: app.displayName || app.product || app.name, title: app.title || "" };
    }
    const matches = await this.applications.list(query || "", signal);
    signal.throwIfAborted();
    if (!matches.length) {
      return { status: "no_match", message: query
        ? "No running application matches that query. Try another app name or omit query to list running applications."
        : "No running application windows are currently available." };
    }
    for (const item of matches.slice(0, 20)) {
      scope.grants.delete(item.ref);
      scope.grants.add(item.ref);
      while (scope.grants.size > 64) scope.grants.delete(scope.grants.values().next().value);
    }
    if (matches.length === 1) {
      const app = matches[0];
      return { status: "authorized", app: app.ref, label: app.displayName || app.product || app.name, title: app.title || "" };
    }
    return {
      status: "authorized",
      apps: matches.slice(0, 20).map(app => ({ app: app.ref, label: app.displayName || app.product || app.name, title: app.title || "" })),
    };
  }
}
