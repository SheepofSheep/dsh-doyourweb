import { createElement as h, useEffect, useState } from "react";
import { BRAND_BLUE_PATH, BRAND_WHITE_PATH } from "./brand.js";
import {
  channelLabel,
  isActiveForegroundGuard,
  resolveActivityProgress,
  resolveMatrixPattern,
  statusLabel,
} from "./activity-model.js";

export const DOCK_SETTINGS_KEY = "dsh-doyourweb:activity-dock";
export const DOCK_STYLES = ["glass", "minimal", "pill"];
export const DOCK_ICON_MODES = ["auto", "brand", "radar", "spark", "terminal", "emoji", "image"];

export const DEFAULT_DOCK_SETTINGS = Object.freeze({
  enabled: true,
  alwaysVisible: true,
  style: "glass",
  iconMode: "auto",
  customIconText: "⚡",
  customIconImage: "",
});

const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const LED_COUNT = 24;
const MATRIX_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export function sanitizeDockSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const enabled = typeof src.enabled === "boolean" ? src.enabled : DEFAULT_DOCK_SETTINGS.enabled;
  const alwaysVisible = typeof src.alwaysVisible === "boolean" ? src.alwaysVisible : DEFAULT_DOCK_SETTINGS.alwaysVisible;
  const style = DOCK_STYLES.includes(src.style) ? src.style : DEFAULT_DOCK_SETTINGS.style;
  const iconMode = DOCK_ICON_MODES.includes(src.iconMode) ? src.iconMode : DEFAULT_DOCK_SETTINGS.iconMode;
  const textChars = typeof src.customIconText === "string"
    ? Array.from(src.customIconText.trim()).slice(0, 2).join("")
    : "";
  const customIconText = textChars || DEFAULT_DOCK_SETTINGS.customIconText;
  const rawImg = typeof src.customIconImage === "string" ? src.customIconImage.trim() : "";
  const customIconImage = rawImg.length <= 48000 && SAFE_DATA_IMAGE_RE.test(rawImg) ? rawImg : "";
  return { enabled, alwaysVisible, style, iconMode, customIconText, customIconImage };
}

export function createDockPreferences(storage) {
  const getStorage = () => storage || globalThis.window?.localStorage;
  let current = { ...DEFAULT_DOCK_SETTINGS };
  try {
    const raw = getStorage()?.getItem?.(DOCK_SETTINGS_KEY);
    if (raw) current = sanitizeDockSettings(JSON.parse(raw));
  } catch {}

  const listeners = new Set();
  const notify = () => { for (const fn of listeners) fn(); };

  const onStorage = event => {
    if (event?.key && event.key !== DOCK_SETTINGS_KEY) return;
    try {
      const raw = getStorage()?.getItem?.(DOCK_SETTINGS_KEY);
      current = raw ? sanitizeDockSettings(JSON.parse(raw)) : { ...DEFAULT_DOCK_SETTINGS };
      notify();
    } catch {}
  };
  let storageBound = false;
  const bindStorage = () => {
    if (storageBound || storage || typeof globalThis.window?.addEventListener !== "function") return;
    storageBound = true;
    globalThis.window.addEventListener("storage", onStorage);
  };

  return {
    get: () => current,
    subscribe(listener) {
      bindStorage();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && storageBound) {
          storageBound = false;
          globalThis.window?.removeEventListener?.("storage", onStorage);
        }
      };
    },
    save(partial) {
      const next = sanitizeDockSettings({ ...current, ...(partial || {}) });
      try {
        getStorage()?.setItem?.(DOCK_SETTINGS_KEY, JSON.stringify(next));
      } catch {
        return false;
      }
      current = next;
      notify();
      return true;
    },
    reset() {
      return this.save({ ...DEFAULT_DOCK_SETTINGS });
    },
  };
}

