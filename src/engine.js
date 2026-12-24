import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { mkdir, stat, access, realpath, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { canControl } from "./protocol.js";
import { clip, serialize } from "./output.js";
import { browserActivity } from "./activity.js";
import { describeBrowserStep, resolveMatrixPattern } from "./activity-tracker.js";
import { NetworkCapture } from "./network.js";
import { CaptureStore } from "./captures.js";

export function pageChunk(snapshot, offset = 0, limit = 2400) {
  if (!Number.isInteger(offset) || offset < 0 || offset > snapshot.text.length) throw new Error("Invalid snapshot cursor");
  const end = Math.min(snapshot.text.length, offset + limit);
  const newline = snapshot.text.lastIndexOf("\n", end - 1);
  const boundary = end < snapshot.text.length && newline > offset ? newline + 1 : end;
  return {
    snapshot: snapshot.id, url: snapshot.url, title: snapshot.title,
    content: snapshot.text.slice(offset, boundary),
    ...(boundary < snapshot.text.length ? { cursor: `${snapshot.id}:${boundary}`, omittedChars: snapshot.text.length - boundary } : {}),
  };
}

function boundedChunk(state, offset, limit, extra) {
  const metadata = { ...state, title: clip(state.title, Math.min(128, Math.floor(limit / 10))),
    url: clip(state.url, Math.min(512, Math.floor(limit / 5))) };
  let truncated = metadata.title !== state.title || metadata.url !== state.url;
  const result = length => ({ ...extra, ...pageChunk(metadata, offset, length),
    ...(truncated ? { metadataTruncated: true } : {}) });
  const minimum = offset < state.text.length ? 1 : 0;
  // Reserve metadata and cursor first, then fit the JSON-escaped text. Raw
  // character limits alone miss long titles, URLs, quotes and context escaping.
  for (const field of ["title", "url"]) {
    if (serialize(result(minimum)).length <= limit) break;
    metadata[field] = undefined;
    truncated = true;
  }
  if (serialize(result(minimum)).length > limit) throw new Error("Output budget is too small for the action receipt; increase limit");
  let low = minimum, high = Math.min(state.text.length - offset, limit);
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (serialize(result(middle)).length <= limit) low = middle;
    else high = middle - 1;
  }
  return result(low);
}

function checkpoint(signal) { signal?.throwIfAborted(); }

function boundedExtraction(index, data, limit) {
  const result = { index, rows: data.rows, omittedRows: data.totalRows - data.rows.length,
    ...(data.truncated ? { truncated: true } : {}) };
  const dropRow = () => { result.rows.pop(); result.omittedRows++; };
  if (serialize(result).length <= limit) return result;
  result.truncated = true;
  while (result.rows.length > 1 && serialize(result).length > limit) dropRow();
  if (result.rows.length) {
    for (let size = 100; serialize(result).length > limit && size >= 4; size = Math.floor(size / 2)) {
      for (const key of Object.keys(result.rows[0])) result.rows[0][key] = clip(result.rows[0][key], size);
    }
    if (serialize(result).length > limit) dropRow();
  }
  return result;
}

function boundAction(result, cap = 1400) {
  const budget = Math.max(400, Math.min(8000, cap));
  for (const [object, key] of [[result.failure, "error"], [result.expectation, "error"], [result, "readError"], [result, "url"]]) {
    while (serialize(result).length > budget && object?.[key]?.length > 16) {
      object[key] = clip(object[key], Math.floor(object[key].length / 2));
      if (key === "url") result.metadataTruncated = true;
    }
  }
  while (serialize(result).length > budget) {
    const entry = result.results?.filter(entry => entry.rows?.length)
      .sort((a, b) => serialize(b).length - serialize(a).length)[0];
    if (!entry) {
      const upload = result.results?.find(entry => entry.files?.length);
      if (!upload) break;
      upload.files.pop(); upload.omittedFiles = (upload.omittedFiles || 0) + 1;
      continue;
    }
    entry.rows.pop(); entry.omittedRows++; entry.truncated = true;
  }
  // `completed` has no per-item cost to trade away: a twelve-step batch is ~370
  // characters on its own, which alone can exceed a small budget. Collapse it to a
  // count rather than returning a receipt over the budget the caller configured.
  if (Array.isArray(result.completed) && result.completed.length) {
    while (serialize(result).length > budget && result.completed.length > 1) {
      result.completed.pop();
      result.completedTruncated = true;
    }
    if (serialize(result).length > budget) {
      result.completedCount = result.completed.length;
      result.completed = [];
      result.completedTruncated = true;
    }
  }
  return result;
}

function boundedQueryResult(info, limit, extra) {
  const query = clip(info.query, Math.min(80, Math.floor(limit / 6)));
  const matches = (info.matches || []).map(match => ({ ...match }));
  const result = {
    ...extra,
    url: clip(info.url, Math.min(512, Math.floor(limit / 5))),
    title: clip(info.title, Math.min(128, Math.floor(limit / 10))),
    query,
    status: info.status,
    matchCount: info.matchCount,
    matches,
    ...(info.matchCount > matches.length ? { omittedMatches: info.matchCount - matches.length } : {}),
    message: info.status === "not_found"
      ? `No element matched query "${query}". Try different query text, a CSS selector, or omit query to read the page.`
      : `Query "${query}" matched ${info.matchCount} elements. Narrow the query or pass a unique selector from matches.`,
  };
  if (result.url !== info.url || result.title !== info.title) result.metadataTruncated = true;
  while (result.matches.length && serialize(result).length > limit) {
    result.matches.pop();
    result.omittedMatches = info.matchCount - result.matches.length;
  }
  for (const field of ["title", "url"]) {
    if (serialize(result).length <= limit) break;
    delete result[field];
    result.metadataTruncated = true;
  }
  while (serialize(result).length > limit && result.message.length > 24) {
    result.message = clip(result.message, Math.floor(result.message.length / 2));
  }
  return result;
}

