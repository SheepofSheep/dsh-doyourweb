import { createElement as h, useEffect, useState } from "react";
import { IconGlobeOutlineRegular } from "@deepseek-ai/dsh-client-ui-primitives";
import { formatMention } from "./protocol.js";
import { contextDisplay, contextRule, insertDraftReference } from "./context-display.js";
import { BrowserGuide } from "./browser-guide.js";
import { BRAND_BLUE_PATH, BRAND_WHITE_PATH } from "./brand.js";

const id = "doyourweb-browser";
const applicationsId = "doyourweb-applications";
export const browserStyles = `
@property --dyw-fade-start{syntax:"<length>";inherits:false;initial-value:0px}
@property --dyw-fade-end{syntax:"<length>";inherits:false;initial-value:0px}
@keyframes dyw-reveal-start{to{--dyw-fade-start:var(--dyw-fade-size)}}
@keyframes dyw-hide-end{from{--dyw-fade-end:var(--dyw-fade-size)}}
.dyw-panel,.dyw-context{--dyw-ink:var(--dsw-alias-label-primary,#1b1d22);--dyw-muted:var(--dsw-alias-label-secondary,#59606e);--dyw-ground:var(--dsw-alias-bg-base,#fff);--dyw-hover:var(--dsw-alias-interactive-bg-hover,#f2f5fa);--dyw-line:var(--dsw-alias-border-l3,#e2e7f0);--dyw-switch-off:#cbd2df;--dyw-accent:#325fc2;--dyw-accent-soft:#eaf0fc;--dyw-positive:#1f7a4c;--dyw-positive-soft:#e6f6ed;--dyw-focus:var(--dsw-focus-ring-color,#325fc2);--dyw-control-radius:10px;--dyw-card-radius:16px;font-family:var(--ds-font-family,"Segoe UI"),"Microsoft YaHei UI","Microsoft YaHei","Noto Sans CJK SC",sans-serif;color:var(--dyw-ink);font-variant-numeric:tabular-nums;font-size:14px;line-height:1.55;accent-color:var(--dyw-accent)}
.dyw-panel{box-sizing:border-box;height:100%;min-width:0;overflow:auto;scrollbar-color:var(--dyw-muted) transparent;padding:14px 16px;background:var(--dyw-ground);container-type:inline-size}
.dyw-panel *,.dyw-context *{box-sizing:border-box}.dyw-panel ::selection,.dyw-context ::selection{background:var(--dyw-accent-soft);color:var(--dyw-ink)}.dyw-panel h2{font-size:17px;letter-spacing:-.015em;margin:0;font-weight:650}.dyw-panel header,.dyw-heading,.dyw-actions,.dyw-header-actions,.dyw-tabs{display:flex;align-items:center;gap:8px}.dyw-panel header{justify-content:space-between;flex-wrap:wrap;margin-bottom:10px}.dyw-header-actions{gap:6px}.dyw-brand{display:block;flex:none;border-radius:6px}
.dyw-panel button,.dyw-panel input:not([role=switch]){font:inherit;color:inherit;border:1px solid var(--dyw-line);border-radius:var(--dyw-control-radius);background:transparent;padding:5px 10px;min-height:32px}.dyw-panel button{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background-color 150ms ease,border-color 150ms ease,color 150ms ease}.dyw-panel button:hover:not(:disabled){background:var(--dyw-hover)}.dyw-panel button:disabled{cursor:default;opacity:.48}.dyw-panel :is(button,input,select,summary):focus-visible,.dyw-context summary:focus-visible{outline:2px solid var(--dyw-focus);outline-offset:2px}.dyw-panel .dyw-icon-button{width:34px;min-height:34px;padding:0;border-radius:999px;border-color:transparent}.dyw-panel .dyw-settings{font-size:12px;font-weight:500;border-radius:999px;padding-inline:12px}
.dyw-switch{appearance:none;-webkit-appearance:none;position:relative;flex:none;width:42px;height:24px;margin:0;padding:0;border:0;border-radius:999px;background:var(--dyw-switch-off);cursor:pointer;transition:background-color 180ms ease}
.dyw-switch::before{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgb(0 0 0/.22);transition:transform 180ms cubic-bezier(.2,.8,.2,1)}
.dyw-switch:checked{background:var(--dyw-accent)}.dyw-switch:checked::before{transform:translateX(18px)}.dyw-switch:disabled{opacity:.48;cursor:default}
.dyw-switch-row{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;cursor:pointer}.dyw-switch-copy{min-width:0;flex:1;display:grid;gap:2px}.dyw-switch-copy strong{font-size:13.5px;font-weight:600;color:var(--dyw-ink)}.dyw-switch-copy small{font-size:12px;color:var(--dyw-muted);line-height:1.45}
.dyw-tabs{margin-bottom:12px;border-bottom:1px solid var(--dyw-line);gap:14px;overflow-x:auto;scroll-snap-type:inline proximity;scroll-padding-inline:24px;scrollbar-width:none;--dyw-fade-size:24px;mask:linear-gradient(black,black) no-clip subtract,linear-gradient(to right,black,transparent) 0 0/var(--dyw-fade-start) 100% no-repeat no-clip,linear-gradient(to right,transparent,black) 100% 0/var(--dyw-fade-end) 100% no-repeat no-clip;animation:dyw-reveal-start linear both,dyw-hide-end linear both;animation-timeline:scroll(self inline);animation-range:0 var(--dyw-fade-size),calc(100% - var(--dyw-fade-size)) 100%}
.dyw-panel .dyw-tabs button{border:0;border-radius:0;position:relative;flex:none;scroll-snap-align:start;padding:0 0 7px;color:var(--dyw-muted);font-weight:500;min-height:34px;background:none;white-space:nowrap}.dyw-panel .dyw-tabs button[aria-selected=true]{color:var(--dyw-ink)}.dyw-tabs button[aria-selected=true]::after{content:"";position:absolute;inset:auto 0 -1px;border-block-end:2px solid var(--dyw-accent);border-radius:2px}
.dyw-search{position:relative;display:flex;align-items:center;margin-bottom:10px}.dyw-search>svg{position:absolute;left:12px;color:var(--dyw-muted);pointer-events:none}.dyw-panel input[type=search]{width:100%;padding-left:36px;padding-right:12px;min-height:36px;border-radius:999px;background:var(--dyw-hover);border-color:transparent;caret-color:var(--dyw-ink);transition:border-color 150ms ease,background-color 150ms ease}.dyw-panel input[type=search]:focus{border-color:var(--dyw-accent);background:var(--dyw-ground)}.dyw-panel input::placeholder{color:var(--dyw-muted);opacity:1}
.dyw-access{padding:12px 14px;margin-bottom:12px;background:var(--dyw-hover);border:1px solid var(--dyw-line);border-radius:var(--dyw-card-radius);display:grid;gap:10px}.dyw-access[data-active=true]{border-color:color-mix(in srgb,var(--dyw-accent) 40%,var(--dyw-line));background:color-mix(in srgb,var(--dyw-accent-soft) 45%,var(--dyw-hover))}.dyw-panel .dyw-access-scope{display:grid;gap:4px;padding-top:8px;border-top:1px solid var(--dyw-line)}.dyw-access select{width:100%;min-width:0;min-height:34px;border:1px solid var(--dyw-line);border-radius:var(--dyw-control-radius);background:var(--dyw-ground);padding:4px 10px;color:inherit;font:inherit;font-size:12.5px;text-overflow:ellipsis}.dyw-access p{margin:0}
.dyw-muted{color:var(--dyw-muted);font-size:12px}.dyw-status{margin:0 0 8px;overflow-wrap:anywhere}.dyw-status:empty{display:block;margin:0}.dyw-count{margin:0 0 6px}.dyw-list{list-style:none;padding:0;margin:0;display:grid;gap:4px}.dyw-list li:nth-child(n+12){content-visibility:auto;contain-intrinsic-size:auto none auto 54px}.dyw-panel .dyw-object{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;text-align:left;border:1px solid transparent;border-radius:12px;padding:7px 9px;justify-content:flex-start}.dyw-panel .dyw-object:hover:not(:disabled){background:var(--dyw-hover);border-color:var(--dyw-line)}.dyw-object>span{min-width:0;flex:1;display:block}.dyw-object-head{display:flex;align-items:center;gap:6px;min-width:0}.dyw-object strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500;min-width:0;flex:0 1 auto}.dyw-object small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dyw-pill-auth{flex:none;font-size:11px;line-height:1.2;padding:2px 7px;border-radius:999px;background:var(--dyw-positive-soft);color:var(--dyw-positive);font-weight:500}.dyw-object img,.dyw-object svg{flex:none;border-radius:4px}.dyw-object small,.dyw-object .dyw-add{color:var(--dyw-muted);font-size:12px}.dyw-panel [aria-busy=true] .dyw-object{cursor:progress}
.dyw-actions{flex-wrap:wrap;margin:8px 0}.dyw-empty{margin-top:8px;padding:16px;background:var(--dyw-hover);border:1px solid var(--dyw-line);border-radius:var(--dyw-card-radius)}.dyw-empty strong{display:block;font-weight:600}.dyw-empty p{font-size:12px;color:var(--dyw-muted);margin:4px 0 0}.dyw-empty button{margin-top:10px}.dyw-panel pre,.dyw-context pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.6 var(--ds-font-family-code,ui-monospace),monospace;max-height:320px;overflow:auto;margin:8px 0 0;scrollbar-color:var(--dyw-muted) transparent}
.dyw-context{display:inline;white-space:normal;max-width:100%}.dyw-context>summary{display:inline-flex;align-items:center;gap:8px;vertical-align:middle;max-width:100%;cursor:pointer;list-style:none;border:1px solid var(--dyw-line);border-radius:999px;padding:4px 11px;margin:2px 4px 2px 0;min-height:32px;background:var(--dyw-ground)}.dyw-context>summary:hover,.dyw-context[open]>summary{background:var(--dyw-hover)}.dyw-context>summary::-webkit-details-marker{display:none}.dyw-context[open]{display:block}.dyw-context>summary span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.dyw-context>summary svg{flex:none}.dyw-context .dyw-chevron{transition:transform 140ms ease-out}.dyw-context[open] .dyw-chevron{transform:rotate(90deg)}
.dyw-context-body{margin:6px 0 10px;padding:12px 14px;border:1px solid var(--dyw-line);border-radius:var(--dyw-card-radius);background:var(--dyw-ground);overflow-wrap:anywhere}.dyw-context-body p{margin:0;white-space:pre-wrap}.dyw-context-body .dyw-muted{display:block;margin-bottom:4px}.dyw-context-body>details{margin-top:8px}.dyw-context-body>details summary{cursor:pointer;color:var(--dyw-muted);font-size:12px}.dyw-context-body>pre{margin:0}
.dyw-panel details::details-content{interpolate-size:allow-keywords;overflow:clip;contain:layout}.dyw-panel details:not([open])::details-content{block-size:0}@media(prefers-reduced-motion:no-preference){.dyw-panel details::details-content{transition:block-size 200ms ease,content-visibility 200ms ease allow-discrete,display 200ms ease allow-discrete}}
.dyw-panel label{display:flex;align-items:center;gap:8px}.dyw-event{padding:10px 0;border-bottom:1px solid var(--dyw-line);content-visibility:auto;contain-intrinsic-size:auto none auto 56px}.dyw-event summary{cursor:pointer;overflow-wrap:anywhere}.dyw-event small{display:block;font-size:12px;color:var(--dyw-muted)}.dyw-preview-note{margin:0 0 8px}.dyw-log-header{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 12px;background:var(--dyw-hover);border:1px solid var(--dyw-line);border-radius:var(--dyw-card-radius);margin-bottom:8px}.dyw-log-header>span{white-space:nowrap}.dyw-log-menu>summary{cursor:pointer;font-size:12px;color:var(--dyw-muted)}
.dyw-guide,.dyw-panel-settings{overflow-wrap:anywhere;max-width:68ch}.dyw-guide h3,.dyw-panel-settings h3{font-size:16px;font-weight:650;margin:10px 0 8px}.dyw-guide h4{font-size:14.5px;font-weight:600;margin:0 0 8px}.dyw-guide section{padding:16px 0;border-bottom:1px solid var(--dyw-line)}.dyw-guide section:last-child{border-bottom:0}.dyw-guide p,.dyw-panel-settings p{margin:8px 0}.dyw-guide code{font:12.5px/1.4 var(--ds-font-family-code,ui-monospace),monospace;padding:2px 6px;border-radius:6px;background:var(--dyw-hover)}.dyw-guide figure{margin:14px 0}.dyw-guide figcaption{margin-top:6px;font-size:12px;color:var(--dyw-muted)}.dyw-guide dt{font-weight:600;margin-top:12px}.dyw-guide dd{margin:4px 0 0;color:var(--dyw-muted)}.dyw-guide-demo{font-size:12px;border:1px solid var(--dyw-line);border-radius:var(--dyw-card-radius);padding:12px;background:var(--dyw-hover);pointer-events:none}.dyw-demo-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}.dyw-demo-pill{display:inline-block;border:1px solid var(--dyw-line);border-radius:999px;padding:2px 8px;background:var(--dyw-ground)}.dyw-demo-action{display:inline-block;border:1px solid var(--dyw-accent);border-radius:999px;padding:4px 10px;background:var(--dyw-accent-soft);color:var(--dyw-accent);font-weight:500}.dyw-demo-card,.dyw-demo-draft{display:grid;gap:6px;padding:11px 12px;border:1px solid var(--dyw-line);border-radius:12px;background:var(--dyw-ground)}.dyw-demo-card{margin-top:10px}.dyw-demo-card>span{color:var(--dyw-muted)}.dyw-demo-card .dyw-demo-action,.dyw-demo-draft .dyw-demo-action{justify-self:start}.dyw-demo-arrow{text-align:center;padding:4px;color:var(--dyw-muted)}.dyw-demo-page{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:var(--dyw-ground);border-radius:12px}.dyw-demo-selected{outline:2px solid var(--dyw-accent);outline-offset:3px;border-radius:6px;padding:4px 10px}.dyw-panel-settings form{display:grid;gap:14px;margin-top:14px}.dyw-settings-card{padding:12px 14px;border-radius:var(--dyw-card-radius);background:var(--dyw-hover);border:1px solid var(--dyw-line)}.dyw-panel-settings .dyw-name-field{display:grid;align-items:start;gap:6px}.dyw-name-field input{width:100%;min-width:0;background:var(--dyw-ground)}.dyw-panel-settings button{justify-self:start;background:var(--dyw-accent);border-color:var(--dyw-accent);border-radius:999px;padding-inline:16px;color:#fff;font-weight:500}.dyw-panel-settings button:hover:not(:disabled){opacity:.9;background:var(--dyw-accent)}
@media(prefers-color-scheme:dark){.dyw-panel,.dyw-context{--dyw-ink:var(--dsw-alias-label-primary,#eef0f5);--dyw-muted:var(--dsw-alias-label-secondary,#a4acb9);--dyw-ground:var(--dsw-alias-bg-base,#181a20);--dyw-hover:var(--dsw-alias-interactive-bg-hover,#232731);--dyw-line:var(--dsw-alias-border-l3,#323745);--dyw-switch-off:#3f4757;--dyw-accent:#6f98ee;--dyw-accent-soft:#1e2a42;--dyw-positive:#68c493;--dyw-positive-soft:#172d22;--dyw-focus:var(--dsw-focus-ring-color,#7ca4f8)}.dyw-panel-settings button{color:#0d1321}}
@media(prefers-reduced-motion:reduce){.dyw-context .dyw-chevron,.dyw-panel button,.dyw-switch,.dyw-switch::before,.dyw-panel input[type=search]{transition:none}}
@container(max-width:240px){.dyw-panel h2{font-size:15.5px}.dyw-header-actions,.dyw-tabs{gap:6px}.dyw-panel .dyw-settings{padding-inline:8px}}
`;