export const activityDockStyles = `
.dyw-dock{
  --dyw-ink:var(--dsw-alias-label-primary,#14171f);
  --dyw-muted:var(--dsw-alias-label-secondary,#525b6c);
  --dyw-subtle:var(--dsw-alias-label-tertiary,#747e92);
  --dyw-ground:var(--dsw-specific-menu,var(--dsw-alias-bg-base,#ffffff));
  --dyw-surface-2:var(--dsw-alias-interactive-bg-hover,#f4f7fc);
  --dyw-line:var(--dsw-alias-border-l1,var(--dsw-alias-border-l3,#dfe5f0));
  --dyw-accent:var(--dsw-alias-button-info-fill,#325fc2);
  --dyw-accent-bright:#5b82ff;
  --dyw-accent-soft:#ebf1fe;
  --dyw-idle:#68748a;
  --dyw-idle-soft:#eef2f7;
  --dyw-positive:#18794e;
  --dyw-positive-soft:#e6f6ee;
  --dyw-warning:#a45e0f;
  --dyw-warning-soft:#fef4e6;
  --dyw-error:var(--dsw-alias-state-error-primary,#c62a3c);
  --dyw-error-soft:#fdecef;
  --dyw-focus:var(--dsw-focus-ring-color,#4d6bfe);
  --dyw-specular:rgba(255,255,255,.82);
  --dyw-shadow:0 6px 22px rgba(15,23,42,.07),0 1px 2px rgba(15,23,42,.04);
  --dyw-ease:cubic-bezier(.22,1,.36,1);
  --dyw-spring:cubic-bezier(.34,1.38,.64,1);
  --dyw-state:var(--dyw-accent);
  --dyw-state-bright:var(--dyw-accent-bright);
  --dyw-state-soft:var(--dyw-accent-soft);
  color-scheme:light dark;
  position:relative;
  display:block;
  box-sizing:border-box;
  interpolate-size:allow-keywords;
  width:calc(100% - var(--dsh-composer-side-clearance,0px) * 2 - var(--dsh-composer-dock-inset,0px) * 4);
  max-width:calc(var(--dsh-composer-card-max-width,760px) - var(--dsh-composer-dock-inset,0px) * 4);
  margin:0 auto 8px;
  border-radius:var(--dsw-radius-lg,15px);
  background:linear-gradient(180deg,color-mix(in oklab,var(--dyw-ground) 97%,#fff),color-mix(in oklab,var(--dyw-ground) 92%,var(--dyw-surface-2)));
  backdrop-filter:var(--dsw-menu-backdrop-filter,blur(16px) saturate(150%));
  -webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(16px) saturate(150%));
  box-shadow:inset 0 1px 0 var(--dyw-specular),var(--dyw-shadow);
  border:1px solid color-mix(in oklab,var(--dyw-state) 26%,var(--dyw-line));
  color:var(--dyw-ink);
  font-family:var(--ds-font-family,"Segoe UI"),"Microsoft YaHei UI","Microsoft YaHei","Noto Sans CJK SC",sans-serif;
  font-size:13px;
  line-height:1.42;
  font-variant-numeric:tabular-nums;
  overflow:hidden;
  flex:none;
  opacity:1;
  translate:0 0;
  scale:1;
  transition:
    display 220ms var(--dyw-ease),
    opacity 220ms var(--dyw-ease),
    translate 260ms var(--dyw-ease),
    scale 260ms var(--dyw-ease),
    border-color 240ms var(--dyw-ease),
    border-radius 240ms var(--dyw-ease),
    max-width 240ms var(--dyw-ease),
    box-shadow 240ms var(--dyw-ease),
    background 240ms var(--dyw-ease);
  transition-behavior:allow-discrete;
}
@starting-style{
  .dyw-dock{opacity:0;translate:0 8px;scale:.985}
}
.dyw-dock[hidden]{display:none;opacity:0;translate:0 8px;scale:.985}
.dyw-dock *{box-sizing:border-box}

.dyw-sr-only{
  position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;
  clip-path:inset(50%);white-space:nowrap;border:0;
}

.dyw-dock[data-status=idle]{
  --dyw-state:var(--dyw-idle);--dyw-state-bright:var(--dyw-positive);--dyw-state-soft:var(--dyw-idle-soft);
  border-color:color-mix(in oklab,var(--dyw-line) 96%,transparent);
  box-shadow:inset 0 1px 0 var(--dyw-specular),0 2px 10px rgba(15,23,42,.04);
}
.dyw-dock[data-status=running]{
  --dyw-state:var(--dyw-accent);--dyw-state-bright:var(--dyw-accent-bright);--dyw-state-soft:var(--dyw-accent-soft);
  border-color:color-mix(in oklab,var(--dyw-accent) 32%,var(--dyw-line));
}
.dyw-dock[data-status=waiting],
.dyw-dock[data-guard=true]{
  --dyw-state:var(--dyw-warning);--dyw-state-bright:#f4c97a;--dyw-state-soft:var(--dyw-warning-soft);
  border-color:color-mix(in oklab,var(--dyw-warning) 44%,var(--dyw-line));
  background:linear-gradient(90deg,color-mix(in oklab,var(--dyw-warning-soft) 72%,var(--dyw-ground)),var(--dyw-ground) 64%);
}
.dyw-dock[data-status=completed]{
  --dyw-state:var(--dyw-positive);--dyw-state-bright:#8ee0b4;--dyw-state-soft:var(--dyw-positive-soft);
  border-color:color-mix(in oklab,var(--dyw-positive) 30%,var(--dyw-line));
}
.dyw-dock[data-status=failed],.dyw-dock[data-status=cancelled]{
  --dyw-state:var(--dyw-error);--dyw-state-bright:#ff9aa6;--dyw-state-soft:var(--dyw-error-soft);
  border-color:color-mix(in oklab,var(--dyw-error) 36%,var(--dyw-line));
}

/* Style variant: Minimal */
.dyw-dock[data-variant=minimal]{
  border-radius:11px;
  background:var(--dyw-ground);
  backdrop-filter:none;-webkit-backdrop-filter:none;
  box-shadow:none;
}
.dyw-dock[data-variant=minimal][data-status=running]{box-shadow:inset 3px 0 0 var(--dyw-state)}
.dyw-dock[data-variant=minimal][data-status=waiting],
.dyw-dock[data-variant=minimal][data-guard=true]{box-shadow:inset 3px 0 0 var(--dyw-warning)}
.dyw-dock[data-variant=minimal] .dyw-dock-bar{padding:7px 11px}

/* Style variant: Pill */
.dyw-dock[data-variant=pill]{
  border-radius:999px;
  max-width:min(calc(var(--dsh-composer-card-max-width,760px) - var(--dsh-composer-dock-inset,0px) * 4),620px);
  box-shadow:inset 0 1px 0 var(--dyw-specular),0 10px 28px rgba(15,23,42,.10),0 1px 4px rgba(15,23,42,.05);
}
.dyw-dock[data-variant=pill][data-expanded=true]{border-radius:18px}
.dyw-dock[data-variant=pill] .dyw-led-rail{padding:0 18px 6px}

.dyw-dock-bar{
  position:relative;display:flex;align-items:center;gap:11px;
  padding:8px 11px 9px;min-height:46px;
}
.dyw-dock[data-status=idle] .dyw-dock-bar{
  min-height:38px;padding:5px 10px;gap:9px;
}

/* 3x3 Dot-Matrix Instrument Emblem */
.dyw-dock-emblem{
  position:relative;width:30px;height:30px;flex:none;border-radius:9px;
  display:grid;place-items:center;
  background:color-mix(in oklab,var(--dyw-ink) 4%,var(--dyw-ground));
  border:1px solid color-mix(in oklab,var(--dyw-state) 30%,var(--dyw-line));
  color:var(--dyw-state);
  transition:border-color 220ms var(--dyw-ease),background-color 220ms var(--dyw-ease);
}
.dyw-dock[data-status=idle] .dyw-dock-emblem{
  width:26px;height:26px;border-radius:8px;
  border-color:color-mix(in oklab,var(--dyw-line) 96%,transparent);
}
.dyw-dock-emblem-img{width:22px;height:22px;border-radius:6px;object-fit:cover;display:block}
.dyw-dock-emblem-text{font-size:13px;line-height:1;font-weight:700;user-select:none}

.dyw-dm-grid{
  width:19px;height:19px;display:grid;grid-template-columns:repeat(3,1fr);gap:2.5px;place-items:center;
}
.dyw-dock[data-status=idle] .dyw-dm-grid{width:16px;height:16px;gap:2px}
.dyw-dm-dot{
  width:4.2px;height:4.2px;border-radius:50%;
  background:color-mix(in oklab,var(--dyw-subtle) 28%,transparent);
  transition:background-color 180ms var(--dyw-ease),box-shadow 180ms var(--dyw-ease),opacity 180ms var(--dyw-ease);
}
.dyw-dock[data-status=idle] .dyw-dm-dot{width:3.5px;height:3.5px}

/* Static Dot-Matrix Glyphs (reduced-motion safe & terminal states) */
.dyw-dm-grid[data-pattern=idle] .dyw-dm-dot:nth-child(5){
  background:var(--dyw-positive);
  box-shadow:0 0 5px color-mix(in oklab,var(--dyw-positive) 55%,transparent);
}
.dyw-dm-grid[data-pattern=idle] .dyw-dm-dot:is(:nth-child(2),:nth-child(4),:nth-child(6),:nth-child(8)){
  background:color-mix(in oklab,var(--dyw-positive) 32%,transparent);
}
.dyw-dm-grid[data-pattern=completed] .dyw-dm-dot:is(:nth-child(3),:nth-child(4),:nth-child(6),:nth-child(8)){
  background:var(--dyw-positive);
  box-shadow:0 0 5px color-mix(in oklab,var(--dyw-positive) 50%,transparent);
}
.dyw-dm-grid[data-pattern=failed] .dyw-dm-dot:is(:nth-child(1),:nth-child(3),:nth-child(5),:nth-child(7),:nth-child(9)){
  background:var(--dyw-error);
  box-shadow:0 0 5px color-mix(in oklab,var(--dyw-error) 45%,transparent);
}
.dyw-dm-grid[data-pattern=waiting] .dyw-dm-dot:is(:nth-child(2),:nth-child(5),:nth-child(8)){
  background:var(--dyw-warning);
  box-shadow:0 0 6px color-mix(in oklab,var(--dyw-warning) 55%,transparent);
}
.dyw-dm-grid[data-pattern=pulse] .dyw-dm-dot:nth-child(5),
.dyw-dm-grid[data-pattern=scan] .dyw-dm-dot:is(:nth-child(2),:nth-child(5),:nth-child(8)),
.dyw-dm-grid[data-pattern=flow] .dyw-dm-dot:is(:nth-child(1),:nth-child(5),:nth-child(9)){
  background:var(--dyw-state);
  box-shadow:0 0 6px color-mix(in oklab,var(--dyw-state) 55%,transparent);
}

/* Action-First Typography */
.dyw-dock-summary{
  min-width:0;flex:1;display:grid;gap:1px;overflow:hidden;
  background:none;border:0;padding:0;color:inherit;font:inherit;text-align:left;cursor:pointer;
}
.dyw-dock-head{display:flex;align-items:center;gap:6px;min-width:0}
.dyw-dock-action{
  font-size:13.5px;font-weight:650;letter-spacing:-.01em;color:var(--dyw-ink);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:0 1 auto;min-width:0;
}
.dyw-dock[data-status=idle] .dyw-dock-action{font-size:12.5px;font-weight:600;color:var(--dyw-muted)}
.dyw-dock-flag{
  flex:none;display:inline-flex;align-items:center;gap:3px;padding:1px 6px;
  border-radius:6px;font-size:10.5px;font-weight:650;line-height:1.4;
  background:var(--dyw-state-soft);color:var(--dyw-state);white-space:nowrap;
}
.dyw-dock-sub{display:flex;align-items:center;gap:6px;min-width:0;font-size:11.5px;color:var(--dyw-muted)}
.dyw-dock-target{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:0 1 auto}
.dyw-dock-meta-inline{color:var(--dyw-subtle);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}

.dyw-dock-right{display:flex;align-items:center;gap:6px;flex:none}
.dyw-dock-step{
  font-size:11.5px;font-weight:650;color:var(--dyw-ink);white-space:nowrap;
  padding:2px 7px;border-radius:7px;background:var(--dyw-surface-2);
  border:1px solid color-mix(in oklab,var(--dyw-line) 85%,transparent);
  font-family:var(--ds-font-family-code,ui-monospace),monospace;
}
.dyw-dock-time{
  font-size:11px;color:var(--dyw-subtle);white-space:nowrap;
  font-family:var(--ds-font-family-code,ui-monospace),monospace;
}

.dyw-dock-controls{display:flex;align-items:center;gap:5px;flex:none}
.dyw-dock-btn{
  display:inline-flex;align-items:center;justify-content:center;gap:4px;
  min-height:26px;padding:2px 9px;border-radius:999px;border:1px solid var(--dyw-line);
  background:var(--dyw-ground);
  color:var(--dyw-muted);font:inherit;font-size:11.5px;font-weight:550;
  cursor:pointer;white-space:nowrap;
  transition:background-color 150ms var(--dyw-ease),color 150ms var(--dyw-ease),border-color 150ms var(--dyw-ease),scale 160ms var(--dyw-spring);
}
.dyw-dock-btn:hover:not(:disabled){background:var(--dyw-surface-2);color:var(--dyw-ink);border-color:color-mix(in oklab,var(--dyw-state) 30%,var(--dyw-line))}
.dyw-dock-btn:active:not(:disabled){scale:.95}
.dyw-dock-btn:disabled{opacity:.48;cursor:default}
.dyw-dock-btn:focus-visible,.dyw-dock-summary:focus-visible{outline:2px solid var(--dyw-focus);outline-offset:2px;border-radius:8px}
.dyw-dock-stop{
  border-color:color-mix(in oklab,var(--dyw-error) 36%,transparent);
  background:var(--dyw-error-soft);
  color:var(--dyw-error);font-weight:650;
}
.dyw-dock-stop:hover:not(:disabled){
  background:color-mix(in oklab,var(--dyw-error) 16%,var(--dyw-ground));
  border-color:color-mix(in oklab,var(--dyw-error) 52%,transparent);color:var(--dyw-error);
}
.dyw-dock-icon-btn{width:26px;padding:0;border-color:transparent;background:transparent}
.dyw-dock-icon-btn:hover:not(:disabled){background:var(--dyw-surface-2);border-color:transparent}
.dyw-dock-chevron{transition:rotate 240ms var(--dyw-ease)}
.dyw-dock[data-expanded=true] .dyw-dock-chevron{rotate:180deg}

/* 24-LED Micro Dot-Matrix Progress Rail */
.dyw-led-rail{
  display:flex;align-items:center;gap:3px;
  padding:0 11px 7px;
  width:100%;
}
.dyw-dock[data-status=idle] .dyw-led-rail{display:none}
.dyw-led{
  flex:1;height:3.5px;border-radius:999px;
  background:color-mix(in oklab,var(--dyw-subtle) 18%,transparent);
  transition:background-color 200ms var(--dyw-ease),box-shadow 200ms var(--dyw-ease);
}
.dyw-led[data-st=lit]{background:var(--dyw-state)}
.dyw-led[data-st=head]{
  background:var(--dyw-state-bright);
  box-shadow:0 0 7px color-mix(in oklab,var(--dyw-state) 65%,transparent);
}
.dyw-led[data-st=done]{background:var(--dyw-positive)}
.dyw-led[data-st=err]{background:var(--dyw-error)}

/* Expandable Steps Timeline */
.dyw-dock-body-wrap{
  block-size:0;overflow:hidden;opacity:0;
  transition:block-size 260ms var(--dyw-ease),opacity 200ms var(--dyw-ease);
}
.dyw-dock[data-expanded=true] .dyw-dock-body-wrap{block-size:auto;opacity:1}
.dyw-dock-body{
  border-top:1px solid var(--dyw-line);
  padding:9px 12px 11px;
  background:color-mix(in oklab,var(--dyw-surface-2) 50%,transparent);
  display:grid;gap:8px;
  max-height:220px;overflow-y:auto;
  scrollbar-color:var(--dyw-subtle) transparent;
}
.dyw-dock-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--dyw-subtle)}
.dyw-dock-meta-left{display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden}
.dyw-dock-tool-chip{
  flex:none;padding:1px 6px;border-radius:6px;background:var(--dyw-surface-2);border:1px solid var(--dyw-line);
  font:500 11px/1.4 var(--ds-font-family-code,ui-monospace),monospace;color:var(--dyw-muted);
}
.dyw-dock-meta span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

.dyw-dock-steps{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.dyw-dock-step-row{
  position:relative;display:flex;align-items:center;gap:9px;min-width:0;
  padding:4px 8px 4px 6px;border-radius:8px;font-size:12px;
}
.dyw-dock-step-row[data-status=running]{background:color-mix(in oklab,var(--dyw-accent-soft) 72%,transparent)}
.dyw-dock-step-node{
  position:relative;z-index:1;width:15px;height:15px;border-radius:50%;flex:none;
  display:grid;place-items:center;background:var(--dyw-ground);
  border:1.5px solid color-mix(in oklab,var(--dyw-subtle) 45%,transparent);color:var(--dyw-subtle);
}
.dyw-dock-step-row:not(:last-child)::after{
  content:"";position:absolute;left:13px;top:20px;bottom:-6px;width:1.5px;
  background:color-mix(in oklab,var(--dyw-line) 95%,transparent);
}
.dyw-dock-step-row[data-status=completed]:not(:last-child)::after{background:color-mix(in oklab,var(--dyw-positive) 38%,transparent)}
.dyw-dock-step-row[data-status=running] .dyw-dock-step-node{border-color:var(--dyw-accent);background:var(--dyw-accent-soft);color:var(--dyw-accent)}
.dyw-dock-step-row[data-status=completed] .dyw-dock-step-node{border-color:var(--dyw-positive);background:var(--dyw-positive-soft);color:var(--dyw-positive)}
.dyw-dock-step-row[data-status=failed] .dyw-dock-step-node,.dyw-dock-step-row[data-status=cancelled] .dyw-dock-step-node{border-color:var(--dyw-error);background:var(--dyw-error-soft);color:var(--dyw-error)}
.dyw-dock-step-label{color:var(--dyw-ink);font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:0 1 auto;min-width:0}
.dyw-dock-step-row[data-status=running] .dyw-dock-step-label{font-weight:600}
.dyw-dock-step-detail{color:var(--dyw-subtle);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
.dyw-dock-step-dur{
  color:var(--dyw-subtle);font-size:10.5px;flex:none;margin-left:auto;
  font-family:var(--ds-font-family-code,ui-monospace),monospace;
}

.dyw-dock-recent{padding-top:7px;border-top:1px dashed var(--dyw-line);display:grid;gap:3px}
.dyw-dock-recent:first-child{padding-top:0;border-top:0}
.dyw-dock-recent-title{font-size:11px;color:var(--dyw-subtle);font-weight:600;letter-spacing:.02em}
.dyw-dock-recent-row{display:flex;align-items:center;gap:8px;padding:2px 6px;font-size:12px;color:var(--dyw-muted)}
.dyw-dock-recent-dot{width:6px;height:6px;border-radius:50%;flex:none;background:var(--dyw-subtle)}
.dyw-dock-recent-row[data-status=completed] .dyw-dock-recent-dot{background:var(--dyw-positive)}
.dyw-dock-recent-row[data-status=running] .dyw-dock-recent-dot{background:var(--dyw-accent)}
.dyw-dock-recent-row[data-status=failed] .dyw-dock-recent-dot,.dyw-dock-recent-row[data-status=cancelled] .dyw-dock-recent-dot{background:var(--dyw-error)}

/* Sidebar live banner (shared Dot-Matrix style) */
.dyw-live-banner{
  position:relative;display:grid;gap:7px;padding:9px 11px 8px;margin-bottom:10px;
  border-radius:13px;
  --dyw-state:var(--dyw-accent,#325fc2);--dyw-state-bright:#5b82ff;--dyw-state-soft:#ebf1fe;
  --dyw-ink:var(--dsw-alias-label-primary,#14171f);--dyw-muted:var(--dsw-alias-label-secondary,#525b6c);
  --dyw-subtle:var(--dsw-alias-label-tertiary,#747e92);--dyw-ground:var(--dsw-alias-bg-base,#ffffff);
  --dyw-line:var(--dsw-alias-border-l1,#dfe5f0);--dyw-positive:#18794e;--dyw-warning:#a45e0f;--dyw-error:#c62a3c;
  background:color-mix(in oklab,var(--dyw-state-soft) 65%,var(--dyw-ground));
  border:1px solid color-mix(in oklab,var(--dyw-state) 34%,var(--dyw-line));
  font-size:12.5px;color:var(--dyw-ink);overflow:hidden;
}
.dyw-live-banner[data-status=waiting],
.dyw-live-banner[data-guard=true]{
  --dyw-state:var(--dyw-warning);--dyw-state-bright:#f4c97a;--dyw-state-soft:#fef4e6;
}
.dyw-live-banner-row{display:flex;align-items:center;gap:9px;min-width:0}
.dyw-live-banner-copy{min-width:0;flex:1;display:grid;gap:1px}
.dyw-live-banner-copy strong{font-size:12.5px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dyw-live-banner-copy small{font-size:11px;color:var(--dyw-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dyw-live-banner .dyw-led-rail{padding:0}
.dyw-pill-live{
  flex:none;display:inline-flex;align-items:center;gap:4px;font-size:10.5px;line-height:1.2;
  padding:2px 7px;border-radius:6px;background:var(--dyw-state-soft);color:var(--dyw-state);font-weight:650;
}

@media(prefers-reduced-motion:no-preference){
  .dyw-dm-grid[data-pattern=scan] .dyw-dm-dot:is(:nth-child(1),:nth-child(4),:nth-child(7)){animation:dyw-dm-lit 1.2s ease-in-out -.9s infinite}
  .dyw-dm-grid[data-pattern=scan] .dyw-dm-dot:is(:nth-child(2),:nth-child(5),:nth-child(8)){animation:dyw-dm-lit 1.2s ease-in-out -.7s infinite}
  .dyw-dm-grid[data-pattern=scan] .dyw-dm-dot:is(:nth-child(3),:nth-child(6),:nth-child(9)){animation:dyw-dm-lit 1.2s ease-in-out -.5s infinite}

  .dyw-dm-grid[data-pattern=pulse] .dyw-dm-dot:nth-child(5){animation:dyw-dm-core 1.2s ease-in-out -.6s infinite}
  .dyw-dm-grid[data-pattern=pulse] .dyw-dm-dot:is(:nth-child(1),:nth-child(9)){animation:dyw-dm-lit 1.2s ease-in-out -.85s infinite}
  .dyw-dm-grid[data-pattern=pulse] .dyw-dm-dot:is(:nth-child(2),:nth-child(8)){animation:dyw-dm-lit 1.2s ease-in-out -.55s infinite}
  .dyw-dm-grid[data-pattern=pulse] .dyw-dm-dot:is(:nth-child(3),:nth-child(7)){animation:dyw-dm-lit 1.2s ease-in-out -.25s infinite}
  .dyw-dm-grid[data-pattern=pulse] .dyw-dm-dot:is(:nth-child(4),:nth-child(6)){animation:dyw-dm-lit 1.2s ease-in-out -1.15s infinite}

  .dyw-dm-grid[data-pattern=flow] .dyw-dm-dot:nth-child(1){animation:dyw-dm-lit 1.25s ease-in-out -1.0s infinite}
  .dyw-dm-grid[data-pattern=flow] .dyw-dm-dot:is(:nth-child(2),:nth-child(4)){animation:dyw-dm-lit 1.25s ease-in-out -.82s infinite}
  .dyw-dm-grid[data-pattern=flow] .dyw-dm-dot:is(:nth-child(3),:nth-child(5),:nth-child(7)){animation:dyw-dm-lit 1.25s ease-in-out -.64s infinite}
  .dyw-dm-grid[data-pattern=flow] .dyw-dm-dot:is(:nth-child(6),:nth-child(8)){animation:dyw-dm-lit 1.25s ease-in-out -.46s infinite}
  .dyw-dm-grid[data-pattern=flow] .dyw-dm-dot:nth-child(9){animation:dyw-dm-lit 1.25s ease-in-out -.28s infinite}

  .dyw-dm-grid[data-pattern=waiting] .dyw-dm-dot:is(:nth-child(2),:nth-child(5),:nth-child(8)){animation:dyw-dm-warn 1.1s ease-in-out -.55s infinite}

  .dyw-led-rail[data-indeterminate=true] .dyw-led{
    animation:dyw-led-scan 1.6s ease-in-out calc(-1.35s + var(--i,0) * 55ms) infinite;
  }

  @keyframes dyw-dm-lit{
    0%,100%{background:color-mix(in oklab,var(--dyw-subtle) 24%,transparent);box-shadow:none}
    35%{background:var(--dyw-state);box-shadow:0 0 6px color-mix(in oklab,var(--dyw-state) 58%,transparent)}
  }
  @keyframes dyw-dm-core{
    0%,100%{background:var(--dyw-state);box-shadow:0 0 4px color-mix(in oklab,var(--dyw-state) 40%,transparent)}
    50%{background:var(--dyw-state-bright);box-shadow:0 0 8px color-mix(in oklab,var(--dyw-state) 75%,transparent)}
  }
  @keyframes dyw-dm-warn{
    0%,100%{opacity:.45}
    50%{opacity:1;box-shadow:0 0 7px color-mix(in oklab,var(--dyw-warning) 70%,transparent)}
  }
  @keyframes dyw-led-scan{
    0%,55%,100%{background:color-mix(in oklab,var(--dyw-subtle) 18%,transparent);box-shadow:none}
    18%{background:var(--dyw-state-bright);box-shadow:0 0 7px color-mix(in oklab,var(--dyw-state) 65%,transparent)}
    32%{background:var(--dyw-state);box-shadow:none}
  }
}
@media(prefers-reduced-motion:reduce){
  .dyw-dock,.dyw-dock-body-wrap,.dyw-dock-btn,.dyw-dock-chevron{transition:none !important;translate:none;scale:none}
  .dyw-led-rail[data-indeterminate=true] .dyw-led{
    animation:dyw-led-scan 10s linear calc(var(--i,0) * 280ms) infinite;
  }
}
@media(max-width:520px){
  .dyw-dock-time{display:none}
  .dyw-dock-meta-inline{display:none}
}
@media(prefers-color-scheme:dark){
  .dyw-dock,.dyw-live-banner{
    --dyw-ink:var(--dsw-alias-label-primary,#eef1f7);
    --dyw-muted:var(--dsw-alias-label-secondary,#9ea8ba);
    --dyw-subtle:var(--dsw-alias-label-tertiary,#7c869b);
    --dyw-ground:var(--dsw-specific-menu,var(--dsw-alias-bg-base,#171a21));
    --dyw-surface-2:var(--dsw-alias-interactive-bg-hover,#212632);
    --dyw-line:var(--dsw-alias-border-l1,var(--dsw-alias-border-l3,#2e3545));
    --dyw-accent:var(--dsw-alias-button-info-fill,#6f98ee);
    --dyw-accent-bright:#9ab9ff;
    --dyw-accent-soft:#1d2b45;
    --dyw-idle:#8a96ad;
    --dyw-idle-soft:#242936;
    --dyw-positive:#68c493;
    --dyw-positive-soft:#162e23;
    --dyw-warning:#efb45e;
    --dyw-warning-soft:#312516;
    --dyw-error:var(--dsw-alias-state-error-primary,#ff8f9c);
    --dyw-error-soft:#351b22;
    --dyw-focus:var(--dsw-focus-ring-color,#9ab9ff);
    --dyw-specular:rgba(255,255,255,.06);
    --dyw-shadow:0 8px 26px rgba(0,0,0,.38),0 1px 3px rgba(0,0,0,.24);
  }
  .dyw-dock-emblem{background:rgba(255,255,255,.04)}
}
@media(forced-colors:active){
  .dyw-dock{border:1px solid CanvasText;box-shadow:none;background:Canvas;color:CanvasText}
  .dyw-dock-emblem,.dyw-dock-btn,.dyw-dock-step,.dyw-dock-flag{border:1px solid CanvasText}
  .dyw-led[data-st=lit],.dyw-led[data-st=head],.dyw-led[data-st=done]{forced-color-adjust:none;background:Highlight}
}
`;

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function DotMatrixEmblem({ pattern = "idle" }) {
  return h("span", { className: "dyw-dm-grid", "data-pattern": pattern, "aria-hidden": true },
    ...MATRIX_INDICES.map(idx => h("span", { key: idx, className: "dyw-dm-dot" })));
}

