import { watchActivity } from "./activity-feed.js";
import { createElement as h, useEffect, useState } from "react";
import { formatMention } from "./protocol.js";
import { contextDisplay, contextRule, insertDraftReference } from "./context-display.js";
import { BrowserGuide } from "./browser-guide.js";
import { BRAND_BLUE_PATH, BRAND_WHITE_PATH } from "./brand.js";
import {
  ActivityDock,
  DEFAULT_DOCK_SETTINGS,
  DockEmblemGraphic,
  DockMiniIcon,
  DotMatrixEmblem,
  LedProgressRail,
  activityDockStyles,
  createDockPreferences,
} from "./activity-dock.js";
import {
  isActiveForegroundGuard,
  resolveActivityProgress,
  resolveMatrixPattern,
  statusLabel,
} from "./activity-model.js";

const id = "doyourweb-browser";
const applicationsId = "doyourweb-applications";
export const browserStyles = `
@property --dyw-fade-start{syntax:"<length>";inherits:false;initial-value:0px}
@property --dyw-fade-end{syntax:"<length>";inherits:false;initial-value:0px}
@keyframes dyw-reveal-start{to{--dyw-fade-start:var(--dyw-fade-size)}}
@keyframes dyw-hide-end{from{--dyw-fade-end:var(--dyw-fade-size)}}
.dyw-panel,.dyw-context{--dyw-ink:var(--dsw-alias-label-primary,#1b1d22);--dyw-muted:var(--dsw-alias-label-secondary,#59606e);--dyw-ground:var(--dsw-alias-bg-base,#fff);--dyw-hover:var(--dsw-alias-interactive-bg-hover,#f2f5fa);--dyw-line:var(--dsw-alias-border-l3,#e2e7f0);--dyw-switch-off:#cbd2df;--dyw-accent:#325fc2;--dyw-accent-soft:#eaf0fc;--dyw-positive:#1f7a4c;--dyw-positive-soft:#e6f6ed;--dyw-warning:#9e5a0e;--dyw-warning-soft:#fef4e6;--dyw-error:#c62a3c;--dyw-error-soft:#fdecef;--dyw-focus:var(--dsw-focus-ring-color,#325fc2);--dyw-control-radius:10px;--dyw-card-radius:16px;font-family:var(--ds-font-family,"Segoe UI"),"Microsoft YaHei UI","Microsoft YaHei","Noto Sans CJK SC",sans-serif;color:var(--dyw-ink);font-variant-numeric:tabular-nums;font-size:14px;line-height:1.55;accent-color:var(--dyw-accent)}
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
.dyw-panel label{display:flex;align-items:center;gap:8px}.dyw-event{padding:9px 10px;margin-bottom:6px;border:1px solid var(--dyw-line);border-left:3px solid var(--dyw-line);border-radius:11px;background:var(--dyw-ground);content-visibility:auto;contain-intrinsic-size:auto none auto 58px}.dyw-event[data-level=error]{border-left-color:var(--dyw-error);background:color-mix(in oklab,var(--dyw-error-soft) 36%,var(--dyw-ground))}.dyw-event[data-level=warn]{border-left-color:var(--dyw-warning);background:color-mix(in oklab,var(--dyw-warning-soft) 40%,var(--dyw-ground))}.dyw-event summary{cursor:pointer;overflow-wrap:anywhere;list-style:none}.dyw-event summary::-webkit-details-marker{display:none}.dyw-event-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-weight:550;font-size:13px}.dyw-event small{display:block;margin-top:3px;font-size:11.5px;color:var(--dyw-muted)}.dyw-log-badge{flex:none;display:inline-flex;align-items:center;padding:1px 6px;border-radius:999px;font-size:10.5px;font-weight:650;line-height:1.4;background:var(--dyw-hover);color:var(--dyw-muted)}.dyw-log-badge[data-level=error]{background:var(--dyw-error-soft);color:var(--dyw-error)}.dyw-log-badge[data-level=warn]{background:var(--dyw-warning-soft);color:var(--dyw-warning)}.dyw-log-badge[data-level=info]{background:var(--dyw-accent-soft);color:var(--dyw-accent)}.dyw-log-source{flex:none;padding:1px 6px;border-radius:6px;font-size:10.5px;background:var(--dyw-hover);color:var(--dyw-muted);border:1px solid var(--dyw-line)}.dyw-preview-note{margin:0 0 8px}.dyw-log-header{display:grid;gap:10px;padding:12px 14px;background:var(--dyw-hover);border:1px solid var(--dyw-line);border-radius:var(--dyw-card-radius);margin-bottom:10px}.dyw-log-filters{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.dyw-panel .dyw-log-filter{min-height:28px;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:500;background:var(--dyw-ground);border:1px solid var(--dyw-line);color:var(--dyw-muted)}.dyw-panel .dyw-log-filter[aria-pressed=true]{background:var(--dyw-accent-soft);border-color:color-mix(in oklab,var(--dyw-accent) 45%,var(--dyw-line));color:var(--dyw-accent);font-weight:600}.dyw-panel .dyw-log-filter[data-level=error][aria-pressed=true]{background:var(--dyw-error-soft);border-color:color-mix(in oklab,var(--dyw-error) 45%,var(--dyw-line));color:var(--dyw-error)}.dyw-panel .dyw-log-filter[data-level=warn][aria-pressed=true]{background:var(--dyw-warning-soft);border-color:color-mix(in oklab,var(--dyw-warning) 45%,var(--dyw-line));color:var(--dyw-warning)}.dyw-log-codes{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 8px}.dyw-log-code-chip{font:600 11px/1.4 var(--ds-font-family-code,ui-monospace),monospace;padding:2px 7px;border-radius:7px;background:var(--dyw-hover);border:1px solid var(--dyw-line);color:var(--dyw-ink)}.dyw-log-menu>summary{cursor:pointer;font-size:12px;color:var(--dyw-muted)}
.dyw-guide,.dyw-panel-settings{overflow-wrap:anywhere;max-width:68ch}.dyw-guide h3,.dyw-panel-settings h3{font-size:16px;font-weight:650;margin:10px 0 8px}.dyw-guide h4{font-size:14.5px;font-weight:600;margin:0 0 8px}.dyw-guide section{padding:16px 0;border-bottom:1px solid var(--dyw-line)}.dyw-guide section:last-child{border-bottom:0}.dyw-guide p,.dyw-panel-settings p{margin:8px 0}.dyw-guide code{font:12.5px/1.4 var(--ds-font-family-code,ui-monospace),monospace;padding:2px 6px;border-radius:6px;background:var(--dyw-hover)}.dyw-guide figure{margin:14px 0}.dyw-guide figcaption{margin-top:6px;font-size:12px;color:var(--dyw-muted)}.dyw-guide dt{font-weight:600;margin-top:12px}.dyw-guide dd{margin:4px 0 0;color:var(--dyw-muted)}.dyw-guide-demo{font-size:12px;border:1px solid var(--dyw-line);border-radius:var(--dyw-card-radius);padding:12px;background:var(--dyw-hover);pointer-events:none}.dyw-demo-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}.dyw-demo-pill{display:inline-block;border:1px solid var(--dyw-line);border-radius:999px;padding:2px 8px;background:var(--dyw-ground)}.dyw-demo-action{display:inline-block;border:1px solid var(--dyw-accent);border-radius:999px;padding:4px 10px;background:var(--dyw-accent-soft);color:var(--dyw-accent);font-weight:500}.dyw-demo-card,.dyw-demo-draft{display:grid;gap:6px;padding:11px 12px;border:1px solid var(--dyw-line);border-radius:12px;background:var(--dyw-ground)}.dyw-demo-card{margin-top:10px}.dyw-demo-card>span{color:var(--dyw-muted)}.dyw-demo-card .dyw-demo-action,.dyw-demo-draft .dyw-demo-action{justify-self:start}.dyw-demo-arrow{text-align:center;padding:4px;color:var(--dyw-muted)}.dyw-demo-page{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:var(--dyw-ground);border-radius:12px}.dyw-demo-selected{outline:2px solid var(--dyw-accent);outline-offset:3px;border-radius:6px;padding:4px 10px}.dyw-panel-settings form{display:grid;gap:14px;margin-top:12px}.dyw-settings-section{padding-bottom:18px;margin-bottom:18px;border-bottom:1px solid var(--dyw-line);display:grid;gap:12px}.dyw-settings-section:last-child{padding-bottom:0;margin-bottom:0;border-bottom:0}.dyw-settings-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.dyw-settings-head h3{margin:0}.dyw-settings-card{padding:12px 14px;border-radius:var(--dyw-card-radius);background:var(--dyw-hover);border:1px solid var(--dyw-line);display:grid;gap:12px}.dyw-settings-divider{height:1px;background:var(--dyw-line)}.dyw-settings-fieldset{border:0;margin:0;padding:0;display:grid;gap:8px}.dyw-settings-fieldset legend{font-size:12.5px;font-weight:600;color:var(--dyw-ink);padding:0;margin-bottom:2px}.dyw-style-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.dyw-panel .dyw-choice-card{position:relative;display:grid;align-items:start;gap:3px;padding:9px 10px;border-radius:12px;border:1px solid var(--dyw-line);background:var(--dyw-ground);cursor:pointer;text-align:left;transition:border-color 160ms ease,background-color 160ms ease,box-shadow 160ms ease}.dyw-panel .dyw-choice-card:hover{border-color:color-mix(in oklab,var(--dyw-accent) 45%,var(--dyw-line))}.dyw-panel .dyw-choice-card[data-selected=true]{border-color:var(--dyw-accent);background:color-mix(in oklab,var(--dyw-accent-soft) 68%,var(--dyw-ground));box-shadow:0 0 0 1px color-mix(in oklab,var(--dyw-accent) 30%,transparent)}.dyw-choice-card input{position:absolute;opacity:0;inset:0;margin:0;cursor:pointer}.dyw-choice-card:has(input:focus-visible){outline:2px solid var(--dyw-focus);outline-offset:2px}.dyw-choice-card strong{font-size:12.5px;font-weight:600;color:var(--dyw-ink)}.dyw-choice-card small{font-size:11px;color:var(--dyw-muted);line-height:1.35}.dyw-icon-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:7px}.dyw-panel .dyw-icon-choice{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:9px 6px;border-radius:12px;border:1px solid var(--dyw-line);background:var(--dyw-ground);cursor:pointer;font-size:11.5px;color:var(--dyw-muted);transition:border-color 160ms ease,background-color 160ms ease,color 160ms ease}.dyw-panel .dyw-icon-choice:hover{color:var(--dyw-ink);border-color:color-mix(in oklab,var(--dyw-accent) 45%,var(--dyw-line))}.dyw-panel .dyw-icon-choice[data-selected=true]{border-color:var(--dyw-accent);background:color-mix(in oklab,var(--dyw-accent-soft) 68%,var(--dyw-ground));color:var(--dyw-accent);font-weight:600}.dyw-icon-choice input{position:absolute;opacity:0;inset:0;margin:0;cursor:pointer}.dyw-icon-choice:has(input:focus-visible){outline:2px solid var(--dyw-focus);outline-offset:2px}.dyw-icon-preview-dot{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--dyw-hover);border:1px solid var(--dyw-line);color:var(--dyw-accent);overflow:hidden}.dyw-custom-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.dyw-custom-row input[type=text]{width:56px;text-align:center;background:var(--dyw-ground);font-size:15px;padding-inline:6px}.dyw-chip-btn{min-height:28px;padding:2px 8px;border-radius:999px;font-size:12.5px;background:var(--dyw-ground)}.dyw-file-btn{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:5px 12px;border-radius:999px;border:1px solid var(--dyw-line);background:var(--dyw-ground);font-size:12.5px;font-weight:500;cursor:pointer}.dyw-file-btn:hover{background:var(--dyw-hover)}.dyw-file-btn input{position:absolute;inset:0;opacity:0;cursor:pointer}.dyw-file-btn:has(input:focus-visible){outline:2px solid var(--dyw-focus);outline-offset:2px}.dyw-dock-preview-box{padding:10px;border-radius:14px;background:color-mix(in oklab,var(--dyw-ground) 72%,var(--dyw-hover));border:1px dashed var(--dyw-line)}.dyw-dock-preview-box .dyw-dock{width:100%;max-width:100%;margin:0;pointer-events:none}.dyw-panel-settings .dyw-name-field{display:grid;align-items:start;gap:6px}.dyw-name-field input{width:100%;min-width:0;background:var(--dyw-ground)}.dyw-panel-settings button[type=submit]{justify-self:start;background:var(--dyw-accent);border-color:var(--dyw-accent);border-radius:999px;padding-inline:16px;color:#fff;font-weight:500}.dyw-panel-settings button[type=submit]:hover:not(:disabled){opacity:.9;background:var(--dyw-accent)}.dyw-reset-btn{font-size:12px;border-radius:999px;padding:3px 10px;min-height:28px}
@media(prefers-color-scheme:dark){.dyw-panel,.dyw-context{--dyw-ink:var(--dsw-alias-label-primary,#eef0f5);--dyw-muted:var(--dsw-alias-label-secondary,#a4acb9);--dyw-ground:var(--dsw-alias-bg-base,#181a20);--dyw-hover:var(--dsw-alias-interactive-bg-hover,#232731);--dyw-line:var(--dsw-alias-border-l3,#323745);--dyw-switch-off:#3f4757;--dyw-accent:#6f98ee;--dyw-accent-soft:#1e2a42;--dyw-positive:#68c493;--dyw-positive-soft:#172d22;--dyw-warning:#efb45e;--dyw-warning-soft:#312516;--dyw-error:#ff8f9c;--dyw-error-soft:#351b22;--dyw-focus:var(--dsw-focus-ring-color,#7ca4f8)}.dyw-panel-settings button[type=submit]{color:#0d1321}}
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
  const paths = { globe: "M2 12h20M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20", app: "M4 4h16v13H4zM8 21h8m-4-4v4", search: "m16 16 4 4M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0", refresh: "M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3", add: "M12 5v14M5 12h14", chevron: "m9 5 7 7-7 7", annotation: "m4 16-1 5 5-1L20 8l-4-4zM13 7l4 4", log: "M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h4" };
  return h("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, ...props }, h("path", { d: paths[kind] || paths.app }));
}

export function ObjectIcon({ src, app = false, size = 18 }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return src && !failed ? h("img", { src, width: size, height: size, alt: "", style: { display: "block", objectFit: "contain" }, onError: () => setFailed(true) })
    : h(BrowserGlyph, { kind: app ? "app" : "globe", size });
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
          ? selected ? "已开启 · 仅限当前会话和指定窗口" : "已开启 · 当前会话已授权全部已连接窗口的普通网页"
          : "开启后自动授权现有和新开的 HTTP(S) 网页，无需逐页确认")),
      h("input", { type: "checkbox", role: "switch", className: "dyw-switch", checked: enabled, disabled: saving,
        onChange: event => void update(event.target.checked, pinnedWindow) })),
    windows.length > 1 && h("label", { className: "dyw-access-scope" },
      h("span", { className: "dyw-muted" }, "限定窗口（可选）"),
      h("select", { "aria-label": "目标浏览器窗口", value: selected, disabled: saving, onChange: event => {
        const window = windows.find(item => key(item) === event.target.value);
        void update(enabled, window);
      } },
      h("option", { value: "" }, "全部已连接窗口"),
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
          ? access?.app ? "已开启 · 仅限当前会话和指定程序的连接器" : "已开启 · 可查找运行中的应用并使用连接器"
          : "仅授权 MCP / CLI 连接器。电脑操作由 DSH 单独授权")),
      h("input", { type: "checkbox", role: "switch", className: "dyw-switch", checked: enabled, disabled: saving,
        onChange: event => void update(event.target.checked, access?.app) })),
    apps.length > 0 && h("label", { className: "dyw-access-scope" },
      h("span", { className: "dyw-muted" }, "限定程序（可选）"),
      h("select", { "aria-label": "目标应用", value: access?.app ?? "", disabled: saving, onChange: event => {
        const app = apps.find(item => item.ref === event.target.value);
        void update(enabled, app?.ref);
      } }, h("option", { value: "" }, "全部运行中的应用（自动查找）"),
      ...apps.map(app => h("option", { key: app.ref, value: app.ref }, `${app.displayName || app.product || app.name} · ${app.title || "应用窗口"}`)))),
    enabled && h("small", { className: "dyw-muted" }, "点击、输入与截图需在 DSH 自动电脑操作中单独授权。"),
    error && h("p", { role: "status", className: "dyw-muted" }, error));
}

function resizeIconFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\/(?:png|jpeg|webp|gif)$/.test(file.type)) {
      reject(new Error("仅支持 PNG、JPG、WebP 或 GIF 图片。"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("图片读取失败，请重试。"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("无法解析该图片文件。"));
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 64;
          canvas.height = 64;
          const ctx = canvas.getContext("2d");
          const side = Math.min(img.width, img.height);
          const sx = (img.width - side) / 2;
          const sy = (img.height - side) / 2;
          ctx.drawImage(img, sx, sy, side, side, 0, 0, 64, 64);
          const url = canvas.toDataURL("image/png");
          if (url.length > 48000) reject(new Error("图片压缩后仍过大，请换一张简单图标。"));
          else resolve(url);
        } catch {
          reject(new Error("图片处理失败，请重试。"));
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

const STYLE_CHOICES = [
  ["glass", "磨砂玻璃", "柔光与分层质感"],
  ["minimal", "极简细线", "扁平克制、低干扰"],
  ["pill", "浮岛胶囊", "居中圆润胶囊浮岛"],
];

const ICON_CHOICES = [
  ["auto", "微点阵（默认）"],
  ["brand", "DoYourWeb"],
  ["radar", "准星"],
  ["spark", "星火"],
  ["terminal", "终端"],
  ["emoji", "文字/Emoji"],
  ["image", "自定义图片"],
];

const QUICK_EMOJIS = ["⚡", "🤖", "✨", "🎯", "🫧", "DS"];

export function BrowserSettings({ preferences, dockPreferences }) {
  const [settings, setSettings] = useState(() => preferences?.get?.() || { showSidebarPanel: true, sidebarLabel: "浏览器" });
  const [dock, setDock] = useState(() => dockPreferences?.get?.() || DEFAULT_DOCK_SETTINGS);
  const [notice, setNotice] = useState("");
  const [dockNotice, setDockNotice] = useState("");
  useEffect(() => preferences?.subscribe?.(() => setSettings(preferences.get())), [preferences]);
  useEffect(() => dockPreferences?.subscribe?.(() => setDock(dockPreferences.get())), [dockPreferences]);

  const updateDock = patch => {
    const ok = dockPreferences ? dockPreferences.save(patch) : true;
    if (!dockPreferences) setDock(prev => ({ ...prev, ...patch }));
    setDockNotice(ok ? "状态栏设置已实时生效" : "设置未保存，请检查 DSH 是否允许保存本地数据。");
  };

  return h("section", { className: "dyw-panel-settings", "aria-label": "面板与状态栏设置" },
    h("div", { className: "dyw-settings-section" },
      h("div", { className: "dyw-settings-head" },
        h("h3", null, "操控状态栏"),
        h("button", { type: "button", className: "dyw-reset-btn", onClick: () => {
          const ok = dockPreferences ? dockPreferences.reset() : true;
          if (!dockPreferences) setDock({ ...DEFAULT_DOCK_SETTINGS });
          setDockNotice(ok ? "已恢复默认状态栏样式" : "重置失败，请重试。");
        } }, "恢复默认")),
      h("p", { className: "dyw-muted" }, "控制对话输入框上方的操控状态条开关、常驻方式、外观风格与左侧图标，修改立即生效。"),
      h("div", { className: "dyw-settings-card" },
        h("label", { className: "dyw-switch-row" },
          h("span", { className: "dyw-switch-copy" },
            h("strong", null, "显示操控状态栏"),
            h("small", null, "在对话输入框上方展示网页与应用连接器进度")),
          h("input", { type: "checkbox", role: "switch", className: "dyw-switch", checked: dock.enabled,
            onChange: event => updateDock({ enabled: event.target.checked }) })),
        h("div", { className: "dyw-settings-divider" }),
        h("label", { className: "dyw-switch-row" },
          h("span", { className: "dyw-switch-copy" },
            h("strong", null, "常驻显示（推荐）"),
            h("small", null, dock.alwaysVisible
              ? "空闲时保持轻盈待命状态，避免状态栏忽隐忽现"
              : "仅在正在操控或刚结束时自动浮现，空闲后平滑收起")),
          h("input", { type: "checkbox", role: "switch", className: "dyw-switch", checked: dock.alwaysVisible, disabled: !dock.enabled,
            onChange: event => updateDock({ alwaysVisible: event.target.checked }) }))),
      dock.enabled && h("div", { className: "dyw-dock-preview-box", "aria-hidden": true },
        h("div", { className: "dyw-dock", "data-status": "running", "data-variant": dock.style },
          h("div", { className: "dyw-dock-bar" },
            h("div", { className: "dyw-dock-emblem" },
              h(DockEmblemGraphic, { settings: dock, pattern: "pulse", size: 15 })),
            h("div", { className: "dyw-dock-summary" },
              h("span", { className: "dyw-dock-head" },
                h("span", { className: "dyw-dock-action" }, "点击「提交表单」")),
              h("span", { className: "dyw-dock-sub" },
                h("span", { className: "dyw-dock-target" }, "实时预览 · 浏览器"))),
            h("div", { className: "dyw-dock-right" },
              h("span", { className: "dyw-dock-step" }, "2/3"))),
          h(LedProgressRail, { status: "running", pct: 64 }))),
      dock.enabled && h("fieldset", { className: "dyw-settings-fieldset" },
        h("legend", null, "外观风格"),
        h("div", { className: "dyw-style-grid" }, ...STYLE_CHOICES.map(([value, title, desc]) =>
          h("label", { key: value, className: "dyw-choice-card", "data-selected": dock.style === value },
            h("input", { type: "radio", name: "dyw-dock-style", value, checked: dock.style === value,
              onChange: () => updateDock({ style: value }) }),
            h("strong", null, title),
            h("small", null, desc))))),
      dock.enabled && h("fieldset", { className: "dyw-settings-fieldset" },
        h("legend", null, "左侧图标"),
        h("div", { className: "dyw-icon-grid" }, ...ICON_CHOICES.map(([value, label]) =>
          h("label", { key: value, className: "dyw-icon-choice", "data-selected": dock.iconMode === value },
            h("input", { type: "radio", name: "dyw-dock-icon", value, checked: dock.iconMode === value,
              onChange: () => updateDock({ iconMode: value }) }),
            h("span", { className: "dyw-icon-preview-dot", "aria-hidden": true },
              value === "auto" ? h(DotMatrixEmblem, { pattern: "pulse" })
                : value === "emoji" ? h("span", { className: "dyw-dock-emblem-text" }, dock.customIconText || "⚡")
                : value === "image" && dock.customIconImage ? h("img", { src: dock.customIconImage, alt: "", className: "dyw-dock-emblem-img" })
                : value === "image" ? h(DockMiniIcon, { kind: "focus", size: 14 })
                : h(DockMiniIcon, { kind: value, size: 15 })),
            h("span", null, label))))),
      dock.enabled && dock.iconMode === "emoji" && h("div", { className: "dyw-custom-row" },
        h("input", { type: "text", "aria-label": "自定义图标文字或 Emoji", maxLength: 4, value: dock.customIconText, placeholder: "⚡",
          onChange: event => updateDock({ iconMode: "emoji", customIconText: event.target.value }) }),
        ...QUICK_EMOJIS.map(emoji => h("button", { key: emoji, type: "button", className: "dyw-chip-btn",
          onClick: () => updateDock({ iconMode: "emoji", customIconText: emoji }) }, emoji))),
      dock.enabled && dock.iconMode === "image" && h("div", { className: "dyw-custom-row" },
        h("label", { className: "dyw-file-btn" },
          h("span", null, dock.customIconImage ? "更换图片图标" : "选择本地图片"),
          h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", onChange: event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void resizeIconFile(file)
              .then(url => updateDock({ iconMode: "image", customIconImage: url }))
              .catch(err => setDockNotice(err?.message || "图片上传失败。"));
          } })),
        dock.customIconImage && h("button", { type: "button", className: "dyw-reset-btn",
          onClick: () => updateDock({ iconMode: "auto", customIconImage: "" }) }, "清除图片"),
        h("span", { className: "dyw-muted" }, "自动裁剪为 64×64 圆形头像，仅保存在本机。")),
      dockNotice && h("p", { role: "status", className: "dyw-muted" }, dockNotice)),
    h("div", { className: "dyw-settings-section" },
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
      h("p", { role: "status", className: "dyw-muted" }, notice)));
}

export function BrowserPanel({ service, conversation, sessionId, watchTabs, preferences, dockPreferences, onRequestSettings, initialView = "tabs", panelId = id }) {
  const [view, setView] = useState(initialView), [query, setQuery] = useState(""), [results, setResults] = useState(null);
  useEffect(() => onRequestSettings?.(() => setView("settings")), [onRequestSettings]);
  const [logs, setLogs] = useState(null), [busy, setBusy] = useState(true), [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const search = query.trim();
  const items = results?.query === search && results.sessionId === sessionId && results.view === view ? results.items : [];
  const [liveActivity, setLiveActivity] = useState([]);
  const [logLevel, setLogLevel] = useState("all");
  useEffect(() => {
    setLiveActivity([]);
    if (!sessionId || !["tabs", "apps"].includes(view) || typeof service?.()?.activity !== "function") return;
    return watchActivity(service, sessionId, value => setLiveActivity(value.active));
  }, [view, sessionId, service]);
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
        setResults({ query: search, sessionId, view, items: result.value[view === "tabs" ? "tabs" : "apps"] });
        if (result.value.error) { setFailed(true); setNotice("应用列表暂时不可用，请重试。"); }
        if (result.value.connected === false) setNotice("浏览器尚未连接，请打开连接设置。");
      }
    };
    const request = () => load().catch(() => { if (!controller.signal.aborted) { setResults(null); setFailed(true); setNotice("无法载入，请重试或检查连接。"); } })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    const timer = search ? setTimeout(request, 150) : undefined;
    if (!search) void request();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [view, search, refresh, sessionId, service]);
  const tabs = [["tabs", "网页"], ["apps", "应用"], ["logs", "诊断日志"], ["guide", "使用教程"], ["settings", "设置"]];
  const changeView = (key, element) => {
    element?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (key === view) return;
    setResults(null); setLogs(null); setView(key); setQuery("");
  };
  const pick = item => {
    const label = view === "tabs" ? item.title || item.url : item.comment || [item.displayName || item.product || item.name, item.title].filter(Boolean).join(" · ");
    const ref = view === "tabs" ? formatMention(item) : `@[${label.replace(/[\[\]\\\r\n]/g, " ").slice(0, 128)}](${item.ref})`;
    setNotice(insertDraftReference(conversation, sessionId, { source: view === "tabs" ? "browser-tabs" : "desktop-apps", ref, label,
      appearance: "file", clipboardText: ref }) ? `已将「${label.slice(0, 48)}」加入草稿` : "当前草稿暂不可写入，请稍后再试。");
  };
  const navigateResults = event => {
    if (event.nativeEvent?.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const { key, currentTarget } = event;
    const panel = currentTarget.closest(".dyw-panel");
    const input = panel.querySelector("input[type=search]");
    if (key === "Escape") {
      event.preventDefault();
      if (currentTarget === input) setQuery("");
      input.focus();
    } else if (key === "Enter" && currentTarget === input) {
      event.preventDefault();
      if (!busy && sessionId && items.length === 1 && !event.repeat) pick(items[0]);
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const rows = [...panel.querySelectorAll(".dyw-object:enabled")];
      const index = rows.indexOf(currentTarget);
      const next = key === "ArrowDown" ? index + 1 : index === -1 ? rows.length - 1 : index - 1;
      (rows[next] || input).focus();
    }
  };
  const updateLogs = async request => {
    try {
      const result = await service().diagnostics(request);
      if (result.ok) setLogs(result.value); else setNotice("日志操作失败，请重试。");
    } catch { setNotice("日志操作失败，请重试。"); }
  };
  const logSummary = logs?.summary || {
    total: logs?.events?.length || 0,
    error: (logs?.events || []).filter(e => e.level === "error").length,
    warn: (logs?.events || []).filter(e => e.level === "warn").length,
    info: (logs?.events || []).filter(e => (e.level || "info") === "info").length,
    droppedInfo: 0,
    byCode: {},
  };
  const filteredLogEvents = (logs?.events || []).filter(event => {
    const lv = event.level || (event.code ? "error" : "info");
    return logLevel === "all" || lv === logLevel;
  });
  const exportLogs = () => {
    const payload = { ...logs, filter: logLevel, events: filteredLogEvents };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `doyourweb-diagnostics-${logLevel}-${Date.now()}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const levelLabel = level => level === "error" ? "错误" : level === "warn" ? "警告" : "正常";
  const sourceLabel = source => source === "desktop" ? "桌面" : source === "browser" ? "浏览器" : source === "bridge" ? "桥接" : source || "";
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
    ["tabs", "apps"].includes(view) && liveActivity.length > 0 && (() => {
      const live = liveActivity[0];
      const liveGuard = isActiveForegroundGuard(live);
      const livePct = resolveActivityProgress(live);
      const liveStep = live.stepIndex && live.stepTotal > 1 ? `${live.stepIndex}/${live.stepTotal}` : "";
      const liveSub = [live.targetLabel, liveGuard ? (live.notice || "请保持目标窗口在前台") : ""].filter(Boolean).join(" · ");
      return h("div", {
        className: "dyw-live-banner",
        role: "status",
        "aria-live": "polite",
        "data-status": live.status || "running",
        "data-guard": liveGuard ? "true" : undefined,
      },
      h("div", { className: "dyw-live-banner-row" },
        h("div", { className: "dyw-dock-emblem", "aria-hidden": true },
          h(DotMatrixEmblem, { pattern: resolveMatrixPattern(live) })),
        h("span", { className: "dyw-live-banner-copy" },
          h("strong", null, live.action),
          h("small", null, liveSub)),
        h("span", { className: "dyw-pill-live" }, liveStep || (liveGuard ? "保持前台" : statusLabel(live.status))),
        live.stoppable && h("button", { type: "button", className: "dyw-dock-btn dyw-dock-stop", onClick: () => void service?.()?.stopActivity?.({ id: live.id, sessionId }) }, "停止")),
      h(LedProgressRail, { status: live.status || "running", pct: livePct, count: 16 }));
    })(),
    ["tabs", "apps"].includes(view) && h("div", { className: "dyw-search" }, h(BrowserGlyph, { kind: "search", size: 15 }),
      h("input", { type: "search", onKeyDown: navigateResults, placeholder: view === "tabs" ? "搜索标题、网址或浏览器" : "搜索应用或窗口", "aria-label": "搜索", value: query, onChange: event => setQuery(event.target.value) })),
    h("p", { role: "status", className: "dyw-muted dyw-status" }, busy ? "正在载入…" : notice || (!sessionId && ["tabs", "apps"].includes(view) ? "打开聊天会话后可加入草稿。" : "")),
    view === "tabs" && h("p", { className: "dyw-muted" }, "↑↓ 选页，回车加入草稿，Esc 返回搜索。手动引用发送后生效。"),
    h("div", { id: `${panelId}-content`, role: "tabpanel", "aria-labelledby": `${panelId}-${view}`, "aria-busy": busy },
    view === "guide" ? h(BrowserGuide) : view === "settings" ? h(BrowserSettings, { preferences, dockPreferences }) : view === "logs" ? logs && h("div", null,
      h("div", { className: "dyw-log-header" },
        h("label", { className: "dyw-switch-row" },
          h("span", { className: "dyw-switch-copy" },
            h("strong", null, "记录诊断日志"),
            h("small", { title: "仅保存在本机内存，不自动加入聊天" },
              `错误 ${logSummary.error} · 警告 ${logSummary.warn} · 正常 ${logSummary.info}（共 ${logs.events.length}/${logs.capacity}）· 主机 ${logs.version}`)),
          h("input", { type: "checkbox", role: "switch", className: "dyw-switch", checked: logs.enabled, onChange: event => void updateLogs({ enabled: event.target.checked }) })),
        h("div", { className: "dyw-settings-divider" }),
        h("label", { className: "dyw-switch-row" },
          h("span", { className: "dyw-switch-copy" },
            h("strong", null, "记录正常日志"),
            h("small", null, logs.recordInfo
              ? "已开启 · 同时记录正常调用与链路阶段"
              : `默认关闭 · 仅记录错误与警告便于分析${logSummary.droppedInfo > 0 ? `（已跳过 ${logSummary.droppedInfo} 条正常事件）` : ""}`)),
          h("input", { type: "checkbox", role: "switch", className: "dyw-switch", checked: Boolean(logs.recordInfo), disabled: !logs.enabled,
            onChange: event => void updateLogs({ recordInfo: event.target.checked }) }))),
      logs.extensions?.length > 0 && h("p", { className: "dyw-muted" }, logs.extensions.map(extension => `${extension.browser} 扩展 ${extension.version || "未知"}`).join(" · ")),
      ...((logs.extensions || []).filter(extension => extension.compatibilityWarning).map((extension, index) => h("p", { key: index, role: "status", className: "dyw-muted" }, `${extension.browser}：${extension.compatibilityWarning}`))),
      h("div", { className: "dyw-log-filters", role: "group", "aria-label": "日志级别筛选" },
        ...[["all", `全部 ${logSummary.total}`], ["error", `错误 ${logSummary.error}`], ["warn", `警告 ${logSummary.warn}`], ["info", `正常 ${logSummary.info}`]].map(([key, text]) =>
          h("button", { key, type: "button", className: "dyw-log-filter", "data-level": key, "aria-pressed": logLevel === key,
            onClick: () => setLogLevel(key) }, text))),
      Object.keys(logSummary.byCode || {}).length > 0 && h("div", { className: "dyw-log-codes", "aria-label": "错误与警告分类统计" },
        ...Object.entries(logSummary.byCode).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([code, count]) =>
          h("span", { key: code, className: "dyw-log-code-chip" }, `${code} ×${count}`))),
      h("div", { className: "dyw-actions" },
        h("button", { type: "button", disabled: !sessionId || !filteredLogEvents.length, onClick: () => {
          const payload = { ...logs, filter: logLevel, events: filteredLogEvents };
          const text = `<doyourweb_log>\n${JSON.stringify(payload, null, 2)}\n</doyourweb_log>`;
          const label = logLevel === "error" ? "错误日志" : logLevel === "warn" ? "警告日志" : logLevel === "info" ? "正常日志" : "诊断日志";
          setNotice(insertDraftReference(conversation, sessionId, { source: "doyourweb-context", ref: text, label, appearance: "file", clipboardText: text }) ? `${label}已加入当前草稿` : "当前草稿暂不可写入，请稍后再试。");
        } }, logLevel === "all" ? "引用到草稿" : `引用${levelLabel(logLevel)}到草稿`)),
      h("details", { className: "dyw-log-menu" }, h("summary", null, "日志管理"),
        h("div", { className: "dyw-actions" },
          h("button", { type: "button", onClick: exportLogs }, logLevel === "all" ? "导出全部" : `导出${levelLabel(logLevel)}`),
          h("button", { type: "button", onClick: () => void updateLogs({ clear: true }), disabled: !logs.events.length }, "清空"))),
      !filteredLogEvents.length && h("div", { className: "dyw-empty" },
        h("strong", null, logs.events.length ? `暂无${levelLabel(logLevel)}记录` : "暂无错误或警告记录"),
        h("p", null, !logs.enabled ? "开启「记录诊断日志」后，再使用浏览器或应用功能。"
          : logLevel === "info" && !logs.recordInfo ? "当前已关闭「记录正常日志」，开启上方开关即可记录正常流水。"
          : "系统运行正常；出现错误、超时或警告时会自动记录在这里便于分析。")),
      ...filteredLogEvents.slice().reverse().map((event, index) => {
        const lv = event.level || (event.code ? "error" : "info");
        return h("details", { className: "dyw-event", "data-level": lv, key: `${event.correlationId}-${event.phase}-${index}` },
          h("summary", null,
            h("span", { className: "dyw-event-head" },
              h("span", { className: "dyw-log-badge", "data-level": lv }, levelLabel(lv)),
              event.source && h("span", { className: "dyw-log-source" }, sourceLabel(event.source)),
              h("span", null, `${event.method} · ${event.code || event.phase}`)),
            h("small", null, `${event.time.slice(11, 19)} · ${event.elapsedMs} ms · ${event.correlationId}`)),
          h("pre", null, JSON.stringify(event, null, 2)));
      }))
      : h("div", null, !busy && !!items.length && h("p", { className: "dyw-count dyw-muted" }, `${items.length} 个${view === "tabs" ? "网页" : "应用"}`),
        h("ul", { className: "dyw-list" }, ...items.map(item => {
          const title = item.comment || (view === "tabs" ? item.title || item.url : item.displayName || item.product || item.name);
          const authorized = sessionId ? item.authorized : undefined;
          const activeItem = liveActivity.find(entry => entry.targetRef === item.ref);
          const url = view === "tabs" ? new URL(item.url) : null;
          const subtitle = url ? `${url.protocol === "file:" ? "本地 HTML" : url.hostname} · ${item.browser}${authorized === false ? " · 未授权" : authorized === undefined ? " · 状态未知" : ""}${item.discarded || item.frozen || item.status === "unloaded" ? " · 休眠，打开后可用" : ""}` : item.title;
          return h("li", { key: item.ref }, h("button", { type: "button", className: "dyw-object", title: `${title}\n${url ? url.host + url.pathname : subtitle || ""}\n加入草稿`, disabled: !sessionId, onKeyDown: navigateResults, onClick: () => pick(item) },
            h(ObjectIcon, { src: view === "tabs" ? item.favicon : item.icon, app: view === "apps" }),
            h("span", null,
              h("span", { className: "dyw-object-head" }, h("strong", null, title), activeItem ? h("span", { className: "dyw-pill-live", title: activeItem.action }, "操控中") : view === "tabs" && authorized === true && h("span", { className: "dyw-pill-auth" }, "已授权")),
              h("small", null, activeItem ? activeItem.action : subtitle)),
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
    const style = document.createElement("style"); style.textContent = `${browserStyles}\n${activityDockStyles}`; document.head.appendChild(style);
    scope.effect(() => () => style.remove());
    const service = () => ctx.get("remote.browserTabs");
    const dockPreferences = createDockPreferences();
    const settingsJumpListeners = new Set();
    let pendingSettingsTab = false;
    const onRequestSettings = listener => {
      settingsJumpListeners.add(listener);
      if (pendingSettingsTab) {
        pendingSettingsTab = false;
        listener();
      }
      return () => settingsJumpListeners.delete(listener);
    };
    const openPanel = panelId => {
      const current = Object.values(scope.sessions.list.getSnapshot().byId).find(session => (session.retainedBy?.mainView ?? 0) > 0);
      if (current) scope.sidebarRight.openTab(panelId);
      else scope.layout.selectPanel(panelId);
    };
    const openDockSettings = () => {
      if (settingsJumpListeners.size > 0) {
        for (const listener of settingsJumpListeners) listener();
      } else {
        pendingSettingsTab = true;
      }
      openPanel(id);
    };
    scope.slots.inject("conversation.input.dock", () => scope.slots.register({
      name: "conversation.input.dock", id: "doyourweb-activity", order: 10,
      inject: sessionId => ({ sessionId, service, dockPreferences, onOpenSettings: openDockSettings }),
    }, ActivityDock));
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
      inject: sessionId => ({ sessionId, service, watchTabs, preferences, dockPreferences, onRequestSettings, conversation: scope.get("conversation") }) }, BrowserPanel));
    scope.slots.inject("sidebar.right.pane.tab.title", () => scope.slots.register({ name: "sidebar.right.pane.tab.title", key: id }, () => h("span", null, "浏览器")));
    scope.effect(() => scope.sidebarRightTabs.register({ id: applicationsId, kind: applicationsId, priority: "extension", title: () => "使用程序",
      guide: [{ id: "open", order: 26, title: () => "使用程序 · DoYourWeb", description: () => "应用引用与会话授权", icon: props => h(BrowserGlyph, props) }] }));
    scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register({ name: "sidebar.right.pane.tab", key: applicationsId,
      inject: sessionId => ({ sessionId, service, watchTabs, preferences, dockPreferences, onRequestSettings, initialView: "apps", panelId: applicationsId, conversation: scope.get("conversation") }) }, BrowserPanel));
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
      return current ? null : h(BrowserPanel, { service, watchTabs, preferences, dockPreferences, onRequestSettings, initialView, panelId, conversation: scope.get("conversation") });
    }
    scope.slots.inject("main", () => scope.slots.register({ name: "main", key: id }, LaunchPanel));
    scope.slots.inject("main", () => scope.slots.register({ name: "main", key: applicationsId,
      inject: () => ({ initialView: "apps", panelId: applicationsId }) }, LaunchPanel));
  });
}