async function describeQueryMatches(locator, maxMatches = 8) {
  if (typeof locator.evaluateAll !== "function") return [];
  try {
    return await locator.evaluateAll((nodes, limit) => nodes.slice(0, limit).map((node, index) => {
      const tag = (node.localName || node.tagName || "element").toLowerCase();
      const role = node.getAttribute?.("role") || undefined;
      const text = (node.innerText ?? node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
      let selector;
      if (node.id && typeof CSS !== "undefined" && typeof CSS.escape === "function") {
        const candidate = `#${CSS.escape(node.id)}`;
        try {
          if (node.ownerDocument?.querySelectorAll?.(candidate).length === 1) selector = candidate;
        } catch {}
      }
      if (!selector) {
        for (const attr of ["data-testid", "name", "aria-label"]) {
          const value = node.getAttribute?.(attr);
          if (value && value.length <= 60) {
            const candidate = `${tag}[${attr}=${JSON.stringify(value)}]`;
            try {
              if (node.ownerDocument?.querySelectorAll?.(candidate).length === 1) {
                selector = candidate;
                break;
              }
            } catch {}
          }
        }
      }
      return { index: index + 1, tag, ...(role ? { role } : {}), ...(selector ? { selector } : {}), text };
    }), maxMatches);
  } catch {
    return [];
  }
}

export class BrowserEngine {
  constructor(bridge, { snapshotChars = 2400, maxSnapshots = 8, artifactDir, captureRetention = false, activity } = {}) {
    this.bridge = bridge;
    this.snapshotChars = snapshotChars;
    this.maxSnapshots = Math.max(1, Math.min(32, maxSnapshots));
    this.artifactDir = artifactDir;
    this.captureStore = captureRetention ? new CaptureStore(artifactDir) : undefined;
    this.activity = activity;
    this.states = new Map();
    this.queues = new Map();
    this.receipts = new Map();
    this.recentInputs = new Map();
    this.networks = new Map();
    this.actions = new Map();
    // A released relay invalidates the snapshot, but an uncertain-effect receipt
    // must survive it: it is the only evidence that a dispatched action may still
    // land, and dropping it would let the next call replay the effect.
    this.onRelease = ref => {
      this.states.delete(ref);
      if (!this.receipts.get(ref)?.mayHaveLateEffects) this.receipts.delete(ref);
      this.networks.get(ref)?.close();
      this.networks.delete(ref);
    };
    this.onActivityStop = (ref, reply) => {
      const controller = this.actions.get(ref);
      const stopped = !!controller && !controller.signal.aborted;
      if (stopped) controller.abort(new Error("Stopped from the DoYourWeb extension"));
      reply(stopped);
    };
    this.bridge.on?.("release", this.onRelease);
    this.bridge.on?.("activityStop", this.onActivityStop);
  }

  close() {
    this.bridge.off?.("release", this.onRelease);
    this.bridge.off?.("activityStop", this.onActivityStop);
    this.states.clear();
    this.receipts.clear();
    this.recentInputs.clear();
    for (const capture of this.networks.values()) capture.close();
    this.networks.clear();
  }

  tabIdentity(ref, fallbackUrl = "") {
    try {
      const tab = this.bridge.resolve?.(ref)?.tab;
      if (tab) {
        let host = "";
        try {
          const parsed = new URL(tab.url);
          host = parsed.protocol === "file:" ? "本地文件" : parsed.hostname;
        } catch {}
        return {
          label: tab.title || host || "浏览器标签页",
          sublabel: [tab.browser, host].filter(Boolean).join(" · "),
        };
      }
    } catch {}
    return { label: fallbackUrl || "浏览器标签页", sublabel: "浏览器" };
  }

  async inspectLocator(locator, op) {
    if (!locator?.evaluate) return {};
    try {
      const info = await locator.evaluate((node, op) => {
        const sensitive = node.localName === "input" && node.type === "password";
        const name = (node.getAttribute("aria-label") || node.labels?.[0]?.innerText || node.getAttribute("placeholder")
          || node.getAttribute("title") || (node.isContentEditable ? "" : node.innerText || node.textContent) || "").replace(/\s+/g, " ").trim().slice(0, 36);
        if (window !== window.top) return { name, sensitive, framed: true };
        const { x, y, width, height } = node.getBoundingClientRect();
        const link = node.closest("a[href]");
        const href = link?.localName === "a" && typeof link.target === "string" && link.target.toLowerCase() === "_blank" && !link.hasAttribute("download")
          && !link.hasAttribute("onclick") && !link.hasAttribute("ping") && !link.relList.contains("opener")
          && /^https?:$/.test(link.protocol) && !link.username && !link.password ? link.href : undefined;
        const submit = op === "click" ? node.closest("button, input") : node;
        const form = submit?.form;
        const submits = form && (op === "click" ? ["submit", "image"].includes(submit.type)
          : op === "press" && submit.localName === "input" && ["text", "search", "email", "password", "url", "tel"].includes(submit.type));
        const path = [];
        for (let el = submits ? form : node; el && path.length < 10; el = el.parentElement) {
          if (el.id) { path.push("#" + el.id); break; }
          path.push(el.localName + ":" + (el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0));
        }
        return { name, sensitive, href, submits, identity: path.join("/"), rect: { x, y, width, height } };
      }, op, { timeout: 350 });
      // Child-frame rectangles need Playwright's main-frame coordinate transform.
      const rect = info.framed ? await locator.boundingBox({ timeout: 350 }) : info.rect;
      return { href: info.href, submits: info.submits, identity: info.identity, targetName: info.name, sensitive: info.sensitive, rect: rect?.width > 0 && rect.height > 0 ? rect : undefined };
    } catch {
      // A missing HUD target must not prevent the action's own auto-wait.
      return {};
    }
  }

  async withPage(ref, operation, signal, active = false, pageAccess, meta = {}) {
    checkpoint(signal);
    const controller = active && (this.bridge.cdp || this.activity) ? new AbortController() : undefined;
    const actionSignal = controller ? signal ? AbortSignal.any([signal, controller.signal]) : controller.signal : signal;
    if (controller) this.actions.set(ref, controller);
    const identity = this.tabIdentity(ref);
    const initialAction = meta.action || (active ? "正在操作网页…" : "正在读取网页…");
    const run = this.activity?.begin({
      sessionId: meta.sessionId,
      channel: "browser",
      tool: meta.tool || (active ? "browser_act" : "browser_read"),
      op: meta.op || (active ? "act" : "read"),
      targetRef: ref,
      targetLabel: identity.label,
      targetSublabel: identity.sublabel,
      action: initialAction,
      detail: meta.detail || "",
      stepTotal: meta.stepTotal,
      focusable: true,
    }, controller ? { onStop: () => {
      if (controller.signal.aborted) return false;
      controller.abort(new Error("Stopped from DoYourWeb status bar"));
      return true;
    } } : undefined);
    let hud;
    let status = "completed";
    let finishSummary;
    try {
      const page = await this.bridge.page(ref);
      checkpoint(actionSignal);
      pageAccess?.assertUrl(page.url());
      if (this.bridge.cdp && (active || this.activity)) {
        hud = await browserActivity(this.bridge, ref, {
          status: "running",
          pattern: resolveMatrixPattern({ status: "running", op: meta.op || (active ? "act" : "read"), tool: meta.tool }),
          targetLabel: identity.label,
          action: initialAction,
          detail: meta.detail || "",
          hint: active ? "在 DSH 停止" : "在 DSH 查看",
        }).catch(() => {});
      }
      this.bridge.notifyActivity?.(ref, {
        active: true,
        action: initialAction,
        detail: meta.detail || "",
        stoppable: !!controller,
      });
      const result = await operation(page, actionSignal, { hud, run });
      if (!active) pageAccess?.assertUrl(page.url());
      if (result?.cancelled) { status = "cancelled"; finishSummary = "已停止操作"; }
      else if (result?.failure) { status = "failed"; finishSummary = clip(result.failure.error || "操作未完成", 80); }
      return result;
    } catch (error) {
      status = actionSignal?.aborted ? "cancelled" : "failed";
      finishSummary = status === "cancelled" ? "已停止操作" : clip(error?.message || "操作失败", 80);
      throw error;
    } finally {
      if (controller) this.actions.delete(ref);
      run?.finish(status, finishSummary);
      this.bridge.notifyActivity?.(ref, { active: false });
      await hud?.close(status === "completed");
      this.bridge.release?.(ref);
    }
  }

  async serial(ref, operation) {
    const previous = this.queues.get(ref) || Promise.resolve();
    const current = previous.catch(() => {}).then(operation);
    this.queues.set(ref, current);
    try { return await current; }
    finally { if (this.queues.get(ref) === current) this.queues.delete(ref); }
  }

  getSnapshot(ref, id) {
    const entry = this.states.get(ref);
    if (!entry) return undefined;
    if (entry instanceof Map) return id ? entry.get(id) : [...entry.values()].at(-1);
    return !id || entry.id === id ? entry : undefined;
  }

  latestSnapshot(ref) {
    const entry = this.states.get(ref);
    if (!entry) return undefined;
    return entry instanceof Map ? [...entry.values()].at(-1) : entry;
  }

  rememberSnapshot(ref, state) {
    let history = this.states.get(ref);
    if (!(history instanceof Map)) {
      history = new Map();
      this.states.set(ref, history);
    }
    const previous = [...history.values()].at(-1);
    if (previous && (previous.epoch !== state.epoch || previous.url !== state.url)) {
      history.clear();
    }
    history.delete(state.id);
    history.set(state.id, state);
    while (history.size > this.maxSnapshots) {
      history.delete(history.keys().next().value);
    }
  }

  async resolveReadRoot(page, options = {}) {
    if (options.selector) return page.locator(options.selector);
    // CSS locators pierce shadow roots, which may contain additional body nodes;
    // .first() also prevents strict-mode failures when a page has multiple body nodes.
    let root = page.locator("xpath=/html/body");
    if (typeof root.first === "function") root = root.first();
    if (options.scope === "main") {
      const main = page.locator("main, [role='main']");
      if (typeof main.count === "function" && await main.count() === 1 && await main.isVisible()) root = main;
    }
    return root;
  }

  async refreshRefs(page, state, document, signal) {
    checkpoint(signal);
    const scopeOptions = state.scopeOptions || {};
    let root;
    try {
      root = await this.resolveReadRoot(page, scopeOptions);
      if (scopeOptions.query) {
        const queried = root.getByText(scopeOptions.query, { exact: false });
        if (typeof queried.count === "function" && await queried.count() === 1) root = queried;
        else root = await this.resolveReadRoot(page, {});
      }
      await root.ariaSnapshot({ mode: "ai", depth: scopeOptions.depth || 8, timeout: 8000, signal });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (scopeOptions.selector || scopeOptions.query || scopeOptions.scope === "main") {
        const fallback = await this.resolveReadRoot(page, {});
        await fallback.ariaSnapshot({ mode: "ai", depth: scopeOptions.depth || 8, timeout: 8000, signal });
      } else {
        throw error;
      }
    }
    checkpoint(signal);
    const after = await this.document(page);
    if (after.epoch !== document.epoch || after.url !== document.url) {
      throw new Error("Page navigated while preparing action; read it again");
    }
  }

  async document(page) {
    return page.evaluate(() => ({ url: location.href, epoch: performance.timeOrigin }));
  }

  async snapshot(ref, page, options = {}, signal, { allowQueryResult = false } = {}) {
    checkpoint(signal);
    const before = await this.document(page);
    if (!canControl(before.url)) throw new Error("This tab navigated to an unsupported URL");
    let root = await this.resolveReadRoot(page, options);
    if (options.query) {
      root = root.getByText(options.query, { exact: false });
      if (typeof root.count === "function") {
        const matchCount = await root.count();
        if (matchCount === 0) {
          if (!allowQueryResult) {
            throw new Error(`No element matched query "${clip(options.query, 80)}". Try different query text, a CSS selector, or omit query to read the page.`);
          }
          const after = await this.document(page);
          checkpoint(signal);
          if (before.epoch !== after.epoch || before.url !== after.url) throw new Error("Page navigated while reading; read it again");
          return { queryOutcome: true, status: "not_found", query: options.query, matchCount: 0, matches: [], ...after, title: await page.title() };
        }
        if (matchCount > 1) {
          if (!allowQueryResult) {
            throw new Error(`Query "${clip(options.query, 80)}" matched ${matchCount} elements. Narrow the query or pass a unique selector.`);
          }
          const matches = await describeQueryMatches(root, 8);
          const after = await this.document(page);
          checkpoint(signal);
          if (before.epoch !== after.epoch || before.url !== after.url) throw new Error("Page navigated while reading; read it again");
          return { queryOutcome: true, status: "ambiguous", query: options.query, matchCount, matches, ...after, title: await page.title() };
        }
      }
    }
    let text;
    try {
      text = await root.ariaSnapshot({ mode: "ai", depth: options.depth || 8, timeout: 8000, signal });
    } catch (error) {
      if (error.message?.includes("strict mode violation")) {
        if (options.query) {
          throw new Error(`Query "${clip(options.query, 80)}" matched multiple elements. Narrow the query or pass a unique selector.`, { cause: error });
        }
        throw new Error("Read scope matches multiple elements. Choose one unique root (for example their common parent), or read each scope separately. Comma selectors are supported when they resolve to one element.", { cause: error });
      }
      if (options.query && error.message?.includes("does not match any element")) {
        if (allowQueryResult) {
          return { queryOutcome: true, status: "not_found", query: options.query, matchCount: 0, matches: [], ...before, title: await page.title() };
        }
        throw new Error(`No element matched query "${clip(options.query, 80)}". Try different query text, a CSS selector, or omit query to read the page.`, { cause: error });
      }
      throw error;
    }
    const after = await this.document(page);
    checkpoint(signal);
    if (before.epoch !== after.epoch || before.url !== after.url) throw new Error("Page navigated while reading; read it again");
    const state = {
      id: randomUUID().slice(0, 8), text, ...after, title: await page.title(), ref,
      scopeOptions: { scope: options.scope, selector: options.selector, query: options.query, depth: options.depth },
    };
    this.rememberSnapshot(ref, state);
    return state;
  }

  async read(ref, options = {}, signal) {
    const action = options.cursor ? "读取下一页快照"
      : options.query ? `查找「${clip(options.query, 24)}」`
        : options.selector ? "读取指定区域结构" : "读取页面结构";
    return this.serial(ref, () => this.withPage(ref, async page => {
      checkpoint(signal);
      const limit = Math.max(400, Math.min(8000, options.limit || this.snapshotChars));
      if (options.cursor) {
        const [id, offset] = options.cursor.split(":");
        const state = this.getSnapshot(ref, id);
        const document = await this.document(page);
        if (!state || state.id !== id || document.epoch !== state.epoch || document.url !== state.url) {
          throw new Error("Snapshot cursor is stale; read the page again without cursor");
        }
        checkpoint(signal);
        const chunk = boundedChunk(state, Number(offset), limit, { tab: ref,
          ...(this.receipts.has(ref) ? { lastAction: this.receipts.get(ref) } : {}) });
        state.refsAvailable = true;
        return chunk;
      }
      const state = await this.snapshot(ref, page, options, signal, { allowQueryResult: true });
      checkpoint(signal);
      const extra = { tab: ref, ...(this.receipts.has(ref) ? { lastAction: this.receipts.get(ref) } : {}) };
      if (state.queryOutcome) return boundedQueryResult(state, limit, extra);
      return boundedChunk(state, 0, limit, extra);
    }, signal, false, options.pageAccess, { sessionId: options.sessionId, tool: "browser_read", action, detail: options.selector || options.query || "" }));
  }

  locator(page, step) {
    if (step.ref) {
      if (!/^(?:f\d+)?e\d+$/.test(step.ref)) throw new Error("Use an element ref from the latest browser_read snapshot");
      return page.locator(`aria-ref=${step.ref}`);
    }
    if (step.selector) return step.frame ? page.frameLocator(step.frame).locator(step.selector) : page.locator(step.selector);
    throw new Error("Action requires ref or selector");
  }

  async act(ref, options, signal) {
    const firstStep = describeBrowserStep(options.steps?.[0]);
    return this.serial(ref, () => this.withPage(ref, async (page, actionSignal, { hud, run } = {}) => {
      signal = actionSignal;
      checkpoint(signal);
      const state = this.getSnapshot(ref, options.snapshot);
      const latest = this.latestSnapshot(ref);
      const actionId = randomUUID().slice(0, 8);
      const uploads = new Map();
      let document = await this.document(page);
      const pageAccess = options.pageAccess;
      try {
        pageAccess?.assertUrl(document.url);
        if (!state || options.snapshot !== state.id || document.epoch !== state.epoch || document.url !== state.url) {
          throw new Error("Snapshot is stale. Recent DOM snapshots for the same unchanged document remain valid, while navigation, page reload, actions, idle detach, or eviction invalidate older snapshots. Call browser_read before acting; no actions were performed.");
        }
        if (state.refsAvailable === false && options.steps.some(step => step.ref || step.toRef)) throw new Error("Handle receipt withheld element refs. Read its cursor before using refs, or continue with selectors; old refs must not be reused.");
        for (const step of options.steps) {
          if (step.op === "navigate") {
            if (!step.value?.trim()) throw new Error('navigate requires a URL in step.value, for example {"op":"navigate","value":"https://example.com"}; url and target are not supported. No actions were performed.');
            if (!canControl(step.value)) throw new Error("navigate step.value must be an HTTP/HTTPS or local file URL. No actions were performed.");
            pageAccess?.assertUrl(step.value);
          } else if (["fill", "press", "select"].includes(step.op) && typeof step.value !== "string") {
            throw new Error(`${step.op} requires a string in step.value. No actions were performed.`);
          }
        }
        for (const [index, step] of options.steps.entries()) if (step.op === "upload" || step.op === "drop" && step.files) {
          if (!Array.isArray(step.files) || !step.files.length || step.files.length > 20) throw new Error("Upload requires 1-20 explicitly authorized absolute file paths");
          const files = [];
          for (const file of step.files) {
            if (typeof file !== "string" || !path.isAbsolute(file)
              || (process.platform === "win32" && !/^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+)/i.test(file))) {
              throw new Error("Upload paths must be absolute local files");
            }
            const resolved = await realpath(file);
            if (!(await stat(resolved)).isFile()) throw new Error("Upload requires a regular file, not a directory");
            await access(resolved, constants.R_OK); files.push(resolved);
          }
          uploads.set(index, files);
        }
        const usedRefs = options.steps.flatMap(step => [step.ref, step.toRef].filter(Boolean));
        if (usedRefs.length && latest && state !== latest && usedRefs.some(item => !latest.text?.includes(`[ref=${item}]`))) {
          await this.refreshRefs(page, state, document, signal);
        }
      } catch (error) {
        // A rejected retry must never destroy the evidence of a batch that may have
        // dispatched something. A preflight failure dispatches nothing, so it may
        // only replace a receipt that also records no dispatch; otherwise the model
        // would be told "nothing was dispatched" and could replay an action that
        // already landed, or lose the completed steps of a cancelled batch.
        const existing = this.receipts.get(ref);
        const dispatched = !!existing && (existing.mayHaveLateEffects === true
          || existing.cancelled === true
          || (Array.isArray(existing.completed) && existing.completed.length > 0)
          || (existing.failure !== undefined && existing.failure.dispatch !== "none"));
        if (!dispatched) this.receipts.set(ref,
          { actionId, snapshot: options.snapshot, completed: [], dispatch: "none", rejected: true });
        throw error;
      }
      const completed = [];
      const results = [];
      const extractCount = options.steps.filter(step => step.op === "extract").length;
      const extractLimit = Math.max(64, Math.floor(600 / Math.max(1, extractCount)));
      let failure;
      let navigated = false;
      let cancelled = false;
      let uncertainStep, duplicateOf, nextTab, popup, reused;
      const scopeKey = JSON.stringify([options.sessionId, ref, document.epoch, document.url]);
      const history = this.recentInputs.get(scopeKey) || { actions: new Map() };
      this.recentInputs.delete(scopeKey);
      this.recentInputs.set(scopeKey, history);
      if (this.recentInputs.size > 200) this.recentInputs.delete(this.recentInputs.keys().next().value);
      // Invalidate before dispatch: cancellation must not leave an old snapshot reusable.
      this.states.delete(ref);
      const priorReceipt = this.receipts.get(ref);
      this.receipts.delete(ref);
      for (let index = 0; index < options.steps.length; index++) {
        const step = options.steps[index];
        let invoked = false, sent = false, phase, watcher, inputKey;
        const guarded = step.op === "click" || (step.op === "press" && step.value === "Enter");
        const invoke = operation => { invoked = true; return operation(); };
        const commandSent = (tab, command) => {
          if (invoked && tab === ref && /^(?:Input\.(?:dispatchMouseEvent|dispatchKeyEvent|insertText|dispatchTouchEvent|dispatchDragEvent)|DOM\.setFileInputFiles|Page\.(?:navigate|navigateToHistoryEntry))$/.test(command)) sent = true;
        };
        this.bridge.on?.("commandSent", commandSent);
        try {
          checkpoint(signal);
          pageAccess?.assertUrl(page.url());
          let target;
          let destination;
          let targetInfo = {};
          let toInfo = {};
          if (!["navigate", "back", "forward", "scroll"].includes(step.op)) {
            target = this.locator(page, step);
            if (step.op === "drag") {
              destination = this.locator(page, { ref: step.toRef, selector: step.toSelector, frame: step.frame });
            }
            if ((hud || run || guarded) && step.op !== "wait" && step.op !== "extract") {
              [targetInfo, toInfo] = await Promise.all([this.inspectLocator(target, step.op), this.inspectLocator(destination)]);
            }
          }
          const destinationUrl = step.op === "navigate" ? new URL(step.value).href
            : step.op === "click" && !step.repeat ? targetInfo.href : undefined;
          if (destinationUrl && !step.repeat) {
            pageAccess?.assertUrl(destinationUrl);
            const match = destinationUrl === document.url ? ref : options.findTab?.(destinationUrl);
            if (match) {
              if (match !== ref) await this.bridge.focus(match);
              reused = true;
              nextTab = match;
              break;
            }
          }
          if (guarded) {
            inputKey = JSON.stringify([targetInfo.submits ? "submit" : step.op, step.frame,
              targetInfo.href || targetInfo.identity || step.selector || step.ref,
              targetInfo.submits ? undefined : targetInfo.targetName, history.input]);
            const previous = history.actions.get(inputKey);
            if (!step.repeat && previous && (previous.id === actionId || Date.now() - previous.time < 30000)) {
              duplicateOf = previous.id;
              break;
            }
          }
          const stepDesc = describeBrowserStep(step, { targetName: targetInfo.targetName, toName: toInfo.targetName, sensitive: targetInfo.sensitive });
          const stepNumber = index + 1;
          const totalSteps = options.steps.length;
          const stepProgress = totalSteps > 1 ? (stepNumber - 0.35) / totalSteps : undefined;
          run?.step({ index: stepNumber, total: totalSteps, label: stepDesc.action, detail: stepDesc.detail, progress: stepProgress, op: stepDesc.op });
          this.bridge.notifyActivity?.(ref, {
            active: true,
            action: stepDesc.action,
            detail: stepDesc.detail,
            stepIndex: stepNumber,
            stepTotal: totalSteps,
            ...(stepProgress !== undefined ? { progress: stepProgress } : {}),
            stoppable: true,
          });
          if (hud) {
            await hud.update({
              status: "running",
              pattern: resolveMatrixPattern({ status: "running", op: stepDesc.op, tool: "browser_act" }),
              action: stepDesc.action,
              detail: stepDesc.detail,
              badge: stepDesc.badge,
              stepIndex: stepNumber,
              stepTotal: totalSteps,
              ...(stepProgress !== undefined ? { progress: stepProgress } : {}),
              rect: targetInfo.rect,
              toRect: toInfo.rect,
              clearCursor: !targetInfo.rect && !toInfo.rect,
              cursorLabel: stepDesc.badge || "DSH",
              toast: step.op === "scroll" ? stepDesc.action : step.op === "press" ? stepDesc.badge : "",
            });
          }
          checkpoint(signal);
          if (guarded) watcher = this.bridge.watchPopups?.(ref);
          if (destinationUrl) {
            await invoke(() => page.goto(step.op === "navigate" ? step.value : destinationUrl, { waitUntil: "domcontentloaded", signal }));
          } else if (step.op === "back") await invoke(() => page.goBack({ waitUntil: "domcontentloaded", signal }));
          else if (step.op === "forward") await invoke(() => page.goForward({ waitUntil: "domcontentloaded", signal }));
          else if (step.op === "scroll") {
            await invoke(() => page.mouse.wheel(0, step.amount || 600));
          } else {
            if (step.op === "click") await invoke(() => target.click({ signal }));
            else if (step.op === "drag") {
              await invoke(() => target.dragTo(destination, { timeout: 8000, signal }));
            }
            else if (step.op === "drop") {
              await invoke(() => target.drop({ ...(uploads.has(index) ? { files: uploads.get(index) } : {}), ...(step.data ? { data: step.data } : {}) }, { timeout: 8000, signal }));
              if (uploads.has(index)) results.push({ index, files: uploads.get(index).map(file => clip(path.basename(file), 40)) });
            }
            else if (step.op === "upload") {
              const files = uploads.get(index);
              const input = await target.evaluate(element => element.localName === "input" && element.type === "file", undefined, { timeout: 8000, signal });
              phase = input ? "selecting_files" : "opening_chooser";
              if (input) await invoke(() => target.setInputFiles(files, { timeout: 8000, signal }));
              else {
                // Cancel the waiter when its triggering click fails as well.
                const chooserController = new AbortController();
                const chooserSignal = signal ? AbortSignal.any([signal, chooserController.signal]) : chooserController.signal;
                const pending = page.waitForEvent("filechooser", { timeout: 8000, signal: chooserSignal });
                pending.catch(() => {});
                try {
                  await invoke(() => target.click({ timeout: 8000, signal }));
                  phase = "button_clicked";
                  const chooser = await pending;
                  phase = "chooser_received";
                  checkpoint(signal);
                  await chooser.setFiles(files, { timeout: 8000, signal });
                } finally { chooserController.abort(); }
              }
              phase = "files_selected";
              results.push({ index, files: files.map(file => clip(path.basename(file), 40)) });
            }
            else if (step.op === "fill") await invoke(() => target.fill(step.value, { signal }));
            else if (step.op === "press") await invoke(() => target.press(step.value, { signal }));
            else if (step.op === "select") await invoke(() => target.selectOption(step.value, { signal }));
            else if (step.op === "check") await invoke(() => target.setChecked(step.checked ?? true, { signal }));
            else if (step.op === "hover") await invoke(() => target.hover({ signal }));
            else if (step.op === "wait") await target.waitFor({ state: step.state || "visible", timeout: step.timeout || 8000, signal });
            else if (step.op === "extract") {
              const fields = step.fields || ["text"];
              if (!fields.length || fields.some(field => !["text", "value", "href"].includes(field))) {
                throw new Error("Extract fields must be text, value or href");
              }
              const data = await target.evaluateAll((nodes, { fields, maxRows }) => {
                let truncated = false;
                const rows = nodes.slice(0, maxRows).map(node => {
                  const row = {};
                  for (const field of fields) {
                    const value = field === "text" ? (node.innerText ?? node.textContent ?? "").replace(/\s+/g, " ").trim()
                      : field === "href" ? (node.href ?? "")
                        : node.type === "password" ? "" : (node.value ?? "");
                    const text = String(value);
                    if (text.length > 200) truncated = true;
                    row[field] = text.slice(0, 200);
                  }
                  return row;
                });
                return { rows, totalRows: nodes.length, truncated };
              }, { fields, maxRows: Math.max(1, Math.min(20, step.maxRows || 10)) });
              results.push(boundedExtraction(index, data, extractLimit));
            }
            else throw new Error(`Unknown action: ${step.op}`);
          }
          if (step.op === "fill" || step.op === "select") {
            history.input = targetInfo.sensitive ? actionId : createHash("sha256").update(step.value).digest("hex");
          }
          completed.push({ index, op: step.op });
          run?.finishStep("completed");
          checkpoint(signal);
          const after = await this.document(page);
          pageAccess?.assertUrl(after.url);
          popup = await watcher?.collect();
          if (popup) {
            nextTab = popup.refs.find(item => options.allowedTab?.(item));
            break;
          }
          if (after.epoch !== document.epoch || after.url !== document.url) {
            const previous = new URL(document.url), current = new URL(after.url);
            const soft = after.epoch === document.epoch && current.origin === previous.origin && current.pathname === previous.pathname;
            // A query/hash update does not prove DOM refs are still valid.
            // Only selector-based observations or target-free navigation/scroll
            // can follow; a selector alone cannot prove a changed form is safe.
            if (soft && options.steps.slice(index + 1).every(next => !next.ref && ["wait", "extract", "scroll", "navigate", "back", "forward"].includes(next.op))) { document = after; }
            else { navigated = true; break; }
          }
        } catch (error) {
          cancelled = signal?.aborted === true;
          if (invoked && completed.at(-1)?.index !== index) uncertainStep = index;
          failure = { index, op: step.op, error: clip(error.message || error, 200),
            dispatch: sent ? "sent" : invoked ? "unknown" : "none", ...(phase ? { phase } : {}) };
          run?.finishStep(cancelled ? "cancelled" : "failed", failure.error);
          break;
        } finally {
          watcher?.stop();
          if (inputKey && invoked) {
            history.actions.delete(inputKey);
            history.actions.set(inputKey, { id: actionId, time: Date.now() });
            if (history.actions.size > 32) history.actions.delete(history.actions.keys().next().value);
          }
          this.bridge.off?.("commandSent", commandSent);
        }
      }
      const budget = Math.max(400, Math.min(8000, this.snapshotChars));
      const effect = duplicateOf ? "duplicate" : reused ? "reused" : popup ? "new_tab"
        : uncertainStep !== undefined ? "uncertain" : failure && !completed.length ? "not_dispatched"
        : navigated ? "navigated" : "unverified";
      const outcome = { effect, ...(duplicateOf ? { duplicateOf } : {}), ...(nextTab ? { nextTab } : {}),
        ...(popup ? { opened: popup.opened, closed: popup.closed } : {}) };
      const result = boundAction({ ...outcome, tab: ref, actionId, fromSnapshot: state.id, completed, remaining: options.steps.length - completed.length,
        ...(results.length ? { results } : {}),
        ...(failure ? { failure, retry: "Read current state first. Do not replay completed or uncertain actions." } : {}),
        ...(navigated ? { navigated: true, stopped: "Navigation occurred; read the new page before remaining actions." } : {}),
        ...(cancelled ? { cancelled: true } : {}),
        ...(uncertainStep !== undefined ? { uncertainStep, mayHaveLateEffects: true } : {}) }, budget);
      const receipt = { ...outcome, actionId, snapshot: state.id, completed: completed.map(step => step.index),
        ...(failure ? { failure: { index: failure.index, dispatch: failure.dispatch, ...(failure.phase ? { phase: failure.phase } : {}) } } : {}),
        ...(cancelled ? { cancelled: true } : {}),
        ...(navigated ? { navigated: true } : {}),
        ...(uncertainStep !== undefined ? { uncertainStep, mayHaveLateEffects: true } : {}) };
      this.receipts.set(ref, duplicateOf && !completed.length && priorReceipt ? priorReceipt : receipt);
      if (cancelled || duplicateOf || reused || popup) return result;
      if (options.expect && !failure && completed.length === options.steps.length) {
        const expected = options.expect;
        const wait = { timeout: expected.timeout || 8000, signal };
        run?.update({ action: `验证结果 (${expected.kind})`, progress: 0.92 });
        await hud?.update({ status: "running", action: `验证页面结果 (${expected.kind})`, detail: expected.selector || expected.value || "", progress: 0.92, clearCursor: true });
        try {
          checkpoint(signal);
          pageAccess?.assertUrl(page.url());
          if (expected.kind === "url") await page.waitForURL(url => url.href === expected.value, { ...wait, waitUntil: "commit" });
          else {
            const target = this.locator(page, expected);
            if (expected.kind === "visible") await target.waitFor({ state: "visible", ...wait });
            else await target.waitForFunction((element, expected) => expected.kind === "text"
              ? (element.innerText ?? element.textContent ?? "").includes(expected.value)
              : element.type !== "password" && element.value === expected.value,
            { kind: expected.kind, value: expected.value }, wait);
          }
          checkpoint(signal);
          pageAccess?.assertUrl(page.url());
          result.effect = receipt.effect = "verified";
          result.expectation = { kind: expected.kind, status: "matched" };
        } catch (error) {
          result.expectation = { kind: expected.kind, status: signal?.aborted ? "cancelled" : error.name === "TimeoutError" ? "unmet" : "error", error: clip(error.message || error, 200) };
          if (signal?.aborted) { result.cancelled = true; receipt.cancelled = true; }
        }
        receipt.expectation = { kind: result.expectation.kind, status: result.expectation.status };
      }
      if (result.cancelled) return boundAction(result, budget);
      if (options.observe === "summary") return boundAction(result, budget);
      try {
        pageAccess?.assertUrl(page.url());
        run?.update({ action: "读取操作后页面状态", progress: 0.96 });
        await hud?.update({ status: "running", action: "读取操作后页面状态", progress: 0.96, clearCursor: true });
        const next = await this.snapshot(ref, page, options.observation || {}, signal);
        pageAccess?.assertUrl(next.url);
        if (options.observe === "handle") {
          next.refsAvailable = false;
          return boundAction({ ...result, snapshot: next.id, cursor: `${next.id}:0`, url: clip(next.url, 512), title: clip(next.title, 128), refs: "read_required" }, budget);
        }
        return boundedChunk(next, 0, budget, result);
      } catch (error) {
        if (signal?.aborted) {
          this.states.delete(ref);
          receipt.cancelled = true;
          return { ...result, cancelled: true };
        }
        receipt.readError = true;
        return boundAction({ ...result, ...(!pageAccess ? { url: clip(page.url(), 256) } : {}), readError: clip(error.message, 200) }, budget);
      }
    }, signal, true, options.pageAccess, { sessionId: options.sessionId, tool: options.tool || "browser_act", action: firstStep.action, detail: firstStep.detail, stepTotal: options.steps?.length }));
  }

  upload(ref, options, signal) {
    return this.act(ref, { snapshot: options.snapshot, observe: options.observe, observation: options.observation, expect: options.expect, pageAccess: options.pageAccess, sessionId: options.sessionId, tool: "browser_upload",
      steps: [{ op: "upload", ref: options.ref, selector: options.selector, frame: options.frame, files: options.files }] }, signal);
  }

  async network(ref, options = {}, signal) {
    return this.serial(ref, () => this.withPage(ref, async page => {
      checkpoint(signal);
      let capture = this.networks.get(ref);
      if (options.action === "start" && !capture?.active) {
        capture?.close();
        capture = new NetworkCapture(page, options.pageAccess?.signal);
        this.networks.set(ref, capture);
      }
      if (!capture) return { tab: ref, capturing: false, capturingSince: null, requests: [], note: "Not recording. Use action:start before the activity; past requests cannot be recovered." };
      if (options.action === "stop") capture.close();
      if (options.action === "clear") capture.clear();
      return { tab: ref, ...capture.result(options) };
    }, signal, false, options.pageAccess, { sessionId: options.sessionId, tool: "browser_network_requests", action: `查看网络请求 (${options.action || "list"})` }));
  }

  async capture(ref, options = {}, signal) {
    return this.serial(ref, () => this.withPage(ref, async (page, _actionSignal, { hud } = {}) => {
      checkpoint(signal);
      await mkdir(this.artifactDir, { recursive: true });
      const output = path.join(this.artifactDir, `dsh-capture-${randomUUID()}.png`);
      // Hide visual HUD during capture so the saved screenshot stays unobstructed.
      await hud?.setHidden(true);
      let bytes;
      try {
        bytes = await page.screenshot({ path: options.pageAccess ? undefined : output, fullPage: options.fullPage === true, animations: "disabled", signal });
      } finally {
        await hud?.setHidden(false);
      }
      options.pageAccess?.assertUrl(page.url());
      if (options.pageAccess) await writeFile(output, bytes);
      await this.captureStore?.record(output);
      checkpoint(signal);
      return { tab: ref, url: clip(page.url(), 512), path: output, mediaType: "image/png" };
    }, signal, false, options.pageAccess, { sessionId: options.sessionId, tool: "browser_capture", action: options.fullPage ? "截取整页画面" : "截取当前页面画面" }));
  }
}