export function LedProgressRail({ status = "running", pct, count = LED_COUNT }) {
  if (status === "idle") return null;
  const isIndeterminate = (status === "running" || status === "waiting") && pct === undefined;
  const isFailed = status === "failed" || status === "cancelled";
  const litCount = status === "completed" ? count
    : pct !== undefined ? Math.max(pct > 0 ? 1 : 0, Math.round((pct / 100) * count)) : 0;

  return h("div", {
    className: "dyw-led-rail",
    "data-indeterminate": isIndeterminate ? "true" : undefined,
    "aria-hidden": true,
  }, ...Array.from({ length: count }, (_, idx) => {
    let st;
    if (status === "completed") st = "done";
    else if (isFailed) st = idx < Math.max(1, litCount) ? "err" : undefined;
    else if (!isIndeterminate && idx < litCount) st = idx === litCount - 1 ? "head" : "lit";
    return h("span", {
      key: idx,
      className: "dyw-led",
      "data-st": st,
      style: isIndeterminate ? { "--i": idx } : undefined,
    });
  }));
}

export function DockMiniIcon({ kind, size = 14, className }) {
  if (kind === "brand") {
    return h("svg", { width: size, height: size, viewBox: "0 0 100 100", fill: "none", "aria-hidden": true, className, style: { borderRadius: "4px", display: "block" } },
      h("rect", { width: 100, height: 100, rx: 23, fill: "#08090D" }),
      h("path", { fill: "#FFFFFF", d: BRAND_WHITE_PATH }),
      h("path", { fill: "#527DD3", d: BRAND_BLUE_PATH }));
  }
  const paths = {
    browser: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20",
    app: "M4 5h16v12H4zM8 21h8m-4-4v4",
    radar: "M12 2v4m0 12v4M2 12h4m12 0h4M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm0 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
    spark: "M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.5l-1.9-5.4L5 10.2l5.1-1.9L12 3Zm6.5 12.5.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z",
    terminal: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 5 3 2.5L8 15m5 0h3",
    settings: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm8.9 3.5-1.7-1a7.4 7.4 0 0 0-.5-1.3l.5-1.9-1.9-1.9-1.9.5c-.4-.2-.8-.4-1.3-.5L13 4.1h-2l-1 1.7c-.5.1-.9.3-1.3.5l-1.9-.5-1.9 1.9.5 1.9c-.2.4-.4.8-.5 1.3l-1.7 1v2l1.7 1c.1.5.3.9.5 1.3l-.5 1.9 1.9 1.9 1.9-.5c.4.2.8.4 1.3.5l1 1.7h2l1-1.7c.5-.1.9-.3 1.3-.5l1.9.5 1.9-1.9-.5-1.9c.2-.4.4-.8.5-1.3l1.7-1v-2Z",
    chevron: "m6 9 6 6 6-6",
    close: "m6 6 12 12M6 18 18 6",
    focus: "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
    stop: "M6.5 6.5h11v11h-11z",
    check: "m6 12.5 4 4 8-9",
    dot: "M12 12h.01",
  };
  return h("svg", {
    width: size, height: size, viewBox: "0 0 24 24", fill: kind === "stop" ? "currentColor" : "none",
    stroke: kind === "stop" ? "none" : "currentColor", strokeWidth: kind === "dot" ? 5 : 1.8, strokeLinecap: "round", strokeLinejoin: "round",
    "aria-hidden": true, className,
  }, h("path", { d: paths[kind] || paths.browser }));
}

