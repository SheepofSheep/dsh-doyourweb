export class SessionApplicationAccess {
  constructor(applications) {
    this.applications = applications;
    this.sessions = new Map();
  }

  clear(sessionId) {
    const scope = this.sessions.get(sessionId);
    this.sessions.delete(sessionId);
    scope?.controller.abort(new Error("Application access for this conversation changed"));
  }

  close() { for (const sessionId of this.sessions.keys()) this.clear(sessionId); }

  get(sessionId) {
    const scope = this.sessions.get(sessionId);
    return scope?.enabled ? scope : undefined;
  }

  async state(sessionId, signal) {
    const apps = await this.applications.list("", signal);
    const scope = this.sessions.get(sessionId);
    if (scope && !apps.some(app => app.ref === scope.app)) this.clear(sessionId);
    const current = this.sessions.get(sessionId);
    return { enabled: current?.enabled ?? false, ...(current ? { app: current.app } : {}), apps };
  }

  async set({ sessionId, enabled, app }, signal) {
    if (!sessionId || enabled === undefined || (enabled && !app)) throw new Error("Choose an application for the current conversation");
    if (!enabled) this.clear(sessionId);
    const apps = await this.applications.list("", signal);
    signal?.throwIfAborted();
    if (app && !apps.some(candidate => candidate.ref === app)) throw new Error("The selected application is unavailable. Refresh the application list.");
    const before = this.sessions.get(sessionId);
    if (before?.app !== app || before?.enabled !== enabled) {
      this.clear(sessionId);
      if (app) this.sessions.set(sessionId, { app, enabled, controller: new AbortController() });
    }
    return { enabled, ...(app ? { app } : {}), apps };
  }

  async find(sessionId, signal) {
    const scope = this.get(sessionId);
    if (!scope) throw new Error("Enable application access and select a program in /usecomputer for this conversation, or ask the user to reference an app with @.");
    signal = signal ? AbortSignal.any([signal, scope.controller.signal]) : scope.controller.signal;
    signal.throwIfAborted();
    const app = (await this.applications.list("", signal)).find(app => app.ref === scope.app);
    signal.throwIfAborted();
    if (!app) {
      this.clear(sessionId);
      throw new Error("The selected application is unavailable. Ask the user to choose it again in /usecomputer.");
    }
    return { status: "authorized", app: app.ref, label: app.displayName || app.product || app.name, title: app.title || "" };
  }
}
