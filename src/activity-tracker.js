import { randomUUID } from "node:crypto";
import { clip } from "./output.js";
import {
  isActiveForegroundGuard,
  resolveActivityProgress,
  resolveMatrixPattern,
} from "./activity-model.js";

export { isActiveForegroundGuard, resolveActivityProgress, resolveMatrixPattern };

const MAX_RECENT = 10;
const MAX_STEPS = 12;

function hostOf(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "file:" ? "本地文件" : parsed.hostname || value;
  } catch {
    return clip(String(value || ""), 48);
  }
}

export function describeBrowserStep(step = {}, meta = {}) {
  const target = clip(meta.targetName || step.selector || step.ref || "", 36);
  const cleanDetail = meta.detail || (meta.targetName ? "" : target);
  const op = step.op || "act";
  switch (step.op) {
    case "click":
      return { action: target ? `点击「${target}」` : "点击元素", badge: "点击", detail: cleanDetail, op };
    case "fill": {
      const len = typeof step.value === "string" ? step.value.length : 0;
      const preview = meta.sensitive ? "••••" : len ? clip(step.value.replace(/\s+/g, " "), 24) : "";
      return {
        action: target ? `在「${target}」输入文本` : "输入文本",
        badge: meta.sensitive ? "输入密码" : `输入 ${len} 字`,
        detail: preview || cleanDetail,
        op,
      };
    }
    case "press":
      return { action: `按键 ${clip(step.value || "", 24)}`, badge: `按键 ${clip(step.value || "", 14)}`, detail: cleanDetail, op };
    case "select":
      return { action: target ? `选择「${target}」选项` : "选择下拉选项", badge: "选择", detail: clip(step.value || "", 28), op };
    case "check":
      return { action: `${step.checked === false ? "取消勾选" : "勾选"}${target ? `「${target}」` : "复选框"}`, badge: step.checked === false ? "取消勾选" : "勾选", detail: cleanDetail, op };
    case "hover":
      return { action: target ? `悬停在「${target}」` : "悬停元素", badge: "悬停", detail: cleanDetail, op };
    case "scroll": {
      const amount = Number.isFinite(step.amount) ? step.amount : 600;
      const dir = amount < 0 ? "向上" : "向下";
      return { action: `${dir}滚动页面 (${Math.abs(amount)}px)`, badge: amount < 0 ? "↑ 滚动" : "↓ 滚动", detail: `${dir} ${Math.abs(amount)}px`, op };
    }
    case "navigate": {
      const host = hostOf(step.value);
      return { action: `跳转至 ${host}`, badge: "跳转", detail: clip(step.value || "", 80), op };
    }
    case "back":
      return { action: "返回上一页", badge: "后退", detail: "", op };
    case "forward":
      return { action: "前进到下一页", badge: "前进", detail: "", op };
    case "wait":
      return { action: target ? `等待「${target}」${step.state === "hidden" ? "隐藏" : "出现"}` : "等待页面状态", badge: "等待", detail: cleanDetail, op };
    case "extract":
      return { action: target ? `提取「${target}」内容` : "提取页面内容", badge: "提取", detail: (step.fields || ["text"]).join(", "), op };
    case "upload": {
      const count = step.files?.length || 0;
      return { action: `上传 ${count} 个文件`, badge: `上传 ${count} 文件`, detail: cleanDetail, op };
    }
    case "drag": {
      const to = clip(meta.toName || step.toSelector || step.toRef || "", 28);
      return { action: to ? `拖拽至「${to}」` : "拖拽元素", badge: "拖拽", detail: target && to ? `${target} → ${to}` : target || to, op };
    }
    case "drop": {
      const count = step.files?.length || 0;
      return { action: count ? `投放 ${count} 个文件` : "投放数据到元素", badge: "投放", detail: cleanDetail, op };
    }
    default:
      return { action: `执行 ${clip(step.op || "操作", 24)}`, badge: clip(step.op || "操作", 12), detail: cleanDetail, op };
  }
}

