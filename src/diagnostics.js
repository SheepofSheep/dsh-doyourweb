import { randomUUID } from "node:crypto";

export const LOG_LEVELS = Object.freeze(["error", "warn", "info"]);
const VALID_SOURCES = new Set(["bridge", "browser", "desktop", "host"]);
const WARN_PHASES = new Set([
  "decorate_failed",
  "compatibility_warning",
  "slow_command",
  "background_refused",
  "foreground_required",
  "cancelled",
  "stale_snapshot",
  "retry_blocked",
]);
const ERROR_PHASES = new Set([
  "server_error",
  "handler_error",
  "timeout",
  "disconnect",
  "connect_failed",
  "tool_failed",
  "send_failed",
]);
const SLOW_COMMAND_MS = 3000;

function classifyCode({ phase, error, level, elapsedMs }) {
  if (error) {
    const text = String(error?.message || error);
    if (/timed?\s*out|timeout/i.test(text)) return "TIMEOUT";
    if (/disconnect|closed|stopped|detached/i.test(text)) return "DISCONNECTED";
    if (/permission|denied|not allowed|authorized|unauthorized/i.test(text)) return "PERMISSION";
    if (/stale|navigated|reloaded/i.test(text)) return "STALE_SNAPSHOT";
    if (/cancel|abort/i.test(text)) return "CANCELLED";
    if (/not found|no element|no node|missing/i.test(text)) return "NOT_FOUND";
    if (phase === "decorate_failed") return "DECORATE_FAILED";
    return "COMMAND_FAILED";
  }
  if (phase === "compatibility_warning") return "VERSION_MISMATCH";
  if (phase === "foreground_required" || phase === "background_refused") return "FOREGROUND_REQUIRED";
  if (phase === "cancelled") return "CANCELLED";
  if (phase === "decorate_failed") return "DECORATE_FAILED";
  if (level === "warn" && elapsedMs >= SLOW_COMMAND_MS) return "SLOW_COMMAND";
  return undefined;
}

function classifyLevel({ level, phase, error, elapsedMs }) {
  if (LOG_LEVELS.includes(level)) return level;
  if (WARN_PHASES.has(phase)) return "warn";
  if (error || ERROR_PHASES.has(phase)) return "error";
  if (elapsedMs >= SLOW_COMMAND_MS && ["host_response", "connect_ready"].includes(phase)) return "warn";
  return "info";
}

// Deliberately accept metadata only. Neither command params nor raw errors enter this store.
export class Diagnostics {
  constructor({ capacity = 600, version = "unknown", recordInfo = false } = {}) {
    this.capacity = capacity;
    this.version = version;
    this.enabled = true;
    this.recordInfo = Boolean(recordInfo);
    this.events = [];
    this.droppedInfo = 0;
    this.run = randomUUID().slice(0, 8);
  }

  record({ id = "", method = "", phase = "event", elapsedMs = 0, error, extensionVersion, level, source } = {}) {
    if (!this.enabled) return;
    const ms = Math.max(0, Math.round(Number(elapsedMs) || 0));
    const resolvedLevel = classifyLevel({ level, phase, error, elapsedMs: ms });
    if (resolvedLevel === "info" && !this.recordInfo) {
      this.droppedInfo += 1;
      return;
    }
    const code = classifyCode({ phase, error, level: resolvedLevel, elapsedMs: ms });
    this.events.push({
      time: new Date().toISOString(),
      level: resolvedLevel,
      ...(VALID_SOURCES.has(source) ? { source } : {}),
      correlationId: `${this.run}:${id}`,
      method: /^[A-Za-z][\w.-]{0,99}$/.test(method) ? method : "unknown",
      phase: /^[A-Za-z][\w.-]{0,63}$/.test(String(phase || "")) ? String(phase) : "event",
      elapsedMs: ms,
      ...(code ? { code } : {}),
      version: this.version,
      ...(/^[\d.]{1,24}$/.test(extensionVersion || "") ? { extensionVersion } : {}),
    });
    if (this.events.length > this.capacity) this.events.splice(0, this.events.length - this.capacity);
  }

  summary() {
    let error = 0, warn = 0, info = 0;
    const byCode = {};
    for (const event of this.events) {
      if (event.level === "error") error += 1;
      else if (event.level === "warn") warn += 1;
      else info += 1;
      if (event.code && event.level !== "info") {
        byCode[event.code] = (byCode[event.code] || 0) + 1;
      }
    }
    return {
      total: this.events.length,
      error,
      warn,
      info,
      droppedInfo: this.droppedInfo,
      byCode,
    };
  }

  state({ clear = false, enabled, recordInfo } = {}) {
    if (enabled !== undefined) this.enabled = Boolean(enabled);
    if (recordInfo !== undefined) this.recordInfo = Boolean(recordInfo);
    if (clear) {
      this.events.length = 0;
      this.droppedInfo = 0;
    }
    return {
      enabled: this.enabled,
      recordInfo: this.recordInfo,
      capacity: this.capacity,
      events: this.events.slice(),
      summary: this.summary(),
      version: this.version,
    };
  }
}