export function DoYourWebIcon({ size = 18, className = "dyw-brand", ...props }) {
  return h("svg", { width: size, height: size, viewBox: "0 0 100 100", fill: "none", "aria-hidden": true, className, ...props },
    h("rect", { width: 100, height: 100, rx: 23, fill: "#08090D" }),
    h("path", { fill: "#FFFFFF", d: BRAND_WHITE_PATH }),
    h("path", { fill: "#527DD3", d: BRAND_BLUE_PATH }));
}

export function BrowserGlyph({ kind = "app", size = 16, ...props }) {
  const paths = { app: "M4 4h16v13H4zM8 21h8m-4-4v4", search: "m16 16 4 4M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0", refresh: "M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3", add: "M12 5v14M5 12h14", chevron: "m9 5 7 7-7 7", annotation: "m4 16-1 5 5-1L20 8l-4-4zM13 7l4 4", log: "M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h4" };
  return h("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, ...props }, h("path", { d: paths[kind] || paths.app }));
}

export function ObjectIcon({ src, app = false, size = 18 }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return src && !failed ? h("img", { src, width: size, height: size, alt: "", style: { display: "block", objectFit: "contain" }, onError: () => setFailed(true) })
    : app ? h(BrowserGlyph, { size }) : h(IconGlobeOutlineRegular, { size });
}

export function CompactContext({ node, raw }) {
  const text = raw ?? node.data.text;
  const { kind, label } = node.data;
  const icon = { doyourweb_annotation: "annotation", doyourweb_context: "app", doyourweb_log: "log" }[kind];
  return h("details", { className: "dyw-context" }, h("summary", { title: label },
    icon ? h(BrowserGlyph, { kind: icon, size: 14 }) : h(DoYourWebIcon, { size: 14 }),
    h("span", null, label), h(BrowserGlyph, { kind: "chevron", size: 12, className: "dyw-chevron" })),
    h(ContextContent, { text }));
}

function ContextContent({ text }) {
  const { body, source, code, details } = contextDisplay(text);
  return h("div", { className: "dyw-context-body" },
    source && h("small", { className: "dyw-muted" }, source),
    h(code ? "pre" : "p", null, body),
    details && h("details", null, h("summary", null, "元素详情"), h("pre", null, details)),
    body !== text && h("details", null, h("summary", null, `原始引用 · ${text.length.toLocaleString()} 字符`), h("pre", null, text)));
}

function BrowserAccess({ service, sessionId, refresh, onChange }) {
  const [access, setAccess] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savingRef] = useState(() => ({ current: false }));
  const [error, setError] = useState("");
  useEffect(() => {
    if (savingRef.current) return;
    const controller = new AbortController();
    const load = async () => {
      const result = await service().access({ sessionId }, controller.signal);
      if (controller.signal.aborted || savingRef.current) return;
      if (!result.ok) throw new Error();
      setAccess(result.value);
    };
    load().catch(() => { if (!controller.signal.aborted && !savingRef.current) setAccess(null); });
    return () => controller.abort();
  }, [service, sessionId, refresh]);

  const key = window => `${window.profile}/${window.windowId}`;
  const windows = access?.windows ?? [];
  const selected = access?.profile === undefined ? "" : key(access);
  const enabled = access?.enabled ?? false;
  const update = async (nextEnabled, window) => {
    savingRef.current = true; setSaving(true); setError("");
    try {
      const result = await service().setAccess({ sessionId, enabled: nextEnabled, ...(window ? { profile: window.profile, windowId: window.windowId } : {}) });
      if (!result.ok) throw new Error();
      setAccess(result.value);
      onChange();
    } catch { setError("会话浏览器设置未保存，请刷新后重试。"); }
    finally { savingRef.current = false; setSaving(false); }
  };
  const pinnedWindow = selected ? { profile: access.profile, windowId: access.windowId } : undefined;

  return h("div", { className: "dyw-access", "data-active": enabled },
    h("label", { className: "dyw-switch-row" },
      h("span", { className: "dyw-switch-copy" },
        h("strong", null, "允许 Agent 无需 @ 使用浏览器"),
        h("small", null, enabled
          ? selected ? "已开启 · 仅限当前会话和指定窗口" : "已开启 · 当前会话可直接新开或查找网页"
          : "打开即用，无需先选定窗口；访问已有网页仍会请你确认")),
      h("input", { type: "checkbox", role: "switch", className: "dyw-switch", checked: enabled, disabled: saving,
        onChange: event => void update(event.target.checked, pinnedWindow) })),
    windows.length > 1 && h("label", { className: "dyw-access-scope" },
      h("span", { className: "dyw-muted" }, "限定窗口（可选）"),
      h("select", { "aria-label": "目标浏览器窗口", value: selected, disabled: saving, onChange: event => {
        const window = windows.find(item => key(item) === event.target.value);
        void update(enabled, window);
      } },
      h("option", { value: "" }, "全部已连接窗口（自动选择）"),
      ...windows.map(window => h("option", { key: key(window), value: key(window) },
        `${window.browser} · ${window.profileLabel} · ${window.activeTitle || `${window.tabCount} 个可用网页`} · 窗口 ${window.windowId}`)))),
    error && h("p", { role: "status", className: "dyw-muted" }, error));
}

