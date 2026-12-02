// Evaluated in the selected document; all communication stays on its paired host binding.
export function installAnnotator({ binding, title = "DSH DoYourWeb", active = false, resume = false }) {
  if (window !== window.top) return;
  if (!document.documentElement) { document.addEventListener("DOMContentLoaded", () => installAnnotator({ binding, title, active, resume }), { once: true }); return; }
  const key = "__dshAnnotationToolbar";
  if (window[key]?.host?.isConnected) {
    if (window[key].binding === binding) return active ? (resume ? window[key].reopen() : window[key].select()).then(() => ({ installed: true })) : { installed: true };
    window[key].close();
  }
  const host = document.createElement("div");
  host.dataset.dshAnnotation = "toolbar";
  host.style.cssText = 'all:initial;font:14px/1.5 "Segoe UI","Microsoft YaHei UI","Microsoft YaHei","Noto Sans CJK SC",sans-serif;color:var(--ink,#1b1d22);color-scheme:light dark;position:fixed;right:10px;top:10px;max-width:calc(100vw - 20px);z-index:2147483647;display:flex;flex-direction:column;max-height:calc(100dvh - 20px);background:var(--ground,#fff);border-radius:18px;box-shadow:0 8px 28px #0002;overflow:hidden';
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    :host{--ink:#1b1d22;--muted:#59606e;--ground:#fff;--surface:#f2f5fa;--line:#e2e7f0;--switch-off:#cbd2df;--accent:#325fc2;--accent-hover:#2850aa;--accent-soft:#eaf0fc;--focus:#325fc2;--control-radius:10px;--card-radius:16px;accent-color:var(--accent)}
    *{box-sizing:border-box}
    button,input,textarea{font:inherit}
    button{display:inline-flex;align-items:center;justify-content:center;gap:4px;cursor:pointer;min-height:34px;border:1px solid var(--line);border-radius:var(--control-radius);padding:4px 10px;background:var(--ground);color:var(--ink);white-space:nowrap;transition:background-color 140ms ease,border-color 140ms ease}
    button svg{flex:none}button:hover:not(:disabled){background:var(--surface)}:is(button,textarea,input):focus-visible{outline:2px solid var(--focus);outline-offset:1px}
    button:disabled{cursor:wait;opacity:.5}
    button[aria-pressed=true],.primary,nav[data-mode=pick] .select{background:var(--accent);color:#fff;border-color:var(--accent);border-radius:999px;padding-inline:13px}
    .primary:hover:not(:disabled),nav[data-mode=pick] .select:hover:not(:disabled){background:var(--accent-hover);border-color:var(--accent-hover)}
    nav{display:flex;gap:4px;align-items:center;width:min(364px,calc(100vw - 20px));padding:9px 10px;flex:none}
    nav strong{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:4px;font-size:14px;font-weight:600}
    nav .minor{width:32px;min-height:32px;border-radius:999px;border-color:transparent;padding:0}nav [aria-expanded=false] svg{transform:rotate(180deg)}
    section{width:min(364px,calc(100vw - 20px));min-height:0;overflow:auto;overscroll-behavior:contain;padding:10px 14px 14px;border-top:1px solid var(--line);scrollbar-color:var(--muted) transparent}
    h2{font-size:15px;font-weight:600;margin:0 0 6px}
    code{display:block;background:var(--surface);color:var(--muted);border-radius:var(--control-radius);padding:6px 10px;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,monospace;max-height:48px;overflow:auto}
    textarea{display:block;width:100%;min-height:74px;max-height:30vh;resize:vertical;margin:8px 0;padding:9px 10px;border:1px solid var(--line);border-radius:12px;background:var(--ground);color:var(--ink);line-height:1.5;caret-color:var(--ink)}
    textarea::placeholder{color:var(--muted)}::selection{background:var(--accent-soft);color:var(--ink)}
    footer{display:flex;gap:6px;align-items:center;justify-content:flex-end;flex-wrap:wrap}
    label{display:flex;gap:7px;align-items:center;font-size:12.5px;color:var(--muted);margin-right:auto;cursor:pointer}
    input[type=checkbox]{appearance:none;-webkit-appearance:none;position:relative;flex:none;width:34px;height:20px;margin:0;padding:0;border:0;border-radius:999px;background:var(--switch-off);cursor:pointer;transition:background-color 180ms ease}
    input[type=checkbox]::before{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgb(0 0 0/.22);transition:transform 180ms cubic-bezier(.2,.8,.2,1)}
    input[type=checkbox]:checked{background:var(--accent)}input[type=checkbox]:checked::before{transform:translateX(14px)}
    output{display:block;flex:none;width:min(364px,calc(100vw - 20px));max-height:18vh;overflow:auto;overflow-wrap:anywhere;font-size:12px}
    output:not(:empty){padding:7px 14px;border-top:1px solid var(--line);color:var(--muted)}
    small{display:block;font-size:12px;color:var(--muted);margin-top:6px}
    .restore{min-height:36px;padding:4px 14px;border:0;border-radius:999px}
    .draft-list:not(:empty){margin-top:4px}.draft-row{display:flex;align-items:center;gap:4px;border-top:1px solid var(--line)}
    .draft-row button{border-color:transparent}.draft-row .draft-edit{display:block;text-align:left;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .draft-row .draft-edit[aria-pressed=true]{color:var(--ink);background:var(--surface);border-color:var(--line)}
    .draft-entry{min-width:0;flex:1;padding:2px 0 6px}.draft-entry small{margin:0;padding:0 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    [hidden]{display:none!important}
    @media(prefers-reduced-motion:reduce){button,input[type=checkbox],input[type=checkbox]::before{transition:none}}
    @media(prefers-color-scheme:dark){:host{--ink:#eef0f5;--muted:#a4acb9;--ground:#1c1f26;--surface:#252933;--line:#323745;--switch-off:#3f4757;--accent:#6f98ee;--accent-hover:#84a8f2;--accent-soft:#1e2a42;--focus:#7ca4f8}button[aria-pressed=true],.primary,nav[data-mode=pick] .select{color:#0d1321}}
  `;
  try {
    const sheet = new CSSStyleSheet(); sheet.replaceSync(style.textContent); root.adoptedStyleSheets = [sheet];
  } catch { root.append(style); }
  const nav = document.createElement("nav");
  const brand = document.createElement("strong"); brand.textContent = title;
  const select = document.createElement("button"); select.textContent = "批注"; select.title = "选择页面元素并批注"; select.className = "select";
  const collapse = document.createElement("button"); collapse.className = "minor"; collapse.setAttribute("aria-controls", "dsh-annotation-editor");
  const dock = document.createElement("button"); dock.className = "minor"; dock.title = "收纳到页面边缘，保留未完成批注"; dock.setAttribute("aria-label", "收纳批注窗口");
  const close = document.createElement("button"); close.className = "minor"; close.title = "关闭批注工具并清除未完成批注";
  const icon = (button, path) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [name, value] of Object.entries({ width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(name, value);
    const shape = document.createElementNS(svg.namespaceURI, "path"); shape.setAttribute("d", path); svg.append(shape); button.prepend(svg);
  };
  icon(select, "m4 16-1 5 5-1L20 8l-4-4zM13 7l4 4");
  icon(collapse, "m6 15 6-6 6 6");
  icon(dock, "M3 4v16M8 12h13m-5-5 5 5-5 5");
  close.setAttribute("aria-label", close.title); icon(close, "m6 6 12 12M6 18 18 6");
  nav.append(brand, select, collapse, dock, close);
  const panel = document.createElement("section"); panel.id = "dsh-annotation-editor"; panel.hidden = true;
  const heading = document.createElement("h2"); heading.textContent = "页面批注";
  const target = document.createElement("code");
  const comment = document.createElement("textarea"); comment.placeholder = "填写这个元素需要修改的地方"; comment.maxLength = 4000; comment.setAttribute("aria-label", "批注内容");
  comment.value = window.__dshAnnotationDraft?.comment || "";
  const footer = document.createElement("footer");
  const label = document.createElement("label"); const screenshot = document.createElement("input"); screenshot.type = "checkbox"; screenshot.setAttribute("role", "switch");
  screenshot.checked = !!window.__dshAnnotationDraft?.screenshot;
  label.append(screenshot, "附局部截图");
  const save = document.createElement("button"); save.textContent = "加入聊天草稿"; save.className = "primary"; save.title = "将当前批注加入聊天草稿";
  const stash = document.createElement("button"); stash.textContent = "暂存"; stash.title = "暂存当前批注，稍后继续编辑";
  const hint = document.createElement("small"); hint.textContent = "Enter 加入聊天草稿 · Shift+Enter 换行";
  const editor = document.createElement("div");
  const drafts = window.__dshAnnotationDraft?.notes || [];
  const draftList = document.createElement("div"); draftList.className = "draft-list";
  const draftHeading = document.createElement("small");
  footer.append(label, stash, save); editor.append(target, comment, footer, hint); panel.append(heading, editor, draftHeading, draftList);
  const status = document.createElement("output"); status.setAttribute("aria-live", "polite");
  const restore = document.createElement("button"); restore.className = "restore"; restore.textContent = "批注"; restore.title = "恢复批注浮窗与未完成草稿"; restore.setAttribute("aria-label", "恢复批注浮窗"); restore.hidden = true;
  root.append(nav, panel, status, restore);
  document.documentElement.append(host);
  nav.style.touchAction = "none"; nav.style.cursor = "grab"; brand.title = "拖动浮窗";
  let dragging, docked = false, collapsed = false, expandedPosition;
  function position(x, y) {
    const box = host.getBoundingClientRect();
    host.style.right = "auto";
    host.style.left = `${Math.max(0, Math.min(x, innerWidth - box.width))}px`;
    host.style.top = `${Math.max(0, Math.min(y, innerHeight - box.height))}px`;
  }
  function keepVisible() { const box = host.getBoundingClientRect(); position(docked ? (dockSide === "left" ? 0 : innerWidth - box.width) : box.x, box.y); }
  nav.onpointerdown = event => {
    if (!event.isTrusted || event.button !== 0 || event.target.closest("button")) return;
    const box = host.getBoundingClientRect(); dragging = { x: event.clientX - box.x, y: event.clientY - box.y };
    nav.setPointerCapture(event.pointerId); nav.style.cursor = "grabbing"; event.preventDefault();
  };
  nav.onpointermove = event => { if (dragging) position(event.clientX - dragging.x, event.clientY - dragging.y); };
  nav.onpointerup = nav.onpointercancel = nav.onlostpointercapture = () => { dragging = undefined; nav.style.cursor = "grab"; };
  window.addEventListener("resize", keepVisible);
  if (window.__dshAnnotationDraft?.position) position(...window.__dshAnnotationDraft.position);
  const highlight = document.createElement("div");
  highlight.dataset.dshAnnotationHighlight = "";
  highlight.style.cssText = "position:fixed;pointer-events:none;border:2px solid #666;background:#7771;z-index:2147483646;display:none";
  document.documentElement.append(highlight);
  let selecting = false, selected = window.__dshAnnotationDraft?.selected, selectionEpoch = 0, dockSide = "right", sessionId, sessionTitle = title;
  const escape = value => CSS.escape(value);
  const selectedTargets = window.__dshAnnotationDraft?.targets || new Map();
  function localSelectorFor(element) {
    const scope = element.getRootNode();
    if (element.id && scope.querySelectorAll(`#${escape(element.id)}`).length === 1) return `#${escape(element.id)}`;
    const parts = [];
    for (let current = element; current?.nodeType === 1; current = current.parentElement) {
      let part = current.localName;
      if (current.id && scope.querySelectorAll(`#${escape(current.id)}`).length === 1) { parts.unshift(`#${escape(current.id)}`); break; }
      const siblings = [...(current.parentElement || scope).children].filter(item => item.localName === current.localName);
      if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
      parts.unshift(part);
    }
    return parts.join(" > ");
  }
  function describe(element) {
    const box = element.getBoundingClientRect();
    const computed = getComputedStyle(element);
    // Bounds already carry width/height. Keep typography and layout useful for
    // design edits, while omitting empty/default spacing and stacking values.
    const styles = Object.fromEntries(["display", "position", "visibility", "zIndex", "margin", "padding", "color", "backgroundColor", "fontSize", "fontFamily", "gap", "alignItems", "justifyContent"]
      .map(name => [name, computed[name]]).filter(([name, value]) => value && !({ position: "static", visibility: "visible", zIndex: "auto", margin: "0px", padding: "0px", gap: "normal", alignItems: "normal", justifyContent: "normal" }[name] === value)));
    // randomUUID is unavailable on ordinary HTTP pages; getRandomValues also
    // works there, so annotation selection keeps working outside secure origins.
    const requestBytes = crypto.getRandomValues(new Uint8Array(16));
    requestBytes[6] = (requestBytes[6] & 15) | 64; requestBytes[8] = (requestBytes[8] & 63) | 128;
    const requestHex = [...requestBytes].map(value => value.toString(16).padStart(2, "0")).join("");
    const requestId = `${requestHex.slice(0, 8)}-${requestHex.slice(8, 12)}-${requestHex.slice(12, 16)}-${requestHex.slice(16, 20)}-${requestHex.slice(20)}`;
    selectedTargets.set(requestId, element);
    const localSelector = localSelectorFor(element);
    const roots = [localSelector];
    // Scope each shadow selector to its host. Keep the root-local selector for
    // validating the screenshot target in the browser.
    for (let root = element.getRootNode(); root instanceof ShadowRoot; root = root.host.getRootNode()) {
      roots.unshift(localSelectorFor(root.host));
    }
    return { requestId, url: location.href, title: document.title,
      selector: roots.join(" >> "), localSelector,
      tag: element.localName, role: element.getAttribute("role"), ariaLabel: element.getAttribute("aria-label"),
      text: (element.matches("input,textarea,[contenteditable]") ? "" : element.innerText || element.textContent || "").slice(0, 600),
      rect: { x: Math.max(0, box.left), y: Math.max(0, box.top), width: Math.max(0, Math.min(box.right, innerWidth) - Math.max(0, box.left)), height: Math.max(0, Math.min(box.bottom, innerHeight) - Math.max(0, box.top)), scrollX, scrollY },
      styles, shadow: element.getRootNode() instanceof ShadowRoot };
  }
  function stop() { selectionEpoch++; selecting = false; select.setAttribute("aria-pressed", "false"); highlight.style.display = "none"; }
  function render() {
    nav.hidden = docked; restore.hidden = !docked; status.hidden = docked;
    panel.hidden = docked || collapsed || (!selected && !drafts.length);
    nav.dataset.mode = panel.hidden || !selected ? "pick" : "edit";
    editor.hidden = !selected; target.textContent = target.title = selected?.selector || "";
    draftHeading.hidden = !drafts.length;
    draftHeading.textContent = `待加入聊天 · ${drafts.length} 条`;
    draftList.replaceChildren();
    for (const note of drafts) {
      const row = document.createElement("div"); row.className = "draft-row";
      const entry = document.createElement("div"); entry.className = "draft-entry";
      const edit = document.createElement("button"); edit.className = "draft-edit"; edit.textContent = note.comment;
      edit.title = `${note.sessionTitle || "当前会话"} · ${note.selector} · 点击编辑`; edit.disabled = save.disabled;
      const detail = document.createElement("small");
      detail.textContent = note.sessionId && sessionId && note.sessionId !== sessionId ? `${note.sessionTitle} · ${note.selector}` : note.selector;
      edit.setAttribute("aria-pressed", String(selected?.requestId === note.requestId));
      edit.onclick = () => {
        if (selected && comment.value.trim()) stage();
        stop(); selected = drafts.find(item => item.requestId === note.requestId); comment.value = selected.comment; screenshot.checked = selected.screenshot; collapsed = false; render(); keepVisible(); comment.focus();
        status.textContent = selected.sessionId && sessionId && selected.sessionId !== sessionId
          ? `此批注属于「${selected.sessionTitle}」，请切回原会话并重新开启批注后再加入。`
          : `正在编辑暂存批注 · ${selected.sessionTitle || "当前会话"}`;
      };
      const remove = document.createElement("button"); remove.title = "删除这条暂存批注"; remove.setAttribute("aria-label", "删除这条暂存批注"); remove.disabled = save.disabled;
      icon(remove, "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7");
      remove.onclick = () => { drafts.splice(drafts.findIndex(item => item.requestId === note.requestId), 1); if (selected?.requestId === note.requestId) { selected = undefined; comment.value = ""; } render(); keepVisible(); (draftList.querySelector("button") || select).focus(); };
      entry.append(edit, detail); row.append(entry, remove); draftList.append(row);
    }
    collapse.title = collapsed ? "展开批注编辑区" : "收起编辑区，保留批注工具栏";
    collapse.setAttribute("aria-label", collapse.title);
    collapse.setAttribute("aria-expanded", String(!collapsed));
  }
  function restoreWindow() {
    docked = false; render();
    if (expandedPosition) position(...expandedPosition); else keepVisible();
  }
  const samePage = note => note?.url.split("#", 1)[0] === location.href.split("#", 1)[0];
  async function reopen() {
    if (!samePage(selected)) return begin(true);
    const target = await window[binding]({ action: "target" });
    if (!host.isConnected || !samePage(selected)) return;
    sessionId = target.sessionId; sessionTitle = target.title;
    brand.textContent = selected.sessionTitle || target.title;
    brand.title = `发送到会话：${brand.textContent}`;
    status.textContent = selected.sessionId && selected.sessionId !== sessionId
      ? `此批注属于「${selected.sessionTitle}」，请切回原会话再加入。` : "";
    collapsed = false;
    restoreWindow();
    comment.focus();
  }
  async function begin(reportError = false) {
    if (save.disabled) return;
    if (selected && comment.value.trim()) { stage(); comment.value = ""; }
    stop(); if (docked) restoreWindow(); collapsed = false; selected = undefined; render();
    const epoch = selectionEpoch;
    try {
      const target = await window[binding]({ action: "target" });
      if (epoch !== selectionEpoch || !host.isConnected || docked) return;
      brand.textContent = target.title; brand.title = `发送到会话：${target.title}`;
      sessionId = target.sessionId; sessionTitle = target.title;
      selecting = true; select.setAttribute("aria-pressed", "true"); status.textContent = "";
      status.textContent = "点击页面元素开始批注，Esc 退出选择。";
    } catch (error) {
      status.textContent = error.message;
      if (reportError) throw error;
    }
  }
  function insideControls(event) {
    return event.composedPath().includes(host);
  }
  function move(event) {
    if (!selecting || insideControls(event)) return;
    const element = event.composedPath().find(item => item instanceof Element);
    if (!element || element === highlight) return;
    const box = element.getBoundingClientRect();
    Object.assign(highlight.style, { display: "block", left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  }
  function pick(event) {
    if (!selecting || insideControls(event)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!event.isTrusted) return;
    const element = event.composedPath().find(item => item instanceof Element);
    if (!element) return;
    selected = { ...describe(element), sessionId, sessionTitle };
    stop(); target.textContent = selected.selector; status.textContent = ""; collapsed = false; render(); keepVisible(); comment.focus();
  }
  function blockPointer(event) { if (selecting && !insideControls(event)) { event.preventDefault(); event.stopImmediatePropagation(); } }
  function keyboard(event) {
    if (event.key !== "Escape" || docked || (!selecting && !event.composedPath().includes(host))) return;
    if (selecting) { stop(); status.textContent = ""; keepVisible(); select.focus(); return; }
    collapsed = true; render(); keepVisible(); collapse.focus();
  }
  function trusted(event, element) { try { return event.isTrusted && Event.prototype.composedPath.call(event).includes(element); } catch { return false; } }
  select.onclick = event => {
    if (!trusted(event, select)) return;
    if (!selecting) return begin();
    stop(); status.textContent = ""; keepVisible();
  };
  collapse.onclick = () => { collapsed = !collapsed; stop(); render(); keepVisible(); };
  dock.onclick = () => {
    stop(); dragging = undefined;
    const box = host.getBoundingClientRect(); expandedPosition = [box.x, box.y];
    dockSide = box.x + box.width / 2 < innerWidth / 2 ? "left" : "right";
    docked = true; render(); keepVisible(); restore.focus();
  };
  restore.onclick = () => { restoreWindow(); (selected && !collapsed ? comment : select).focus(); };
  function stage() {
    const note = { ...selected, comment: comment.value.trim(), screenshot: screenshot.checked };
    const index = drafts.findIndex(item => item.requestId === note.requestId);
    if (index < 0) drafts.push(note); else drafts[index] = note;
  }
  stash.onclick = () => {
    if (!selected || !comment.value.trim()) { status.textContent = "请先选择元素并填写批注。"; return; }
    stage(); selected = undefined; comment.value = ""; status.textContent = "批注已暂存于本页，可编辑或删除；尚未加入聊天。"; render(); keepVisible(); select.focus();
  };
  close.onclick = () => {
    stop(); document.removeEventListener("pointermove", move, true); document.removeEventListener("click", pick, true);
    document.removeEventListener("keydown", keyboard, true); host.remove(); highlight.remove(); delete window[key];
    delete window.__dshAnnotationDraft;
    window.removeEventListener("resize", keepVisible);
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) document.removeEventListener(type, blockPointer, true);
  };
  async function saveAnnotation(event, control) {
    if (!trusted(event, control) || save.disabled) return;
    if (!selected || !comment.value.trim()) { status.textContent = "请先选择元素并填写批注。"; return; }
    save.disabled = true;
    select.disabled = stash.disabled = true;
    render();
    try {
      const value = { ...selected, comment: comment.value.trim(), screenshot: screenshot.checked };
      if (value.url !== location.href) throw new Error("页面地址已变化，请返回原地址或重新选择元素后再加入批注。");
      if (value.screenshot) {
        const element = selectedTargets.get(value.requestId);
        if (!element?.isConnected || element.getRootNode().querySelector(value.localSelector || value.selector) !== element) throw new Error("元素已变化，请重新选择后附截图。");
        const box = element.getBoundingClientRect();
        value.rect = { x: Math.max(0, box.left), y: Math.max(0, box.top), width: Math.max(0, Math.min(box.right, innerWidth) - Math.max(0, box.left)), height: Math.max(0, Math.min(box.bottom, innerHeight) - Math.max(0, box.top)), scrollX, scrollY };
      }
      host.style.visibility = "hidden";
      const result = await window[binding](value);
      status.textContent = `已加入 ${result.title} 草稿，回到聊天按 Enter 发送；可继续批注。`;
      const index = drafts.findIndex(item => item.requestId === selected.requestId);
      if (index >= 0) drafts.splice(index, 1);
      selectedTargets.delete(selected.requestId);
      comment.value = ""; selected = undefined; render(); keepVisible();
    } catch (error) { status.textContent = error.message; }
    finally { host.style.visibility = ""; save.disabled = select.disabled = stash.disabled = false; render(); }
  }
  save.onclick = event => saveAnnotation(event, save);
  comment.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault(); event.stopPropagation(); void saveAnnotation(event, comment);
    }
  });
  document.addEventListener("pointermove", move, true); document.addEventListener("click", pick, true); document.addEventListener("keydown", keyboard, true);
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) document.addEventListener(type, blockPointer, true);
  collapsed = !!window.__dshAnnotationDraft?.collapsed;
  if (window.__dshAnnotationDraft?.docked) {
    expandedPosition = window.__dshAnnotationDraft.position; docked = true; dockSide = window.__dshAnnotationDraft.dockSide || "right";
  }
  render(); keepVisible();
  window[key] = { host, select: begin, reopen, binding, close: close.onclick, draft: () => ({ comment: comment.value, screenshot: screenshot.checked, selected, notes: drafts, targets: selectedTargets, collapsed, docked, dockSide,
    position: docked ? expandedPosition : [host.getBoundingClientRect().x, host.getBoundingClientRect().y] }) };
  return active ? (resume ? reopen() : begin()).then(() => ({ installed: true })) : { installed: true };
}