export function DockEmblemGraphic({ settings, pattern = "idle", size = 15 }) {
  const mode = settings?.iconMode || "auto";
  if (mode === "image" && settings?.customIconImage) {
    return h("img", { src: settings.customIconImage, alt: "", className: "dyw-dock-emblem-img" });
  }
  if (mode === "emoji") {
    return h("span", { className: "dyw-dock-emblem-text" }, settings?.customIconText || "⚡");
  }
  if (mode === "brand") return h(DockMiniIcon, { kind: "brand", size: size + 2 });
  if (mode === "radar" || mode === "spark" || mode === "terminal") return h(DockMiniIcon, { kind: mode, size });
  return h(DotMatrixEmblem, { pattern });
}

export function ActivityDock({ service, sessionId, dockPreferences, onOpenSettings }) {
  const [settings, setSettings] = useState(() => dockPreferences?.get?.() || DEFAULT_DOCK_SETTINGS);
  const [state, setState] = useState({ active: [], recent: [], revision: 0 });
  const [expanded, setExpanded] = useState(false);
  const [dismissedId, setDismissedId] = useState("");
  const [stopping, setStopping] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [lastActiveRef] = useState(() => ({ current: 0 }));

  useEffect(() => {
    if (!dockPreferences?.subscribe) return;
    setSettings(dockPreferences.get());
    return dockPreferences.subscribe(() => setSettings(dockPreferences.get()));
  }, [dockPreferences]);

  const activeCount = state.active.length;

  useEffect(() => {
    if (!settings.enabled || !sessionId || typeof service?.()?.activity !== "function") return;
    let alive = true;
    const poll = async () => {
      if (!alive || globalThis.document?.hidden) return;
      try {
        const result = await service?.()?.activity?.({ sessionId });
        if (alive && result?.ok && result.value) {
          if (result.value.active?.length) lastActiveRef.current = Date.now();
          setState(result.value);
          setNow(Date.now());
        }
      } catch {}
    };
    void poll();
    const interval = activeCount > 0 ? 350 : 1200;
    const timer = setInterval(() => void poll(), interval);
    timer?.unref?.();
    const onVisibility = () => { if (!globalThis.document?.hidden) void poll(); };
    globalThis.document?.addEventListener?.("visibilitychange", onVisibility);
    return () => {
      alive = false;
      clearInterval(timer);
      globalThis.document?.removeEventListener?.("visibilitychange", onVisibility);
    };
  }, [settings.enabled, service, sessionId, activeCount]);

  useEffect(() => {
    if (!settings.enabled) return;
    const recentTop = state.recent[0];
    const recentAge = recentTop ? now - (recentTop.endedAt || recentTop.updatedAt || now) : Infinity;
    const needFastTick = activeCount > 0;
    const needLingerTick = !needFastTick && recentTop && dismissedId !== recentTop.id && recentAge < 14000;
    if (!needFastTick && !needLingerTick) return;
    const tick = setInterval(() => setNow(Date.now()), needFastTick ? 250 : 1000);
    tick?.unref?.();
    return () => clearInterval(tick);
  }, [settings.enabled, activeCount, state.recent, dismissedId]);

  if (!settings.enabled) return null;

  const isActive = state.active.length > 0;
  const recentTop = state.recent[0];
  const recentAge = recentTop ? now - (recentTop.endedAt || recentTop.updatedAt || now) : Infinity;
  const lingerMs = recentTop?.status === "completed" ? 6500 : 12000;
  const showRecentAsPrimary = !isActive && recentTop && dismissedId !== recentTop.id && (expanded || recentAge <= lingerMs);
  const primary = isActive ? state.active[0] : (showRecentAsPrimary ? recentTop : null);
  const isIdle = !primary;

  const shouldHide = !settings.alwaysVisible && isIdle;
  if (shouldHide && !state.recent.length && lastActiveRef.current === 0) return null;

  const status = primary ? (primary.status || "running") : "idle";
  const pattern = primary ? resolveMatrixPattern(primary) : "idle";
  const activeGuard = isActiveForegroundGuard(primary);
  const elapsed = primary ? formatDuration((isActive ? now : (primary.endedAt || now)) - primary.startedAt) : "";
  const pct = primary ? resolveActivityProgress(primary) : undefined;
  const hasSteps = !!(primary?.stepIndex && primary?.stepTotal && primary.stepTotal > 1);
  const stepText = hasSteps ? `${primary.stepIndex}/${primary.stepTotal}`
    : pct !== undefined && status === "running" ? `${pct}%` : "";

  const guardGuidance = activeGuard
    ? (primary.notice || "请保持此窗口在前台，勿切换或遮挡")
    : "";
  const extraConcurrent = state.active.length > 1 ? `另有 ${state.active.length - 1} 项运行中` : "";

  const headline = isIdle ? "DoYourWeb" : primary.action;
  const flagText = isIdle
    ? "待命"
    : status === "waiting"
      ? (primary.foregroundRequired ? "待授权前台" : "待确认")
      : activeGuard
        ? "保持前台"
        : status !== "running"
          ? statusLabel(status)
          : "";

  const subPrimary = isIdle
    ? (recentTop ? `上次 · ${recentTop.targetLabel} · ${recentTop.action}` : "输入 @ 引用网页或应用即可开始")
    : primary.targetLabel;
  const subExtra = !isIdle
    ? [guardGuidance, extraConcurrent, !guardGuidance && primary.detail ? primary.detail : ""].filter(Boolean).join(" · ")
    : "";

  const handleStop = async () => {
    if (!primary || stopping) return;
    setStopping(true);
    try {
      await service?.()?.stopActivity?.({ id: primary.id, sessionId });
    } catch {}
    finally { setStopping(false); }
  };

  const handleFocus = async () => {
    if (!primary?.targetRef) return;
    try {
      await service?.()?.focus?.({ ref: primary.targetRef });
    } catch {}
  };

  const secondaryHistory = (isActive || isIdle ? state.recent : state.recent.slice(1)).slice(0, 4);
  const canExpand = Boolean(primary || secondaryHistory.length > 0);
  const progressText = hasSteps
    ? `第 ${primary.stepIndex}/${primary.stepTotal} 步${pct !== undefined ? ` · ${pct}%` : ""}`
    : pct !== undefined ? `${pct}%` : statusLabel(status);
  const liveAnnouncement = isIdle ? "" : [headline, flagText, subPrimary, stepText].filter(Boolean).join("，");

  return h("section", {
    className: "dyw-dock",
    role: "region",
    "aria-label": "DoYourWeb 操控状态",
    "data-status": status,
    "data-pattern": pattern,
    "data-guard": activeGuard ? "true" : undefined,
    "data-variant": settings.style || "glass",
    "data-expanded": (expanded && canExpand) ? "true" : "false",
    hidden: shouldHide || undefined,
  },
  h("span", { className: "dyw-sr-only", role: "status", "aria-live": "polite" }, liveAnnouncement),
  h("div", { className: "dyw-dock-bar" },
    h("div", { className: "dyw-dock-emblem", "aria-hidden": true },
      h(DockEmblemGraphic, { settings, pattern, size: 15 })),
    h("button", {
      type: "button",
      className: "dyw-dock-summary",
      "aria-expanded": canExpand ? expanded : undefined,
      title: primary
        ? `${headline} · ${primary.targetLabel}${subExtra ? ` (${subExtra})` : ""}`
        : `DoYourWeb · ${subPrimary}`,
      onClick: () => { if (canExpand) setExpanded(value => !value); else onOpenSettings?.(); },
    },
    h("span", { className: "dyw-dock-head" },
      h("span", { className: "dyw-dock-action" }, headline),
      flagText && h("span", { className: "dyw-dock-flag" }, flagText)),
    h("span", { className: "dyw-dock-sub" },
      h("span", { className: "dyw-dock-target" }, subPrimary),
      subExtra && h("span", { className: "dyw-dock-meta-inline" }, `· ${subExtra}`))),
    h("div", { className: "dyw-dock-right" },
      !isIdle && stepText && h("span", { className: "dyw-dock-step" }, stepText),
      !isIdle && elapsed && h("span", { className: "dyw-dock-time" }, elapsed),
      h("div", { className: "dyw-dock-controls" },
        primary?.focusable && primary?.targetRef && h("button", {
          type: "button",
          className: "dyw-dock-btn",
          title: primary.channel === "browser" ? "切换到正在操控的网页标签" : "切换到正在操控的应用窗口",
          onClick: () => void handleFocus(),
        }, h(DockMiniIcon, { kind: "focus", size: 12 }), "定位"),
        isActive && primary?.stoppable && h("button", {
          type: "button",
          className: "dyw-dock-btn dyw-dock-stop",
          disabled: stopping,
          title: "停止当前自动化操作并接管",
          onClick: () => void handleStop(),
        }, h(DockMiniIcon, { kind: "stop", size: 10 }), stopping ? "停止中…" : "停止"),
        isIdle && onOpenSettings && h("button", {
          type: "button",
          className: "dyw-dock-btn dyw-dock-icon-btn",
          title: "状态栏与外观设置",
          "aria-label": "状态栏与外观设置",
          onClick: () => onOpenSettings(),
        }, h(DockMiniIcon, { kind: "settings", size: 14 })),
        canExpand && h("button", {
          type: "button",
          className: "dyw-dock-btn dyw-dock-icon-btn",
          title: expanded ? "收起操作过程" : "展开操作过程",
          "aria-label": expanded ? "收起操作过程" : "展开操作过程",
          "aria-expanded": expanded,
          onClick: () => setExpanded(value => !value),
        }, h(DockMiniIcon, { kind: "chevron", size: 14, className: "dyw-dock-chevron" })),
        !isActive && !isIdle && h("button", {
          type: "button",
          className: "dyw-dock-btn dyw-dock-icon-btn",
          title: settings.alwaysVisible ? "返回待命状态" : "隐藏状态条",
          "aria-label": settings.alwaysVisible ? "返回待命状态" : "隐藏状态条",
          onClick: () => { setDismissedId(primary.id); setExpanded(false); },
        }, h(DockMiniIcon, { kind: "close", size: 13 }))))),
  h(LedProgressRail, { status, pct }),
  !isIdle && h("progress", {
    className: "dyw-sr-only",
    "aria-label": "操控进度",
    "aria-valuetext": progressText,
    max: 100,
    ...(pct !== undefined ? { value: pct } : {}),
  }),
  canExpand && h("div", {
    className: "dyw-dock-body-wrap",
    "aria-hidden": !expanded,
    inert: !expanded || undefined,
  },
  h("div", { className: "dyw-dock-body" },
    primary && h("div", { className: "dyw-dock-meta" },
      h("span", { className: "dyw-dock-meta-left" },
        h("span", { className: "dyw-dock-tool-chip" }, primary.tool),
        h("span", null, [primary.targetSublabel || channelLabel(primary.channel), statusLabel(primary.status)].filter(Boolean).join(" · "))),
      primary.detail && h("span", null, primary.detail)),
    primary?.steps?.length > 0 && h("ol", { className: "dyw-dock-steps" }, ...primary.steps.map((step, idx) =>
      h("li", { key: `${step.index}-${idx}`, className: "dyw-dock-step-row", "data-status": step.status },
        h("span", { className: "dyw-dock-step-node", "aria-hidden": true },
          h(DockMiniIcon, { kind: step.status === "completed" ? "check" : step.status === "failed" || step.status === "cancelled" ? "close" : "dot", size: 10 })),
        h("span", { className: "dyw-dock-step-label" }, step.label),
        step.detail && h("span", { className: "dyw-dock-step-detail" }, step.detail),
        h("span", { className: "dyw-dock-step-dur" }, formatDuration((step.endedAt || now) - step.startedAt))))),
    state.active.length > 1 && h("div", { className: "dyw-dock-recent" },
      h("span", { className: "dyw-dock-recent-title" }, "其他进行中的操作"),
      ...state.active.slice(1).map(item => h("div", { key: item.id, className: "dyw-dock-recent-row", "data-status": item.status },
        h("span", { className: "dyw-dock-recent-dot", "aria-hidden": true }),
        h("span", { className: "dyw-dock-step-label" }, `${item.action} · ${item.targetLabel}`),
        h("span", { className: "dyw-dock-step-dur" }, formatDuration(now - item.startedAt))))),
    secondaryHistory.length > 0 && h("div", { className: "dyw-dock-recent" },
      h("span", { className: "dyw-dock-recent-title" }, "最近操作"),
      ...secondaryHistory.map(item => h("div", { key: item.id, className: "dyw-dock-recent-row", "data-status": item.status },
        h("span", { className: "dyw-dock-recent-dot", "aria-hidden": true }),
        h("span", { className: "dyw-dock-step-label" }, `${item.action} · ${item.targetLabel}`),
        h("span", { className: "dyw-dock-step-dur" }, formatDuration((item.endedAt || item.updatedAt) - item.startedAt))))))));
}