function ApplicationAccess({ service, sessionId, refresh, onChange }) {
  const [access, setAccess] = useState(null), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const [savingRef] = useState(() => ({ current: false }));
  useEffect(() => {
    if (savingRef.current) return;
    const controller = new AbortController();
    const load = async () => {
      const result = await service().appAccess({ sessionId }, controller.signal);
      if (controller.signal.aborted || savingRef.current) return;
      if (!result.ok) throw new Error();
      setAccess(result.value);
    };
    load().catch(() => { if (!controller.signal.aborted && !savingRef.current) setAccess(null); });
    return () => controller.abort();
  }, [service, sessionId, refresh]);
  const apps = access?.apps ?? [];
  const enabled = access?.enabled ?? false;
  const update = async (nextEnabled, app) => {
    savingRef.current = true; setSaving(true); setError("");
    try {
      const result = await service().setAppAccess({ sessionId, enabled: nextEnabled, ...(app ? { app } : {}) });
      if (!result.ok) throw new Error();
      setAccess(result.value); onChange();
    } catch { setError("应用访问设置未保存，请刷新后重试。"); }
    finally { savingRef.current = false; setSaving(false); }
  };
  return h("div", { className: "dyw-access", "data-active": enabled },
    h("label", { className: "dyw-switch-row" },
      h("span", { className: "dyw-switch-copy" },
        h("strong", null, "允许 Agent 无需 @ 使用应用"),
        h("small", null, enabled
          ? access?.app ? "已开启 · 仅限当前会话和指定程序" : "已开启 · 当前会话可查找并使用运行中的应用"
          : "打开即用，无需先选定程序；安装连接器和前台操作仍需确认")),
      h("input", { type: "checkbox", role: "switch", className: "dyw-switch", checked: enabled, disabled: saving,
        onChange: event => void update(event.target.checked, access?.app) })),
    apps.length > 0 && h("label", { className: "dyw-access-scope" },
      h("span", { className: "dyw-muted" }, "限定程序（可选）"),
      h("select", { "aria-label": "目标应用", value: access?.app ?? "", disabled: saving, onChange: event => {
        const app = apps.find(item => item.ref === event.target.value);
        void update(enabled, app?.ref);
      } }, h("option", { value: "" }, "全部运行中的应用（自动查找）"),
      ...apps.map(app => h("option", { key: app.ref, value: app.ref }, `${app.displayName || app.product || app.name} · ${app.title || "应用窗口"}`)))),
    error && h("p", { role: "status", className: "dyw-muted" }, error));
}

