// Visual feedback runs in the isolated world (closed Shadow DOM, pointer-events: none).
// Stopping an operation belongs to DSH's status dock or the extension popup, outside
// the page's hit-testing and navigation lifetime.
export function installActivity(initialState = {}) {
  if (window.__dshActivity?.resume(initialState)) return;
  window.__dshActivity?.close();
  if (!document.documentElement) return;

  const host = document.createElement("div");
  host.dataset.dshActivity = "";
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "all:initial;position:fixed;inset:0;pointer-events:none!important;z-index:2147483647;color-scheme:light dark";
  const root = host.attachShadow({ mode: "closed" });

  const css = `
    :host{
      --ink:#14171f;--muted:#525b6c;--subtle:#788296;
      --surface-top:rgba(255,255,255,.96);--surface-bot:rgba(246,249,254,.92);
      --bezel-top:rgba(236,241,250,.95);--bezel-bot:rgba(247,249,253,.98);
      --dot-off:rgba(82,91,108,.18);--led-off:rgba(82,91,108,.16);
      --chip:rgba(235,241,254,.95);--line:rgba(218,226,238,.92);--specular:rgba(255,255,255,.86);
      --accent:#325fc2;--accent-bright:#4d6bfe;--accent-soft:rgba(77,107,254,.12);
      --accent-glow:rgba(77,107,254,.28);--positive:#18794e;--positive-glow:rgba(24,121,78,.28);
      --warning:#a45e0f;--warning-glow:rgba(164,94,15,.28);--error:#c22d3d;--error-glow:rgba(194,45,61,.28);
      --pill-badge-start:#325fc2;--pill-badge-end:#4d6bfe;
      --shadow:0 12px 32px rgba(15,23,42,.14),0 2px 6px rgba(15,23,42,.08);
      --active:#287aff;--active-glow:rgba(23,119,255,.48);
      --ease-out-expo:cubic-bezier(.22,1,.36,1);
      --ease-spring:cubic-bezier(.34,1.38,.64,1);
      font-family:"Segoe UI","Microsoft YaHei UI","Microsoft YaHei","Noto Sans CJK SC",sans-serif;
    }
    @media(prefers-color-scheme:dark){
      :host{
        --ink:#eef1f7;--muted:#a4adbc;--subtle:#7f899d;
        --surface-top:rgba(24,28,37,.96);--surface-bot:rgba(17,20,27,.94);
        --bezel-top:rgba(11,14,21,.96);--bezel-bot:rgba(20,24,35,.92);
        --dot-off:rgba(148,163,184,.2);--led-off:rgba(148,163,184,.18);
        --chip:rgba(36,48,74,.92);--line:rgba(62,72,94,.86);--specular:rgba(255,255,255,.09);
        --accent:#6f98ee;--accent-bright:#8eb2ff;--accent-soft:rgba(111,152,238,.16);
        --accent-glow:rgba(111,152,238,.36);--positive:#68c493;--positive-glow:rgba(104,196,147,.32);
        --warning:#efb45e;--warning-glow:rgba(239,180,94,.32);--error:#ff8f9c;--error-glow:rgba(255,143,156,.32);
        --pill-badge-start:#3663c9;--pill-badge-end:#4d6bfe;
        --shadow:0 14px 38px rgba(0,0,0,.5),0 2px 8px rgba(0,0,0,.32);
      }
    }
    *{box-sizing:border-box;pointer-events:none}
    .stage{position:fixed;inset:0;overflow:hidden;transition:opacity 220ms ease-out}
    .stage[data-status=waiting]{--active:var(--warning);--active-glow:var(--warning-glow)}
    .stage[data-status=completed]{--active:var(--positive);--active-glow:var(--positive-glow)}
    .stage[data-status=failed],.stage[data-status=cancelled]{--active:var(--error);--active-glow:var(--error-glow)}

    .frame{
      position:fixed;inset:0;border:2px solid var(--active);border-radius:12px;
      box-shadow:inset 0 0 6px var(--active),inset 0 0 22px var(--active-glow),inset 0 0 46px var(--active-glow);
      transition:border-color 260ms var(--ease-out-expo),box-shadow 260ms var(--ease-out-expo),opacity 260ms var(--ease-out-expo);
    }

    .frame::after{
      content:"";position:absolute;inset:-2px;border-radius:inherit;padding:3px;
      background:linear-gradient(115deg,var(--active) 30%,#59baff 50%,var(--active) 70%) 50% 0/300% 100%;
      mask:linear-gradient(black 0 0) content-box,linear-gradient(black 0 0);
      mask-composite:exclude;
    }
    .pill-wrap{
      position:fixed;top:0;left:50%;transform:translate3d(-50%,0,0);
      max-width:min(540px,calc(100vw - 24px));
      display:flex;flex-direction:column;align-items:center;gap:6px;
    }
    .pill{
      position:relative;max-width:100%;min-width:224px;
      display:inline-flex;align-items:center;gap:11px;padding:8px 14px 12px 10px;
      border-radius:0 0 16px 16px;
      background:linear-gradient(180deg,var(--surface-top),var(--surface-bot));
      color:var(--ink);
      border:1px solid color-mix(in srgb,var(--active) 32%,var(--line));
      box-shadow:inset 0 3px 0 var(--active),0 0 18px var(--active-glow),var(--shadow);
      backdrop-filter:blur(18px) saturate(165%);-webkit-backdrop-filter:blur(18px) saturate(165%);
      font-size:12.5px;line-height:1.35;font-variant-numeric:tabular-nums;
      white-space:nowrap;overflow:hidden;
    }
    .pill::before{
      content:"";position:absolute;inset:0 0 auto 0;height:28px;pointer-events:none;
      background:radial-gradient(60% 130% at 16% 0%,color-mix(in srgb,var(--active) 13%,transparent),transparent 74%);
    }

    .dot-matrix{
      position:relative;width:30px;height:30px;flex:none;border-radius:9px;
      padding:5px;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);
      gap:2.5px;place-items:center;
      background:linear-gradient(155deg,color-mix(in srgb,var(--active) 10%,var(--bezel-top)),color-mix(in srgb,var(--active) 4%,var(--bezel-bot)));
      border:1px solid color-mix(in srgb,var(--active) 28%,var(--line));
      box-shadow:inset 0 1px 2px rgba(15,23,42,.12),inset 0 -1px 0 var(--specular);
      transition:border-color 220ms var(--ease-out-expo),background 220ms var(--ease-out-expo);
    }
    .dm-dot{
      width:4.5px;height:4.5px;border-radius:50%;
      background:var(--dot-off);opacity:.85;transform:scale(.82);
      transition:background-color 180ms var(--ease-out-expo),opacity 180ms var(--ease-out-expo),transform 180ms var(--ease-out-expo),box-shadow 180ms var(--ease-out-expo);
    }
    .stage[data-pattern=completed] .dm-dot:nth-child(3),
    .stage[data-pattern=completed] .dm-dot:nth-child(4),
    .stage[data-pattern=completed] .dm-dot:nth-child(6),
    .stage[data-pattern=completed] .dm-dot:nth-child(8),
    .stage[data-pattern=failed] .dm-dot:nth-child(1),
    .stage[data-pattern=failed] .dm-dot:nth-child(3),
    .stage[data-pattern=failed] .dm-dot:nth-child(5),
    .stage[data-pattern=failed] .dm-dot:nth-child(7),
    .stage[data-pattern=failed] .dm-dot:nth-child(9),
    .stage[data-pattern=waiting] .dm-dot:nth-child(2),
    .stage[data-pattern=waiting] .dm-dot:nth-child(5),
    .stage[data-pattern=waiting] .dm-dot:nth-child(8){
      background:var(--active);opacity:1;transform:scale(1);
      box-shadow:0 0 6px var(--active-glow);
    }

    .copy{min-width:0;flex:1;display:grid;gap:1px}
    .copy-head{display:flex;align-items:center;gap:7px;min-width:0}
    .action{font-size:12.5px;font-weight:650;letter-spacing:-.01em;color:var(--ink);overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto}
    .step{
      flex:none;padding:1px 7px;border-radius:999px;background:var(--chip);
      border:1px solid color-mix(in srgb,var(--active) 24%,transparent);
      color:var(--active);font-size:10.5px;font-weight:650;line-height:1.4;
    }
    .copy-sub{display:flex;align-items:center;gap:5px;min-width:0;font-size:11px;line-height:1.35;color:var(--muted)}
    .target{color:var(--muted);font-weight:550;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto;max-width:160px}
    .detail{color:var(--muted);overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto;max-width:190px}
    .sep{color:var(--subtle);flex:none}
    .hint{flex:none;color:var(--subtle)}
    .target:empty,.detail:empty,.step:empty,.hint:empty,.copy-sub:empty{display:none}

    .led-rail{
      position:absolute;left:11px;right:11px;bottom:4px;height:3px;
      display:grid;grid-template-columns:repeat(20,1fr);gap:2px;
    }
    .led{
      height:3px;border-radius:1.5px;background:var(--led-off);opacity:.72;
      transition:background-color 180ms var(--ease-out-expo),opacity 180ms var(--ease-out-expo),box-shadow 180ms var(--ease-out-expo);
    }
    .led[data-state=lit]{background:var(--active);opacity:.9}
    .stage[data-status=completed] .led[data-state=lit]{opacity:1;box-shadow:0 0 4px var(--active-glow)}
    .led[data-state=lead]{
      background:color-mix(in srgb,#fff 26%,var(--active));opacity:1;
      box-shadow:0 0 7px var(--active),0 0 3px var(--active-glow);
    }
    .led-rail[data-mode=indeterminate] .led{
      --led-dur:1.55s;
      animation:dsh-led-scan var(--led-dur) ease-in-out infinite;
      animation-delay:calc((var(--i) - 20) * (var(--led-dur) / 20));
    }
    @keyframes dsh-led-scan{
      0%,100%{background:var(--led-off);box-shadow:none;opacity:.55}
      14%{background:color-mix(in srgb,var(--active) 48%,var(--led-off));box-shadow:none;opacity:.82}
      24%{background:color-mix(in srgb,#fff 22%,var(--active));box-shadow:0 0 6px var(--active-glow);opacity:1}
      36%{background:color-mix(in srgb,var(--active) 58%,var(--led-off));box-shadow:none;opacity:.84}
      52%{background:var(--led-off);box-shadow:none;opacity:.55}
    }

    .box,.box-to{
      position:fixed;left:0;top:0;width:0;height:0;opacity:0;border-radius:9px;
      border:1.5px solid color-mix(in srgb,var(--active) 84%,transparent);
      background:radial-gradient(circle at 50% 50%,color-mix(in srgb,var(--active) 12%,transparent),color-mix(in srgb,var(--active) 5%,transparent));
      box-shadow:0 0 0 3px color-mix(in srgb,var(--active) 14%,transparent);
      transition:opacity 180ms var(--ease-out-expo);
    }
    .box-to{border-style:dashed;background:color-mix(in srgb,var(--active) 8%,transparent)}
    .box[data-visible=true],.box-to[data-visible=true]{opacity:1}
    .corner{position:absolute;width:8px;height:8px;border-color:var(--active);border-style:solid;border-width:0}
    .c-tl{left:-2px;top:-2px;border-top-width:2.5px;border-left-width:2.5px;border-top-left-radius:5px}
    .c-tr{right:-2px;top:-2px;border-top-width:2.5px;border-right-width:2.5px;border-top-right-radius:5px}
    .c-bl{left:-2px;bottom:-2px;border-bottom-width:2.5px;border-left-width:2.5px;border-bottom-left-radius:5px}
    .c-br{right:-2px;bottom:-2px;border-bottom-width:2.5px;border-right-width:2.5px;border-bottom-right-radius:5px}
    .box-tag{
      position:absolute;left:-2px;top:-26px;max-width:220px;padding:2px 8px;
      border-radius:7px;
      background:linear-gradient(135deg,var(--pill-badge-start),var(--pill-badge-end));
      color:#fff;font-size:10.5px;font-weight:650;letter-spacing:.01em;
      line-height:1.45;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
      box-shadow:inset 0 1px 0 rgba(255,255,255,.24),0 4px 12px rgba(15,23,42,.26);
      transform-origin:left bottom;
    }
    .box[data-tag-inside=true] .box-tag{top:4px;left:4px;transform-origin:left top}
    .box-tag:empty{display:none}

    .drag-svg{position:fixed;inset:0;width:100vw;height:100vh;opacity:0;transition:opacity 180ms var(--ease-out-expo)}
    .drag-svg[data-visible=true]{opacity:1}

    .cursor{
      position:fixed;left:0;top:0;opacity:0;display:flex;align-items:flex-start;gap:4px;
      transform:translate3d(-40px,-40px,0);
      transition:transform 280ms var(--ease-out-expo),opacity 180ms var(--ease-out-expo);
      filter:drop-shadow(0 5px 12px rgba(15,23,42,.3));
      will-change:transform;
    }
    .cursor[data-visible=true]{opacity:1}
    .cursor[data-press=true]{transition:none}
    .cursor-inner{display:flex;align-items:flex-start;gap:4px;transform-origin:3px 3px}
    .cursor svg{width:20px;height:20px;display:block;flex:none}
    .cursor-tag{
      margin-top:12px;margin-left:-4px;padding:1.5px 7.5px;border-radius:999px;
      background:linear-gradient(135deg,var(--pill-badge-start),var(--pill-badge-end));
      color:#fff;font-size:10px;font-weight:700;letter-spacing:.03em;
      white-space:nowrap;box-shadow:inset 0 1px 0 rgba(255,255,255,.24),0 3px 9px rgba(15,23,42,.28);
    }

    .ripple,.ripple-inner{
      position:fixed;left:0;top:0;width:14px;height:14px;margin-left:-7px;margin-top:-7px;
      border-radius:50%;border:2px solid var(--active);background:color-mix(in srgb,var(--active) 22%,transparent);
      opacity:0;transform:scale(.35);
    }
    .ripple-inner{border-width:1.5px;background:transparent}
    .toast{
      position:fixed;left:50%;bottom:20px;transform:translate3d(-50%,8px,0) scale(.96);opacity:0;
      display:inline-flex;align-items:center;gap:7px;padding:6px 13px;border-radius:999px;
      background:linear-gradient(180deg,var(--surface-top),var(--surface-bot));color:var(--ink);
      border:1px solid color-mix(in srgb,var(--active) 26%,var(--line));
      box-shadow:inset 0 1px 0 var(--specular),var(--shadow);font-size:12px;font-weight:550;
      backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
      transition:opacity 220ms var(--ease-out-expo),transform 260ms var(--ease-spring);
    }
    .toast::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--active);flex:none}
    .toast[data-visible=true]{opacity:1;transform:translate3d(-50%,0,0) scale(1)}

    @media(prefers-reduced-motion:no-preference){
      .pill-wrap{animation:dsh-arrive 280ms var(--ease-spring)}
      .stage[data-status=running] .frame::after{animation:dsh-sweep 6s ease-in-out infinite alternate}
      @keyframes dsh-sweep{from{background-position:100% 0}to{background-position:0 0}}
      .stage[data-pattern=scan] .dm-dot{animation:dsh-dm-scan 1.15s ease-in-out infinite}
      .stage[data-pattern=scan] .dm-dot:nth-child(3n+1){animation-delay:-880ms}
      .stage[data-pattern=scan] .dm-dot:nth-child(3n+2){animation-delay:-710ms}
      .stage[data-pattern=scan] .dm-dot:nth-child(3n+3){animation-delay:-540ms}
      .stage[data-pattern=pulse] .dm-dot{animation:dsh-dm-pulse 1.25s ease-in-out infinite}
      .stage[data-pattern=pulse] .dm-dot:nth-child(5){animation-delay:-950ms}
      .stage[data-pattern=pulse] .dm-dot:nth-child(2),
      .stage[data-pattern=pulse] .dm-dot:nth-child(4),
      .stage[data-pattern=pulse] .dm-dot:nth-child(6),
      .stage[data-pattern=pulse] .dm-dot:nth-child(8){animation-delay:-800ms}
      .stage[data-pattern=pulse] .dm-dot:nth-child(1),
      .stage[data-pattern=pulse] .dm-dot:nth-child(3),
      .stage[data-pattern=pulse] .dm-dot:nth-child(7),
      .stage[data-pattern=pulse] .dm-dot:nth-child(9){animation-delay:-650ms}
      .stage[data-pattern=flow] .dm-dot{
        animation:dsh-dm-flow 1.15s ease-in-out infinite;
        animation-delay:calc((var(--d) - 9) * 95ms);
      }
      .stage[data-pattern=waiting] .dm-dot:nth-child(2),
      .stage[data-pattern=waiting] .dm-dot:nth-child(5){animation:dsh-dm-wait 1.5s ease-in-out infinite}
      .stage[data-pattern=waiting] .dm-dot:nth-child(8){animation:dsh-dm-wait 1.5s ease-in-out 260ms infinite}
      .stage[data-pattern=completed] .dm-dot:nth-child(3),
      .stage[data-pattern=completed] .dm-dot:nth-child(4),
      .stage[data-pattern=completed] .dm-dot:nth-child(6),
      .stage[data-pattern=completed] .dm-dot:nth-child(8){animation:dsh-dm-settle 300ms var(--ease-spring) both}
      .stage[data-pattern=failed] .dm-dot:nth-child(1),
      .stage[data-pattern=failed] .dm-dot:nth-child(3),
      .stage[data-pattern=failed] .dm-dot:nth-child(5),
      .stage[data-pattern=failed] .dm-dot:nth-child(7),
      .stage[data-pattern=failed] .dm-dot:nth-child(9){animation:dsh-dm-settle 260ms var(--ease-out-expo) both}
      .led[data-state=lead]{animation:dsh-led-lead 1.2s ease-in-out infinite}
      .box[data-pop=true] .box-tag{animation:dsh-tag-pop 240ms var(--ease-spring)}
      .cursor[data-press=true] .cursor-inner{animation:dsh-cursor-press 260ms var(--ease-spring)}
      .ripple[data-play=true]{animation:dsh-ripple 620ms var(--ease-out-expo) forwards}
      .ripple-inner[data-play=true]{animation:dsh-ripple 620ms var(--ease-out-expo) 90ms forwards}
      .drag-svg[data-visible=true] .drag-line{animation:dsh-dash 900ms linear infinite}
      @keyframes dsh-arrive{from{opacity:0;transform:translate3d(-50%,-10px,0) scale(.96)}to{opacity:1;transform:translate3d(-50%,0,0) scale(1)}}
      @keyframes dsh-dm-scan{
        0%,100%{background:var(--dot-off);opacity:.45;transform:scale(.76);box-shadow:none}
        24%{background:var(--active);opacity:1;transform:scale(1.06);box-shadow:0 0 6px var(--active-glow)}
        52%{background:color-mix(in srgb,var(--active) 42%,var(--dot-off));opacity:.75;transform:scale(.88);box-shadow:none}
      }
      @keyframes dsh-dm-pulse{
        0%,100%{background:var(--dot-off);opacity:.45;transform:scale(.76);box-shadow:none}
        22%{background:var(--active);opacity:1;transform:scale(1.1);box-shadow:0 0 7px var(--active-glow)}
        50%{background:color-mix(in srgb,var(--active) 35%,var(--dot-off));opacity:.7;transform:scale(.86);box-shadow:none}
      }
      @keyframes dsh-dm-flow{
        0%,100%{background:var(--dot-off);opacity:.42;transform:scale(.76);box-shadow:none}
        20%{background:var(--active);opacity:1;transform:scale(1.08);box-shadow:0 0 6px var(--active-glow)}
        44%{background:color-mix(in srgb,var(--active) 38%,var(--dot-off));opacity:.72;transform:scale(.88);box-shadow:none}
      }
      @keyframes dsh-dm-wait{
        0%,100%{opacity:1;transform:scale(1);box-shadow:0 0 7px var(--active-glow)}
        50%{opacity:.36;transform:scale(.82);box-shadow:none}
      }
      @keyframes dsh-dm-settle{0%{opacity:0;transform:scale(.45)}100%{opacity:1;transform:scale(1)}}
      @keyframes dsh-led-lead{
        0%,100%{opacity:1;box-shadow:0 0 7px var(--active),0 0 3px var(--active-glow)}
        50%{opacity:.68;box-shadow:0 0 3px var(--active-glow)}
      }
      @keyframes dsh-tag-pop{0%{opacity:0;transform:translateY(4px) scale(.9)}100%{opacity:1;transform:translateY(0) scale(1)}}
      @keyframes dsh-cursor-press{0%{transform:scale(1)}35%{transform:scale(.82)}100%{transform:scale(1)}}
      @keyframes dsh-ripple{0%{opacity:1;transform:scale(.65)}35%{opacity:.85;transform:scale(2.3)}100%{opacity:0;transform:scale(4)}}
      @keyframes dsh-dash{from{stroke-dashoffset:20}to{stroke-dashoffset:0}}
    }
    @media(prefers-reduced-motion:reduce){
      .stage[data-pattern=scan] .dm-dot:nth-child(4),
      .stage[data-pattern=scan] .dm-dot:nth-child(5),
      .stage[data-pattern=scan] .dm-dot:nth-child(6),
      .stage[data-pattern=pulse] .dm-dot:nth-child(2),
      .stage[data-pattern=pulse] .dm-dot:nth-child(4),
      .stage[data-pattern=pulse] .dm-dot:nth-child(5),
      .stage[data-pattern=pulse] .dm-dot:nth-child(6),
      .stage[data-pattern=pulse] .dm-dot:nth-child(8),
      .stage[data-pattern=flow] .dm-dot:nth-child(2),
      .stage[data-pattern=flow] .dm-dot:nth-child(6),
      .stage[data-pattern=flow] .dm-dot:nth-child(8){
        background:var(--active);opacity:1;transform:scale(1);
        box-shadow:0 0 5px var(--active-glow);
      }
      .stage[data-pattern=pulse] .dm-dot:nth-child(2),
      .stage[data-pattern=pulse] .dm-dot:nth-child(4),
      .stage[data-pattern=pulse] .dm-dot:nth-child(6),
      .stage[data-pattern=pulse] .dm-dot:nth-child(8){opacity:.58;transform:scale(.9)}
      .led-rail[data-mode=indeterminate] .led{--led-dur:8s}
      .stage,.box,.box-to,.cursor,.frame,.toast,.dot-matrix,.dm-dot,.led{transition:none}
      .ripple[data-play=true]{opacity:.7;transform:scale(1.6)}
    }
    @media(max-width:540px){.hint,.sep,.detail{display:none}}
  `;

  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement("style");
    style.textContent = css;
    root.append(style);
  }

  const svgNs = "http://www.w3.org/2000/svg";
  const el = (tag, className) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  };
  const svgEl = (tag, attrs = {}) => {
    const node = document.createElementNS(svgNs, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };

  const stage = el("div", "stage");
  stage.dataset.status = "running";
  stage.dataset.pattern = "pulse";

  const frame = el("div", "frame");

  // Drag trajectory SVG
  const dragSvg = svgEl("svg", { class: "drag-svg", "aria-hidden": "true" });
  const dragDefs = svgEl("defs");
  const marker = svgEl("marker", { id: "dsh-arrow", viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" });
  marker.append(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "#325fc2" }));
  dragDefs.append(marker);
  const dragLine = svgEl("line", { class: "drag-line", stroke: "#325fc2", "stroke-width": "2.2", "stroke-dasharray": "6 4", "stroke-linecap": "round", "marker-end": "url(#dsh-arrow)" });
  const dragStart = svgEl("circle", { r: "4", fill: "#325fc2" });
  dragSvg.append(dragDefs, dragLine, dragStart);

  // Target boxes with precision viewfinder corners
  const box = el("div", "box");
  const boxTag = el("span", "box-tag");
  box.append(
    el("span", "corner c-tl"),
    el("span", "corner c-tr"),
    el("span", "corner c-bl"),
    el("span", "corner c-br"),
    boxTag,
  );
  const boxTo = el("div", "box-to");
  const boxToTag = el("span", "box-tag");
  boxToTag.textContent = "目标位置";
  boxTo.append(boxToTag);

  // Dual concentric click ripples
  const ripple = el("div", "ripple");
  const rippleInner = el("div", "ripple-inner");

  // Virtual cursor
  const cursor = el("div", "cursor");
  const cursorInner = el("div", "cursor-inner");
  const cursorSvg = svgEl("svg", { viewBox: "0 0 24 24", fill: "none" });
  cursorSvg.append(svgEl("path", {
    d: "M4.5 3.2L19.4 10.6C20.2 11 20.1 12.2 19.2 12.4L12.9 13.8L10.3 19.6C9.9 20.4 8.7 20.3 8.5 19.4L4.2 4.3C4 3.6 4.1 3 4.5 3.2Z",
    fill: "#325fc2", stroke: "#ffffff", "stroke-width": "1.6", "stroke-linejoin": "round",
  }));
  const cursorTag = el("span", "cursor-tag");
  cursorTag.textContent = "DSH";
  cursorInner.append(cursorSvg, cursorTag);
  cursor.append(cursorInner);

  // Floating status pill: 3x3 Dot-Matrix emblem, Action-First two-tier copy, and 20-LED micro rail
  const pillWrap = el("div", "pill-wrap");
  const pill = el("div", "pill");
  const dotMatrix = el("div", "dot-matrix");
  for (let i = 0; i < 9; i++) {
    const dot = el("span", "dm-dot");
    dot.style.setProperty("--d", String(i));
    dotMatrix.append(dot);
  }

  const copy = el("div", "copy");
  const copyHead = el("div", "copy-head");
  const actionEl = el("span", "action");
  const stepEl = el("span", "step");
  copyHead.append(actionEl, stepEl);

  const copySub = el("div", "copy-sub");
  const targetEl = el("span", "target");
  const sep1 = el("span", "sep");
  sep1.textContent = "·";
  const detailEl = el("span", "detail");
  const sep2 = el("span", "sep");
  sep2.textContent = "·";
  const hintEl = el("span", "hint");
  copySub.append(targetEl, sep1, detailEl, sep2, hintEl);
  copy.append(copyHead, copySub);

  const LED_COUNT = 20;
  const ledRail = el("div", "led-rail");
  ledRail.dataset.mode = "indeterminate";
  const leds = [];
  for (let i = 0; i < LED_COUNT; i++) {
    const led = el("span", "led");
    led.style.setProperty("--i", String(i));
    ledRail.append(led);
    leds.push(led);
  }

  pill.append(dotMatrix, copy, ledRail);
  pillWrap.append(pill);

  // Action toast (scroll/keyboard)
  const toast = el("div", "toast");

  stage.append(frame, dragSvg, box, boxTo, ripple, rippleInner, cursor, pillWrap, toast);
  root.append(stage);
  document.documentElement.append(host);

  let watchdog;
  let toastTimer;
  let rippleTimer;
  let pressTimer;
  let currentTargetLabel = "";
  let currentHint = "在 DSH 停止";

  const VALID_PATTERNS = new Set(["scan", "pulse", "flow", "waiting", "completed", "failed"]);

  const resolvePattern = (state, status) => {
    if (status === "waiting") return "waiting";
    if (status === "completed") return "completed";
    if (status === "failed" || status === "cancelled") return "failed";
    if (typeof state.pattern === "string" && VALID_PATTERNS.has(state.pattern)) return state.pattern;
    return "pulse";
  };

  const armWatchdog = status => {
    clearTimeout(watchdog);
    const timeoutMs = status === "waiting" ? 300000 : 30000;
    watchdog = setTimeout(() => window.__dshActivity?.close(), timeoutMs);
  };

  const clampRect = rect => {
    if (!rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.y)) return null;
    const width = Math.max(8, Math.min(window.innerWidth, Number(rect.width) || 0));
    const height = Math.max(8, Math.min(window.innerHeight, Number(rect.height) || 0));
    const x = Math.max(0, Math.min(window.innerWidth - 4, Number(rect.x)));
    const y = Math.max(0, Math.min(window.innerHeight - 4, Number(rect.y)));
    return { x, y, width, height };
  };

  const placeBox = (node, rect, label) => {
    const r = clampRect(rect);
    if (!r) {
      node.dataset.visible = "false";
      return null;
    }
    node.style.left = `${r.x}px`;
    node.style.top = `${r.y}px`;
    node.style.width = `${r.width}px`;
    node.style.height = `${r.height}px`;
    node.dataset.tagInside = r.y < 30 ? "true" : "false";
    node.dataset.visible = "true";
    node.dataset.pop = "false";
    void node.offsetWidth;
    node.dataset.pop = "true";
    const tag = node.querySelector(".box-tag");
    if (tag && label !== undefined) tag.textContent = label;
    return r;
  };

  let hideAfterPress = false;
  const press = (x, y) => {
    clearTimeout(rippleTimer);
    clearTimeout(pressTimer);
    cursor.dataset.visible = "true";
    cursor.style.transform = `translate3d(${x - 3}px,${y - 3}px,0)`;
    for (const node of [ripple, rippleInner]) {
      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
      node.dataset.play = "false";
    }
    cursor.dataset.press = "false";
    void ripple.offsetWidth;
    ripple.dataset.play = "true";
    rippleInner.dataset.play = "true";
    cursor.dataset.press = "true";
    rippleTimer = setTimeout(() => {
      ripple.dataset.play = "false";
      rippleInner.dataset.play = "false";
    }, 740);
    pressTimer = setTimeout(() => {
      cursor.dataset.press = "false";
      if (hideAfterPress) cursor.dataset.visible = "false";
    }, 280);
  };

  const update = (state = {}) => {
    const status = state.status || "running";
    armWatchdog(status);
    stage.dataset.status = status;
    stage.dataset.pattern = resolvePattern(state, status);

    actionEl.textContent = state.action || "DSH 正在操作页面";
    if (state.targetLabel !== undefined) currentTargetLabel = state.targetLabel || "";
    targetEl.textContent = currentTargetLabel;
    detailEl.textContent = state.detail || "";
    if (state.hint !== undefined) currentHint = state.hint ?? "在 DSH 停止";
    hintEl.textContent = currentHint;

    const hasSteps = !!(state.stepIndex && state.stepTotal && state.stepTotal > 1);
    let pct = null;
    if (status === "completed") {
      pct = 100;
    } else if (typeof state.progress === "number" && Number.isFinite(state.progress) && state.progress >= 0) {
      pct = Math.round(Math.max(0, Math.min(1, state.progress)) * 100);
    } else if (hasSteps) {
      const ratio = (state.stepIndex - 0.35) / state.stepTotal;
      pct = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
    }

    stepEl.textContent = hasSteps ? `${state.stepIndex}/${state.stepTotal}` : "";

    const hasTarget = Boolean(targetEl.textContent);
    const hasDetail = Boolean(detailEl.textContent);
    const hasHint = Boolean(hintEl.textContent);
    sep1.style.display = hasTarget && (hasDetail || hasHint) ? "" : "none";
    sep2.style.display = hasDetail && hasHint ? "" : "none";
    copySub.style.display = hasTarget || hasDetail || hasHint ? "" : "none";

    if (status === "completed") {
      ledRail.dataset.mode = "determinate";
      for (let i = 0; i < LED_COUNT; i++) leds[i].dataset.state = "lit";
    } else if (pct !== null) {
      ledRail.dataset.mode = "determinate";
      const litCount = pct === 0 ? 0 : Math.max(1, Math.min(LED_COUNT, Math.round((pct / 100) * LED_COUNT)));
      for (let i = 0; i < LED_COUNT; i++) {
        leds[i].dataset.state = i < litCount - 1 ? "lit" : i === litCount - 1 ? "lead" : "off";
      }
    } else if (status === "running" || status === "waiting") {
      ledRail.dataset.mode = "indeterminate";
      for (let i = 0; i < LED_COUNT; i++) leds[i].dataset.state = "off";
    } else {
      ledRail.dataset.mode = "idle";
      for (let i = 0; i < LED_COUNT; i++) leds[i].dataset.state = "off";
    }

    const from = placeBox(box, state.rect, state.badge || "");
    const to = placeBox(boxTo, state.toRect, state.toBadge || "目标位置");

    if (from && to) {
      const x1 = from.x + from.width / 2, y1 = from.y + from.height / 2;
      const x2 = to.x + to.width / 2, y2 = to.y + to.height / 2;
      dragLine.setAttribute("x1", String(x1));
      dragLine.setAttribute("y1", String(y1));
      dragLine.setAttribute("x2", String(x2));
      dragLine.setAttribute("y2", String(y2));
      dragStart.setAttribute("cx", String(x1));
      dragStart.setAttribute("cy", String(y1));
      dragSvg.dataset.visible = "true";
    } else {
      dragSvg.dataset.visible = "false";
    }

    let cx = state.cursor?.x, cy = state.cursor?.y;
    if ((!Number.isFinite(cx) || !Number.isFinite(cy)) && (to || from)) {
      const target = to || from;
      cx = target.x + target.width / 2;
      cy = target.y + target.height / 2;
    }
    hideAfterPress = !!state.clearCursor;
    if (Number.isFinite(cx) && Number.isFinite(cy)) {
      const x = Math.max(4, Math.min(window.innerWidth - 16, cx));
      const y = Math.max(4, Math.min(window.innerHeight - 16, cy));
      cursor.style.transform = `translate3d(${x}px,${y}px,0)`;
      cursorTag.textContent = state.cursorLabel || "DSH";
      cursor.dataset.visible = "true";
    } else if (state.clearCursor && cursor.dataset.press !== "true") {
      cursor.dataset.visible = "false";
    }

    if (state.toast) {
      clearTimeout(toastTimer);
      toast.textContent = state.toast;
      toast.dataset.visible = "true";
      toastTimer = setTimeout(() => { toast.dataset.visible = "false"; }, 1800);
    }
  };

  window.__dshActivity = {
    update,
    press,
    resume(state) {
      if (!host.isConnected) return false;
      stage.style.opacity = "1";
      update({ clearCursor: true, ...state });
      return true;
    },
    setHidden(hidden) {
      host.style.visibility = hidden ? "hidden" : "visible";
    },
    close(linger = false) {
      clearTimeout(watchdog);
      clearTimeout(toastTimer);
      if (linger) {
        hideAfterPress = true;
        if (cursor.dataset.press !== "true") cursor.dataset.visible = "false";
        for (const node of [box, boxTo, dragSvg, toast]) node.dataset.visible = "false";
        if (hintEl.textContent) hintEl.textContent = "在 DSH 查看";
        watchdog = setTimeout(() => {
          stage.style.opacity = "0";
          watchdog = setTimeout(() => window.__dshActivity.close(), 220);
        }, 1800);
        return;
      }
      clearTimeout(rippleTimer);
      clearTimeout(pressTimer);
      host.remove();
      delete window.__dshActivity;
    },
  };

  update(initialState);
}
