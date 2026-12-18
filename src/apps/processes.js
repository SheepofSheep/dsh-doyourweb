import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash, randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import path from "node:path";
import { windowsInventory, windowInspection, usefulWindows } from "./windows.js";
import { windowsWorker } from "./powershell.js";

export const runFile = promisify(execFile);

export class AppUnavailable extends Error {
  constructor(message = "Application exited or its window changed; select the current application again or use DSH Computer Use with separate permission") { super(message); this.code = "APP_WINDOW_UNAVAILABLE"; }
}

function awaitWithSignal(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      value => { signal.removeEventListener("abort", onAbort); resolve(value); },
      error => { signal.removeEventListener("abort", onAbort); reject(error); },
    );
  });
}

export async function processWindows({ signal } = {}) {
  if (process.platform === "win32") {
    const { stdout } = await windowsWorker.run(windowsInventory, { signal });
    const value = stdout.trim() ? JSON.parse(stdout.replace(/^\uFEFF/, "")) : [];
    const windows = usefulWindows(Array.isArray(value) ? value : [value]);
    return windows;
  }
  throw new Error("Running-app inventory currently requires Windows. For GUI work use DSH Computer Use where available");
}

async function inspectWindow(app, { signal, present = false } = {}) {
  const script = app.windowId && process.platform === "win32" && windowInspection(app, present);
  if (!script) return;
  const { stdout } = await windowsWorker.run(script, { signal, timeout: 5000 });
  const row = stdout ? JSON.parse(stdout) : null;
  if (row) return { ...app, ...row, zOrder: app.zOrder };
}

export async function findExecutable(command, extra = []) {
  if (!command || typeof command !== "string") return;
  if (!path.isAbsolute(command) && /[\\/]/.test(command)) return;
  const extensions = process.platform === "win32" && !path.extname(command) ? [".exe", ".cmd", ".bat", ""] : [""];
  const directories = path.isAbsolute(command) ? [""] : [...extra, ...(process.env.PATH || "").split(path.delimiter)].filter(directory => directory && path.isAbsolute(directory));
  for (const directory of directories) for (const extension of extensions) {
    const file = path.resolve(directory, command + extension);
    try { if ((await stat(file)).isFile()) return file; } catch { /* Continue PATH search. */ }
  }
}

export class AppInventory {
  constructor({ inventory = processWindows, inspect = inventory === processWindows ? inspectWindow : undefined } = {}) { this.inventory = inventory; this.inspect = inspect; this.runtime = randomUUID(); this.apps = new Map(); this.known = new Map(); this.updated = 0; this.pending = undefined; }
  async list(query = "", signal, refresh = false) {
    signal?.throwIfAborted();
    if (refresh || Date.now() - this.updated > 2500) {
      if (!this.pending) {
        // Shared enumeration must not bind to the first caller's AbortSignal;
        // cancelling one menu query would otherwise abort overlapping callers
        // and tear down the resident Windows PowerShell worker.
        this.pending = (async () => {
          const rows = await this.inventory({}); const next = new Map();
          for (const row of rows.slice(0, 500)) {
            const identity = createHash("sha256").update(`${row.pid}:${row.windowId}:${row.started}:${row.path || row.name}`).digest("hex").slice(0, 24);
            const ref = `dsh-app://${this.runtime}/${identity}`;
            next.set(ref, { ...row, ref });
          }
          // Keep an explicitly selected identity usable by background connectors after its window closes.
          for (const [ref, row] of next) this.known.set(ref, row);
          for (const [ref, row] of this.apps) if (!next.has(ref) && [...next.values()].some(item => item.pid === row.pid && item.windowId === row.windowId && item.started === row.started)) next.set(ref, row);
          while (this.known.size > 500) this.known.delete(this.known.keys().next().value);
          this.apps = next; this.updated = Date.now();
        })().finally(() => { this.pending = undefined; });
        this.pending.catch(() => {});
      }
      await awaitWithSignal(this.pending, signal);
    }
    signal?.throwIfAborted();
    const needle = query.trim().toLowerCase().replace(/\.exe$/, "");
    return [...new Map([...this.apps.values()].map(app => [`${app.pid}:${app.windowId}:${app.started}:${app.path}`, app])).values()].filter(app => !needle || `${app.name} ${app.product || ""} ${app.displayName || ""} ${app.title}`.toLowerCase().includes(needle)).slice(0, 60);
  }
  async resolve(ref, signal, { fresh = false, window = true } = {}) {
    signal?.throwIfAborted();
    const selected = this.known.get(ref);
    if (!window) { if (!selected) throw new AppUnavailable(); return selected; }
    if (fresh && this.inspect) {
      const app = selected?.windowId && await this.inspect(selected, { signal });
      if (!app) throw new AppUnavailable();
      return app;
    }
    if (!this.apps.has(ref)) throw new AppUnavailable();
    await this.list("", signal, fresh); const app = this.apps.get(ref);
    if (!app?.windowId) throw new AppUnavailable();
    return app;
  }
  async showWindow(ref, signal) {
    const app = await this.resolve(ref, signal, { window: false });
    return !!(app.windowId && await this.inspect?.(app, { signal, present: true }));
  }
}

export const appRefs = text => [...new Set(text.match(/dsh-app:\/\/[a-f0-9-]{36}\/[a-f0-9]{24}/gi) || [])];