export function BrowserSettings({ preferences }) {
  const [settings, setSettings] = useState(() => preferences.get());
  const [notice, setNotice] = useState("");
  useEffect(() => preferences.subscribe(() => setSettings(preferences.get())), [preferences]);
  return h("section", { className: "dyw-panel-settings", "aria-label": "入口设置" },
    h("h3", null, "左侧栏入口"),
    h("p", { className: "dyw-muted" }, "设置保存在当前 DSH 客户端。隐藏后仍可输入 /browser，或从右侧“开始”页打开面板。"),
    h("form", { onSubmit: event => {
      event.preventDefault();
      setNotice(preferences.save(settings) ? "入口设置已保存" : "设置未保存，请检查 DSH 是否允许保存本地数据。");
    } },
    h("div", { className: "dyw-settings-card" },
      h("label", { className: "dyw-switch-row" },
        h("span", { className: "dyw-switch-copy" },
          h("strong", null, "显示左侧栏入口"),
          h("small", null, "在 DSH 左侧导航栏显示快速入口图标")),
        h("input", { type: "checkbox", role: "switch", className: "dyw-switch", checked: settings.showSidebarPanel,
          onChange: event => { setSettings({ ...settings, showSidebarPanel: event.target.checked }); setNotice(""); } }))),
    h("label", { className: "dyw-name-field" }, h("span", null, "入口名称"),
      h("input", { type: "text", value: settings.sidebarLabel, maxLength: 32, placeholder: "浏览器",
        onChange: event => { setSettings({ ...settings, sidebarLabel: event.target.value }); setNotice(""); } }),
      h("span", { className: "dyw-muted" }, "只修改左侧栏入口名称，留空默认显示“浏览器”。")),
    h("button", { type: "submit" }, "保存入口设置")),
    h("p", { role: "status", className: "dyw-muted" }, notice));
}

