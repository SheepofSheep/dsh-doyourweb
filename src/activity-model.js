// Pure browser- and Node-safe domain helpers shared by ActivityTracker, ActivityDock, and BrowserPanel.

const SCAN_OPS = new Set([
  "read", "extract", "wait", "get_window_state", "get_app_state",
  "screenshot", "controls", "capabilities", "focus_window",
]);
const FLOW_OPS = new Set([
  "fill", "type_text", "set_value", "press", "press_key", "hotkey",
  "scroll", "drag", "drop", "upload", "navigate", "back", "forward",
]);
const SCAN_TOOLS = new Set(["browser_read", "browser_find", "app_discover"]);

export function isActiveForegroundGuard(record) {
  if (!record) return false;
  if (record.status !== "running" && record.status !== "waiting") return false;
  return record.foregroundRequired === true || Boolean(record.notice);
}

export function resolveActivityProgress(record) {
  if (!record) return undefined;
  if (record.status === "completed") return 100;
  if (typeof record.progress === "number" && Number.isFinite(record.progress)) {
    return Math.round(Math.max(0, Math.min(1, record.progress)) * 100);
  }
  if (record.stepIndex && record.stepTotal && record.stepTotal > 1) {
    const ratio = (record.stepIndex - 0.35) / record.stepTotal;
    return Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  }
  return undefined;
}

export function resolveMatrixPattern(record) {
  if (!record || record.status === "idle") return "idle";
  if (record.status === "waiting") return "waiting";
  if (record.status === "completed") return "completed";
  if (record.status === "failed" || record.status === "cancelled") return "failed";
  if (typeof record.pattern === "string" && record.pattern) return record.pattern;
  const op = String(record.op || "");
  if (SCAN_OPS.has(op)) return "scan";
  if (FLOW_OPS.has(op)) return "flow";
  const tool = String(record.tool || "");
  if (SCAN_TOOLS.has(tool)) return "scan";
  if (tool === "app_call") return "flow";
  return "pulse";
}

export function channelLabel(channel) {
  return channel === "desktop" ? "桌面" : channel === "app" ? "应用" : "浏览器";
}

export function statusLabel(status) {
  switch (status) {
    case "idle": return "待命";
    case "waiting": return "待确认";
    case "completed": return "已完成";
    case "failed": return "未完成";
    case "cancelled": return "已停止";
    default: return "执行中";
  }
}