export function describeDesktopStep(tool, args = {}, meta = {}) {
  const target = clip(meta.targetName || args.element?.name || args.element_token || "", 32);
  const point = Number.isFinite(args.x) && Number.isFinite(args.y) ? `(${Math.round(args.x)}, ${Math.round(args.y)})` : "";
  const op = tool || "act";
  switch (tool) {
    case "get_window_state":
    case "get_app_state":
      return {
        action: args.include_screenshot ? "截取应用画面与控件" : "读取窗口控件树",
        badge: args.include_screenshot ? "截屏读取" : "读取控件",
        detail: args.query ? `筛选 ${clip(args.query, 24)}` : "",
        op,
      };
    case "screenshot":
      return { action: "截取应用窗口画面", badge: "截屏", detail: "", op };
    case "click":
      return { action: target ? `点击「${target}」` : "点击目标位置", badge: "点击", detail: target ? "" : point, op };
    case "double_click":
      return { action: target ? `双击「${target}」` : "双击目标位置", badge: "双击", detail: target ? "" : point, op };
    case "right_click":
      return { action: target ? `右键「${target}」` : "右键点击位置", badge: "右键", detail: target ? "" : point, op };
    case "drag": {
      const from = Number.isFinite(args.from_x) && Number.isFinite(args.from_y) ? `(${Math.round(args.from_x)}, ${Math.round(args.from_y)})` : "";
      const to = Number.isFinite(args.to_x) && Number.isFinite(args.to_y) ? `(${Math.round(args.to_x)}, ${Math.round(args.to_y)})` : "";
      return { action: "拖拽窗口内容", badge: "拖拽", detail: from && to ? `${from} → ${to}` : "", op };
    }
    case "scroll": {
      const dirMap = { up: "向上", down: "向下", left: "向左", right: "向右" };
      const dir = dirMap[args.direction] || "滚动";
      return { action: `${dir}滚动窗口`, badge: `${dir}滚动`, detail: point, op };
    }
    case "type_text": {
      const len = typeof args.text === "string" ? args.text.length : 0;
      return { action: target ? `在「${target}」输入 ${len} 字` : `输入文本 (${len} 字)`, badge: `输入 ${len} 字`, detail: target ? "" : point, op };
    }
    case "set_value": {
      const len = typeof args.value === "string" ? args.value.length : 0;
      return { action: target ? `设置「${target}」内容` : `设置控件值 (${len} 字)`, badge: "填入值", detail: "", op };
    }
    case "press_key":
      return { action: `按键 ${clip(args.key || "", 24)}`, badge: clip(args.key || "按键", 16), detail: target || point, op };
    case "hotkey": {
      const chord = Array.isArray(args.keys) ? args.keys.join(" + ") : "";
      return { action: `组合键 ${clip(chord, 28)}`, badge: clip(chord || "组合键", 20), detail: target || point, op };
    }
    default:
      return { action: `执行 ${clip(tool || "桌面操作", 28)}`, badge: clip(tool || "操作", 14), detail: target || point, op };
  }
}

function projectRecord(record) {
  return {
    id: record.id,
    sessionId: record.sessionId,
    channel: record.channel,
    tool: record.tool,
    ...(record.op ? { op: record.op } : {}),
    pattern: resolveMatrixPattern(record),
    targetRef: record.targetRef,
    targetLabel: record.targetLabel,
    targetSublabel: record.targetSublabel,
    status: record.status,
    action: record.action,
    detail: record.detail,
    ...(record.notice ? { notice: record.notice } : {}),
    ...(record.foregroundRequired ? { foregroundRequired: true } : {}),
    stepIndex: record.stepIndex,
    stepTotal: record.stepTotal,
    ...(typeof record.progress === "number" ? { progress: record.progress } : {}),
    startedAt: record.startedAt,
    updatedAt: record.updatedAt,
    ...(record.endedAt !== undefined ? { endedAt: record.endedAt } : {}),
    stoppable: record.stoppable,
    focusable: record.focusable,
    steps: record.steps.map(step => ({ ...step })),
  };
}

function clampProgress(value) {
  if (!Number.isFinite(value)) return undefined;
  return Math.max(0, Math.min(1, Math.round(value * 1000) / 1000));
}

export class ActivityTracker {
  constructor({ onChange } = {}) {
    this.active = new Map();
    this.stops = new Map();
    this.recent = [];
    this.revision = 0;
    this.onChange = onChange;
  }

  emitChange(record) {
    this.revision++;
    try { this.onChange?.(record ? projectRecord(record) : undefined, this.revision); } catch {}
  }