export function BrowserPanel({ service, conversation, sessionId, watchTabs, preferences, initialView = "tabs", panelId = id }) {
  const [view, setView] = useState(initialView), [query, setQuery] = useState(""), [items, setItems] = useState([]);
  const [logs, setLogs] = useState(null), [busy, setBusy] = useState(true), [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState("");
  const [authorizationSession, setAuthorizationSession] = useState();
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 200);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    if (view !== "tabs" || !watchTabs) return;
    const controller = new AbortController();
    watchTabs(() => setRefresh(value => value + 1), controller.signal);
    return () => controller.abort();
  }, [view, watchTabs]);
  useEffect(() => {
    if (view === "guide" || view === "settings") { setBusy(false); setNotice(""); return; }
    const controller = new AbortController();
    setBusy(true); setNotice(""); setFailed(false);
    const load = async () => {
      const result = await service()[view === "logs" ? "diagnostics" : view === "tabs" ? "list" : "apps"](view === "logs" ? {} : { query: search, ...(view === "tabs" && sessionId ? { sessionId } : {}) }, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.ok) throw new Error("无法载入，请重试或检查浏览器连接。");
      if (view === "logs") setLogs(result.value);
      else {
        setItems(result.value[view === "tabs" ? "tabs" : "apps"]);
        if (view === "tabs") setAuthorizationSession(sessionId);
        if (result.value.error) { setFailed(true); setNotice("应用列表暂时不可用，请重试。"); }
        if (result.value.connected === false) setNotice("浏览器尚未连接，请打开连接设置。");
      }
    };
    load().catch(() => { if (!controller.signal.aborted) { setFailed(true); setNotice("无法载入，请重试或检查连接。"); } })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [view, search, refresh, sessionId, service]);
  const tabs = [["tabs", "网页"], ["apps", "应用"], ["logs", "诊断日志"], ["guide", "使用教程"], ["settings", "设置"]];
  const changeView = (key, element) => {
    element?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (key === view) return;
    setItems([]); setLogs(null); setView(key); setQuery(""); setSearch("");
  };
  const pick = item => {
    const label = view === "tabs" ? item.title || item.url : item.comment || [item.displayName || item.product || item.name, item.title].filter(Boolean).join(" · ");
    const ref = view === "tabs" ? formatMention(item) : `@[${label.replace(/[\[\]\\\r\n]/g, " ").slice(0, 128)}](${item.ref})`;
    setNotice(insertDraftReference(conversation, sessionId, { source: view === "tabs" ? "browser-tabs" : "desktop-apps", ref, label,
      appearance: "file", clipboardText: ref }) ? "已加入当前会话草稿" : "当前草稿暂不可写入，请稍后再试。");
  };
  const updateLogs = async request => {
    try {
      const result = await service().diagnostics(request);
      if (result.ok) setLogs(result.value); else setNotice("日志操作失败，请重试。");
    } catch { setNotice("日志操作失败，请重试。"); }
  };
  const exportLogs = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(logs, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `doyourweb-diagnostics-${Date.now()}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return h("section", { className: "dyw-panel", "aria-label": initialView === "apps" ? "使用程序" : "浏览器" },
    h("header", null, h("div", { className: "dyw-heading" },
      initialView === "apps" ? h(BrowserGlyph, { size: 20 }) : h(DoYourWebIcon, { size: 22 }),
      h("h2", null, initialView === "apps" ? "使用程序" : "浏览器")),
      h("div", { className: "dyw-header-actions" },
        h("button", { type: "button", className: "dyw-settings", onClick: () => void (async () => {
          const result = await service()[view === "apps" ? "manage" : "setup"]({});
          if (result.ok) window.open(result.value.url, "_blank", "noopener");
          else setNotice("无法打开设置，请重试。");
        })().catch(() => setNotice("无法打开设置，请重试。")) }, view === "apps" ? "应用管理" : "连接设置"),
        !["guide", "settings"].includes(view) && h("button", { type: "button", className: "dyw-icon-button", onClick: () => setRefresh(value => value + 1), disabled: busy, title: "刷新", "aria-label": "刷新" }, h(BrowserGlyph, { kind: "refresh", size: 16 })))),
    h("div", { className: "dyw-tabs", role: "tablist", "aria-label": "浏览器内容" }, ...tabs.map(([key, text], index) =>
      h("button", { type: "button", key, id: `${panelId}-${key}`, role: "tab", "aria-selected": view === key, tabIndex: view === key ? 0 : -1,
        onKeyDown: event => {
          const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
          if (next < 0) return; event.preventDefault();
          const target = event.currentTarget.parentElement.children[next];
          changeView(tabs[next][0], target); target?.focus();
        }, onClick: event => changeView(key, event?.currentTarget) }, text))),
    view === "tabs" && sessionId && h(BrowserAccess, { key: sessionId, service, sessionId, refresh, onChange: () => setRefresh(value => value + 1) }),
    view === "apps" && sessionId && h(ApplicationAccess, { key: sessionId, service, sessionId, refresh, onChange: () => setRefresh(value => value + 1) }),
    ["tabs", "apps"].includes(view) && h("div", { className: "dyw-search" }, h(BrowserGlyph, { kind: "search", size: 15 }),
      h("input", { type: "search", placeholder: view === "tabs" ? "搜索网页标题或地址" : "搜索应用或窗口", "aria-label": "搜索", value: query, onChange: event => setQuery(event.target.value) })),
    h("p", { role: "status", className: "dyw-muted dyw-status" }, busy ? "正在载入…" : notice || (!sessionId && ["tabs", "apps"].includes(view) ? "打开聊天会话后可加入草稿。" : "")),
    view === "tabs" && h("p", { className: "dyw-muted" }, "点击网页即可加入草稿；发送带 @ 引用的消息后，该页就授权给当前会话。"),
    h("div", { id: `${panelId}-content`, role: "tabpanel", "aria-labelledby": `${panelId}-${view}`, "aria-busy": busy },
    view === "guide" ? h(BrowserGuide) : view === "settings" ? h(BrowserSettings, { preferences }) : view === "logs" ? logs && h("div", null,
      h("div", { className: "dyw-log-header" },
        h("label", { className: "dyw-switch-row" },
          h("span", { className: "dyw-switch-copy" },
            h("strong", null, "记录诊断"),
            h("small", { title: "仅保存在本机内存，不自动加入聊天" }, `${logs.events.length} / ${logs.capacity} 条 · 主机 ${logs.version}`)),
          h("input", { type: "checkbox", role: "switch", className: "dyw-switch", checked: logs.enabled, onChange: event => void updateLogs({ enabled: event.target.checked }) }))),
      logs.extensions?.length > 0 && h("p", { className: "dyw-muted" }, logs.extensions.map(extension => `${extension.browser} 扩展 ${extension.version || "未知"}`).join(" · ")),
      ...((logs.extensions || []).filter(extension => extension.compatibilityWarning).map((extension, index) => h("p", { key: index, role: "status", className: "dyw-muted" }, `${extension.browser}：${extension.compatibilityWarning}`))),
      h("div", { className: "dyw-actions" },
        h("button", { type: "button", disabled: !sessionId || !logs.events.length, onClick: () => {
          const text = `<doyourweb_log>\n${JSON.stringify(logs, null, 2)}\n</doyourweb_log>`;
          setNotice(insertDraftReference(conversation, sessionId, { source: "doyourweb-context", ref: text, label: "诊断日志", appearance: "file", clipboardText: text }) ? "日志已加入当前草稿" : "当前草稿暂不可写入，请稍后再试。");
        } }, "引用到草稿")),
      h("details", { className: "dyw-log-menu" }, h("summary", null, "日志管理"),
        h("div", { className: "dyw-actions" }, h("button", { type: "button", onClick: exportLogs }, "导出"), h("button", { type: "button", onClick: () => void updateLogs({ clear: true }), disabled: !logs.events.length }, "清空"))),
      !logs.events.length && h("div", { className: "dyw-empty" }, h("strong", null, "暂无诊断记录"), h("p", null, logs.enabled ? "使用浏览器功能后，记录会显示在这里。" : "开启记录后，再使用浏览器功能。")),
      ...logs.events.slice().reverse().map((event, index) => h("details", { className: "dyw-event", key: index },
        h("summary", null, `${event.method} · ${event.code || event.phase}`, h("small", null, `${event.time.slice(11, 19)} · ${event.elapsedMs} ms · ${event.correlationId}`)), h("pre", null, JSON.stringify(event, null, 2)))))
      : h("div", null, !busy && !!items.length && h("p", { className: "dyw-count dyw-muted" }, `${items.length} 个${view === "tabs" ? "网页" : "应用"}`),
        h("ul", { className: "dyw-list" }, ...items.map(item => {
          const title = item.comment || (view === "tabs" ? item.title || item.url : item.displayName || item.product || item.name);
          const authorized = sessionId && authorizationSession === sessionId ? item.authorized : undefined;
          const subtitle = view === "tabs" ? `${new URL(item.url).protocol === "file:" ? "本地 HTML" : new URL(item.url).hostname} · ${item.browser}${authorized === false ? " · 未授权" : authorized === undefined ? " · 状态未知" : ""}${item.discarded || item.frozen || item.status === "unloaded" ? " · 休眠，打开后可用" : ""}` : item.title;
          return h("li", { key: item.ref }, h("button", { type: "button", className: "dyw-object", title: `${title}\n${subtitle || ""}\n加入草稿`, disabled: !sessionId, onClick: () => pick(item) },
            h(ObjectIcon, { src: view === "tabs" ? item.favicon : item.icon, app: view === "apps" }),
            h("span", null,
              h("span", { className: "dyw-object-head" }, h("strong", null, title), view === "tabs" && authorized === true && h("span", { className: "dyw-pill-auth" }, "已授权")),
              h("small", null, subtitle)),
            h(BrowserGlyph, { kind: "add", size: 14, className: "dyw-add" })));
        })),
        !busy && !items.length && h("div", { className: "dyw-empty" }, h("strong", null, failed ? "列表暂时不可用" : query ? "没有找到匹配结果" : view === "tabs" ? "暂无可引用网页" : "暂无可引用应用"),
          h("p", null, failed ? "检查连接后，刷新重试。" : query ? "试试其他关键词，或清除搜索条件。" : view === "tabs" ? "在已连接的浏览器中打开一个网页。" : "打开一个应用窗口后刷新。"),
          (failed || query) && h("button", { type: "button", onClick: () => query ? setQuery("") : setRefresh(value => value + 1) }, query ? "清除搜索" : "重新载入"))),
      failed && view === "logs" && h("button", { type: "button", onClick: () => setRefresh(value => value + 1) }, "重新载入")));
}

export function registerBrowserPanel(ctx, watchTabs) {
  ctx.effect(() => ctx.inputTriggers.registerSource({ trigger: "@", name: "doyourweb-context", candidates: async () => [],
    codec: { clipboardText: ref => ref, serialize: async ref => ref },
    openReference(session, { ref }) {
      const open = ctx.get("doyourwebContextPreview");
      if (!open) return false;
      open(session.sessionId, ref); return true;
    } }));
  ctx.inject?.(["slots", "layout", "sidebarRight", "sidebarRightTabs", "conversation", "uiConversation", "sessions"], scope => {
    const style = document.createElement("style"); style.textContent = browserStyles; document.head.appendChild(style);
    scope.effect(() => () => style.remove());
    const service = () => ctx.get("remote.browserTabs");
    const settingsKey = "dsh-doyourweb:sidebar";
    let settings = { showSidebarPanel: true, sidebarLabel: "浏览器" };
    // Local storage is the boundary: old/malformed values and blocked storage use the default entry.
    try {
      const saved = JSON.parse(window.localStorage.getItem(settingsKey));
      if (saved && typeof saved === "object" && typeof saved.showSidebarPanel === "boolean"
        && typeof saved.sidebarLabel === "string" && saved.sidebarLabel.trim().length <= 32) {
        settings = { showSidebarPanel: saved.showSidebarPanel, sidebarLabel: saved.sidebarLabel.trim() || "浏览器" };
      }
    } catch { /* The panel remains usable when local storage is unavailable. */ }
    let releaseNavigation;
    const settingsListeners = new Set();
    const refreshNavigation = () => {
      releaseNavigation?.();
      releaseNavigation = settings.showSidebarPanel ? scope.slots.inject("sidebar.panellist", () => scope.slots.register(
        { name: "sidebar.panellist", id, order: 25, label: settings.sidebarLabel }, DoYourWebIcon)) : undefined;
    };
    const preferences = {
      get: () => settings,
      subscribe: listener => { settingsListeners.add(listener); return () => settingsListeners.delete(listener); },
      save(value) {
        const next = { showSidebarPanel: value.showSidebarPanel, sidebarLabel: value.sidebarLabel.trim() || "浏览器" };
        try { window.localStorage.setItem(settingsKey, JSON.stringify(next)); }
        catch { return false; }
        settings = next; refreshNavigation();
        for (const listener of settingsListeners) listener();
        return true;
      },
    };
    scope.effect(() => { refreshNavigation(); return () => releaseNavigation?.(); });
    const openPanel = panelId => {
      const current = Object.values(scope.sessions.list.getSnapshot().byId).find(session => (session.retainedBy?.mainView ?? 0) > 0);
      if (current) scope.sidebarRight.openTab(panelId);
      else scope.layout.selectPanel(panelId);
    };
    scope.provide("doyourwebOpenBrowser", () => openPanel(id));
    scope.provide("doyourwebOpenApplications", () => openPanel(applicationsId));
    const previews = new Map(), listeners = new Set();
    scope.provide("doyourwebContextPreview", (sessionId, text) => {
      previews.delete(sessionId);
      previews.set(sessionId, text);
      if (previews.size > 100) previews.delete(previews.keys().next().value);
      for (const listener of listeners) listener();
      scope.sidebarRight.openTab(`${id}-context`);
    });
    function ContextPreview({ sessionId }) {
      const [, redraw] = useState(0);
      useEffect(() => { const listener = () => redraw(value => value + 1); listeners.add(listener); return () => listeners.delete(listener); }, []);
      const text = previews.get(sessionId);
      return h("section", { className: "dyw-panel", "aria-label": "引用详情" }, h("header", null, h("h2", null, "引用详情")),
        text ? h(ContextContent, { text }) : h("p", { className: "dyw-muted dyw-preview-note" }, "点击当前会话草稿中的引用，即可查看。"));
    }
    scope.effect(() => scope.sidebarRightTabs.register({ id: `${id}-context`, kind: `${id}-context`, priority: "extension", title: () => "引用详情" }));
    scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register({ name: "sidebar.right.pane.tab", key: `${id}-context`,
      inject: sessionId => ({ sessionId }) }, ContextPreview));
    scope.slots.inject("sidebar.right.pane.tab.title", () => scope.slots.register({ name: "sidebar.right.pane.tab.title", key: `${id}-context` }, () => h("span", null, "引用详情")));
    scope.effect(() => scope.uiConversation.userText.register(contextRule));
    scope.slots.inject("conversation.user.text.node", () => scope.slots.register({ name: "conversation.user.text.node", key: contextRule.id }, CompactContext));
    scope.effect(() => scope.sidebarRightTabs.register({ id, kind: id, priority: "extension", title: () => "浏览器",
      guide: [{ id: "open", order: 25, title: () => "浏览器 · DoYourWeb", description: () => "网页引用、应用和连接教程", icon: DoYourWebIcon }] }));
    scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register({ name: "sidebar.right.pane.tab", key: id,
      inject: sessionId => ({ sessionId, service, watchTabs, preferences, conversation: scope.get("conversation") }) }, BrowserPanel));
    scope.slots.inject("sidebar.right.pane.tab.title", () => scope.slots.register({ name: "sidebar.right.pane.tab.title", key: id }, () => h("span", null, "浏览器")));
    scope.effect(() => scope.sidebarRightTabs.register({ id: applicationsId, kind: applicationsId, priority: "extension", title: () => "使用程序",
      guide: [{ id: "open", order: 26, title: () => "使用程序 · DoYourWeb", description: () => "应用引用与会话授权", icon: props => h(BrowserGlyph, props) }] }));
    scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register({ name: "sidebar.right.pane.tab", key: applicationsId,
      inject: sessionId => ({ sessionId, service, watchTabs, preferences, initialView: "apps", panelId: applicationsId, conversation: scope.get("conversation") }) }, BrowserPanel));
    scope.slots.inject("sidebar.right.pane.tab.title", () => scope.slots.register({ name: "sidebar.right.pane.tab.title", key: applicationsId }, () => h("span", null, "使用程序")));
    // A global navigation entry launches the session-owned native dock. The next frame
    // follows the Conversation's remount; its editor and right pane keep their own lifetimes.
    let frame;
    scope.effect(() => () => cancelAnimationFrame(frame));
    function LaunchPanel({ initialView = "tabs", panelId = id }) {
      const current = Object.values(scope.sessions.list.getSnapshot().byId).find(session => (session.retainedBy?.mainView ?? 0) > 0);
      useEffect(() => {
        if (!current) return;
        scope.layout.selectPanel(null);
        frame = requestAnimationFrame(() => scope.sidebarRight.openTab(panelId));
      }, []);
      return current ? null : h(BrowserPanel, { service, watchTabs, preferences, initialView, panelId, conversation: scope.get("conversation") });
    }
    scope.slots.inject("main", () => scope.slots.register({ name: "main", key: id }, LaunchPanel));
    scope.slots.inject("main", () => scope.slots.register({ name: "main", key: applicationsId,
      inject: () => ({ initialView: "apps", panelId: applicationsId }) }, LaunchPanel));
  });
}