  begin(meta = {}, { onStop } = {}) {
    const id = randomUUID().slice(0, 8);
    const now = Date.now();
    const record = {
      id,
      sessionId: meta.sessionId,
      channel: meta.channel || "browser",
      tool: clip(meta.tool || "operation", 64),
      op: meta.op ? clip(meta.op, 32) : "",
      targetRef: meta.targetRef,
      targetLabel: clip(meta.targetLabel || "当前目标", 72),
      targetSublabel: clip(meta.targetSublabel || "", 64),
      status: meta.status || "running",
      action: clip(meta.action || "正在准备操作…", 96),
      detail: clip(meta.detail || "", 96),
      notice: clip(meta.notice || "", 96),
      foregroundRequired: meta.foregroundRequired === true,
      stepIndex: meta.stepIndex,
      stepTotal: meta.stepTotal,
      progress: clampProgress(meta.progress),
      startedAt: now,
      updatedAt: now,
      stoppable: typeof onStop === "function",
      focusable: meta.focusable === true,
      steps: [],
    };
    this.active.set(id, record);
    if (typeof onStop === "function") this.stops.set(id, onStop);
    this.emitChange(record);

    let finished = false;
    let activeStep;
    const finishCurrentStep = (status, detail) => {
      if (!activeStep || activeStep.status !== "running") return;
      activeStep.status = status;
      activeStep.endedAt = Date.now();
      if (detail) activeStep.detail = clip(detail, 96);
    };

    return {
      id,
      bindStop: fn => {
        if (finished) return;
        if (typeof fn === "function") {
          this.stops.set(id, fn);
          record.stoppable = true;
        } else {
          this.stops.delete(id);
          record.stoppable = false;
        }
        record.updatedAt = Date.now();
        this.emitChange(record);
      },
      update: (patch = {}) => {
        if (finished) return;
        if (patch.op !== undefined) record.op = clip(patch.op || "", 32);
        if (patch.targetRef !== undefined) record.targetRef = patch.targetRef;
        if (patch.targetLabel !== undefined) record.targetLabel = clip(patch.targetLabel, 72);
        if (patch.targetSublabel !== undefined) record.targetSublabel = clip(patch.targetSublabel, 64);
        if (patch.status !== undefined) record.status = patch.status;
        if (patch.action !== undefined) record.action = clip(patch.action, 96);
        if (patch.detail !== undefined) record.detail = clip(patch.detail, 96);
        if (patch.notice !== undefined) record.notice = clip(patch.notice || "", 96);
        if (patch.foregroundRequired !== undefined) record.foregroundRequired = patch.foregroundRequired === true;
        if (patch.stepIndex !== undefined) record.stepIndex = patch.stepIndex;
        if (patch.stepTotal !== undefined) record.stepTotal = patch.stepTotal;
        if (patch.progress !== undefined) record.progress = clampProgress(patch.progress);
        if (patch.focusable !== undefined) record.focusable = patch.focusable === true;
        record.updatedAt = Date.now();
        this.emitChange(record);
      },
      step: ({ index, total, label, detail, progress, op } = {}) => {
        if (finished) return;
        finishCurrentStep("completed");
        const step = {
          index: index ?? record.steps.length + 1,
          label: clip(label || "执行步骤", 80),
          detail: clip(detail || "", 96),
          status: "running",
          startedAt: Date.now(),
        };
        record.steps.push(step);
        while (record.steps.length > MAX_STEPS) record.steps.shift();
        activeStep = step;
        record.status = "running";
        if (op !== undefined) record.op = clip(op || "", 32);
        record.action = step.label;
        record.detail = step.detail;
        if (index !== undefined) record.stepIndex = index;
        if (total !== undefined) record.stepTotal = total;
        if (progress !== undefined) record.progress = clampProgress(progress);
        else if (record.stepIndex && record.stepTotal && record.stepTotal > 0) {
          record.progress = clampProgress((record.stepIndex - 0.35) / record.stepTotal);
        }
        record.updatedAt = Date.now();
        this.emitChange(record);
      },
      finishStep: (status = "completed", detail) => {
        if (finished) return;
        finishCurrentStep(status, detail);
        if (status === "completed" && record.stepIndex && record.stepTotal && record.stepTotal > 0) {
          record.progress = clampProgress(record.stepIndex / record.stepTotal);
        }
        record.updatedAt = Date.now();
        this.emitChange(record);
      },
      finish: (status = "completed", summary) => {
        if (finished) return;
        finished = true;
        finishCurrentStep(status === "completed" ? "completed" : status === "cancelled" ? "cancelled" : "failed");
        record.status = status;
        if (summary) record.action = clip(summary, 96);
        if (status === "completed") record.progress = 1;
        record.stoppable = false;
        record.endedAt = Date.now();
        record.updatedAt = record.endedAt;
        this.active.delete(id);
        this.stops.delete(id);
        this.recent.unshift(projectRecord(record));
        while (this.recent.length > MAX_RECENT) this.recent.pop();
        this.emitChange(record);
      },
    };
  }

  stop({ id, sessionId, targetRef } = {}) {
    let count = 0;
    for (const [entryId, record] of [...this.active.entries()]) {
      if (id && entryId !== id) continue;
      if (sessionId && record.sessionId && record.sessionId !== sessionId) continue;
      if (targetRef && record.targetRef !== targetRef) continue;
      const fn = this.stops.get(entryId);
      if (typeof fn === "function") {
        try {
          if (fn() !== false) count++;
        } catch {}
      }
    }
    return { stopped: count > 0, count };
  }

  activeForTarget(targetRef) {
    if (!targetRef) return undefined;
    for (const record of this.active.values()) {
      if (record.targetRef === targetRef) return projectRecord(record);
    }
    return undefined;
  }

  snapshot({ sessionId } = {}) {
    const matches = item => !sessionId || !item.sessionId || item.sessionId === sessionId;
    return {
      active: [...this.active.values()].filter(matches).map(projectRecord),
      recent: this.recent.filter(matches).slice(0, 6),
      revision: this.revision,
    };
  }

  close() {
    for (const fn of this.stops.values()) {
      try { fn(); } catch {}
    }
    this.stops.clear();
    this.active.clear();
    this.recent = [];
    this.revision++;
  }
}
