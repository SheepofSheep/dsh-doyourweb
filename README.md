<div align="center">

<img src="extension/icons/doyourweb.svg" width="72" height="72" alt="dsh-doyourweb logo" />

# dsh-doyourweb

**Connect DeepSeek Harness directly to your logged-in Chrome / Edge tabs and desktop apps**

Compact page context, batched actions, and live dot-matrix activity feedback so you cut redundant reads while staying in control.

[![CI](https://img.shields.io/github/actions/workflow/status/SheepofSheep/dsh-doyourweb/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/SheepofSheep/dsh-doyourweb/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-0.3.0-325fc2?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-18794e?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933?style=flat-square)](package.json)
[![Playwright](https://img.shields.io/badge/Playwright-1.64.0-2EAD33?style=flat-square)](package.json)

**English** · [简体中文](README.zh-CN.md)

[Preview](#preview) · [Features](#features) · [Quick Start](#quick-start) · [Usage](#usage) · [Architecture](#architecture) · [FAQ](#faq)

</div>

---

> [!NOTE]
> **What is new in `0.3.0`**: Adds an action-first **Dot-Matrix live status dock** (`conversation.input.dock`) with a 3×3 animated LED matrix, 24-LED micro progress rail, expandable step timeline, one-click focus/stop takeover, and active-only foreground-keep notices; upgrades the isolated browser HUD with matching dot-matrix visuals, viewport border glow, target highlights, virtual cursor, dual click ripples, and drag paths; and introduces an adaptive-cadence Windows click-through layered overlay for desktop app actions. See [browser workflow and diagnostics](docs/browser-workflow.md#english) and [annotations and app control](docs/annotations-and-apps.md#english).

## 01 · Overview

Browser tasks often depend on pages you already have open and accounts you are already signed into. `dsh-doyourweb` lets DeepSeek Harness (DSH) reference and drive those existing tabs directly without spawning a separate automation browser or exporting cookies.

The project pairs a **DSH host plugin** with a companion **Manifest V3 extension**. The plugin integrates with DSH's native `@`, `/` menus and sidebar panels; the extension exposes tab metadata and a local debugging relay. Pair once with a six-digit code and the extension reconnects in the background without keeping its popup open.

Both the package and companion extension are currently at **0.3.0**. See [CHANGELOG.md](CHANGELOG.md) for full release notes.

<a id="preview"></a>

## 02 · Preview

### Live Activity Dock and In-Page HUD (`0.3.0`)

<div align="center">
  <img src="docs/activity-dock.png" alt="ActivityDock and isolated browser HUD preview" width="760" />
</div>

*Component preview rendered from the production `ActivityDock` and `extension/activity.js` isolated-world HUD using sample states (not a full DSH host recording). The primary line states the current action, while the 3×3 dot matrix shifts pattern across scan, pulse, waiting, completed, and failed states.*

### Native Panel, Element Annotations, and Local Pairing

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/browser-panel.png" alt="Native browser sidebar component" />
      <br />
      <sub><strong>Browser &amp; Apps Sidebar</strong>: Rendered with the installed DSH React and UI primitives using sample data (not a full host screenshot). Clicking inserts a reference into the draft without sending.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/annotation-toolbar.png" alt="In-page element annotation toolbar" />
      <br />
      <sub><strong>Element Annotation Toolbar</strong>: Rendered on a local test page. Collapsing keeps the bar visible; docking parks a small edge handle while preserving staged drafts and position.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/setup-page.png" alt="Local browser extension pairing page" width="680" />
      <br />
      <sub><strong>Local Pairing Page</strong>: Rendered with a sample pairing request. Opened from <strong>Connection settings</strong> inside DSH to verify and approve the six-digit pairing code.</sub>
    </td>
  </tr>
</table>

<a id="local-demo"></a>

> [!TIP]
> **Local Demo**: There is no public hosted demo. Once the DSH plugin is enabled, the local bridge serves its setup page at [http://127.0.0.1:43187/setup](http://127.0.0.1:43187/setup), and all browser automation runs locally through this relay and the installed extension.

<a id="features"></a>

## 03 · Core Features

### Live Visual Feedback and Takeover

| Capability | Current implementation |
| --- | --- |
| Dot-Matrix status dock | Mounted above the composer with action-first hierarchy, target subline, concurrency count, and elapsed timer; supports `glass`, `minimal`, and `pill` styles, custom icons, compact idle standby, and expandable step timelines. |
| Isolated browser HUD | Closed Shadow DOM overlay with breathing viewport frame, 3×3 animated dot-matrix emblem, 20-LED micro progress rail, target boxes, virtual cursor, dual click ripples, and drag trajectories; hides automatically during screenshots. |
| Windows desktop overlay | Click-through layered window showing a matching dot-matrix pill, target window viewfinder, virtual cursor, and click ripples; steps down repaint cadence automatically when steady or waiting for confirmation. |
| Instant stop &amp; receipts | Stop the active tab or desktop operation anytime from the DSH dock or extension popup (including post-navigation checks); receipts record completed and uncertain effects rather than pretending to roll back. |

### Browser Reading and Batched Actions

| Capability | Current implementation |
| --- | --- |
| Reuse logged-in tabs | Connects to regular HTTP/HTTPS and authorized local `file://` tabs in Chrome and Edge while preserving sign-in state; reconnects in the background and detaches when idle. |
| Native menus &amp; sidebar | Exposes page titles, hosts, and icons in DSH `@` and `/` menus; native left-nav panel switches between pages, running apps, diagnostics, guide, and settings. |
| Compact snapshots | Accessibility snapshots with `selector`, `query`, `depth`, and cursor pagination; initial reference context shares a default **2,400-character** budget. |
| Batched actions &amp; extraction | Up to **12 typed steps** per call (click, fill, press, select, check, hover, scroll, navigate, back/forward, wait, extract, upload, drag, drop); stops on failure or document navigation, allowing only observations or target-free steps across query/hash updates. `extract` returns selected `text`, `value`, and `href` fields up to **20 rows**. |
| Scoped receipts &amp; checks | `summary` skips the next snapshot; `handle` returns a fresh ID/cursor without body text (read its cursor before using element refs); `observation` narrows post-action snapshots. Optional `expect` verifies visibility, contained text, exact input value, or URL once after a batch without replaying side effects. |
| Uploads &amp; drag/drop | Supports hidden inputs, custom choosers, and iframes using 1–20 user-specified absolute file paths; supports same-frame element drag and dropping authorized local files or MIME data. |
| Network metadata &amp; diagnostics | Explicit start/stop network capture up to **200 entries** in memory (pages of 10, max 20) without query strings, credentials, headers, or bodies. In-memory local diagnostics keep up to **600 entries** of stages, timings, and error codes; pause, clear, export, or reference on demand. |
| Local screenshots | Saves PNG files locally and returns paths instead of embedding base64 in model context. |

### Element Annotations and Compact Context

| Capability | Current implementation |
| --- | --- |
| Staged element annotations | Pick page elements to stage multiple comments with selectors, styles, bounds, and optional crops; edit or delete items individually. The session-bound queue survives collapsing, edge docking, and reattachment before confirming into the chat draft. |
| Compact context chips | Page/app context, annotations, and referenced logs render as expandable compact chips while preserving the full payload sent to the model. |

### Desktop Apps and MCP / CLI Control

| Capability | Current implementation |
| --- | --- |
| Running app references | Search visible Windows application windows with `@` and cached program icons; binds process start time and window handle to prevent stale references from hitting a new process. |
| MCP / CLI first | Searches official and community MCP connectors and local CLIs first; supports stdio, Streamable HTTP, custom connectors, and source-backed configuration proposals. |
| Approval &amp; dependency lock | Approve installations via native DSH questions or local `/apps`; npm locks the full dependency tree before approval and installs from that exact lock with lifecycle scripts disabled. Repeat-install bypass is restricted to reviewed, trusted sources. |
| Desktop fallback &amp; input | Falls back to Cua Driver MCP when structured tools cannot cover the task. Default reads return bounded control trees without screenshots; live window identity and geometry are verified before dispatch. `app_type` handles text/hotkeys with optional `expect`; `app_mouse` batches up to **8 known-target steps**, with separate approval for foreground input. |

> [!NOTE]
> **Output budgets**: Browser budgets count JavaScript characters including JSON escaping and metadata. App tool `limit` bounds body text, while status, steps, and image paths are additional. MCP omits duplicate JSON, and CLI stdout/stderr share one body budget. Character counts are not model tokens, and output budgets do not cap DOM traversal time.

#### WebMCP-First Control (Experimental)

When a page exposes WebMCP tools, the plugin discovers and prefers matching tools before falling back to DOM snapshots. Unchanged catalogs and validators are reused, and successful calls return a fresh token (`nextCatalog`) for follow-up calls. WebMCP requires browser `document.modelContext` support and site-provided tools; standard pages continue using DOM automation. See [docs/webmcp-experiment.md](docs/webmcp-experiment.md).

<a id="quick-start"></a>

## 04 · Quick Start

### Requirements

- **Node.js 22+** and npm
- **DeepSeek Harness** (host plugin API checked against `0.2.0-rc.2`)
- **Chrome or Edge 125+** with developer mode available to load an unpacked extension

### Step 1: Install and Enable the DSH Plugin

**Option A · Install from npm (recommended)**

In DSH, open **Plugins > Add Plugin**, choose the **official npm registry**, and enter:

```text
dsh-doyourweb
```

> If a newly published version has not synced to your registry mirror or returns `404`, use local build installation below.

**Option B · Build and Install Locally**

```sh
git clone --branch ver0.3.0 https://github.com/SheepofSheep/dsh-doyourweb.git
cd dsh-doyourweb
npm ci
npm run build
```

In DSH, open **Plugins > Add Plugin** and enter the **absolute path to the built project directory**. The local bridge starts automatically when the plugin activates; no separate dev server is required.

### Step 2: Load the Extension and Pair

Installing the DSH plugin does not install or pair the browser extension automatically. On first run:

1. Enter `/browser` in DSH (or click **Browser** in the left navigation / **浏览器 · DoYourWeb** on the right start page), then click **Connection settings** to open the local pairing page.
2. Open `edge://extensions` or `chrome://extensions`, enable **Developer mode**, and load the project's `extension/` directory as an unpacked extension.
3. Verify the **six-digit code** in the extension popup matches the pending request on the pairing page, then click **Approve**.
4. Return to DSH, pick a tab from the panel or type `@page title` to add it to your draft, and send your request.

> [!TIP]
> **Local HTML files (`file://`)**: Enable **Allow access to file URLs** on the extension details page in Chrome or Edge and reload the extension. Open `file://` pages will then appear in `@` for reading, automation, and annotations. This toggle is managed by the browser.

> [!IMPORTANT]
> **Upgrades and approval links**:
> - After installing or upgrading, fully exit DSH from the system tray, relaunch it, and reload the browser extension. Do not enable both the npm copy and a local development copy on port `43187` at the same time.
> - Open approval pages from DSH (**Connection settings** for pairing, `/apps` for app management). Opening the local URL directly only shows instructions and grants no approval access. DSH issues a scoped single-use link valid for **1 minute**, yielding a **30-minute** confirmation session; reopen from DSH if it expires. Already paired extensions reconnect automatically in the background.
> - If neither the left-nav button nor `/browser` appears, confirm the plugin is enabled and fully restart DSH. If the entry shows **Not connected**, complete pairing above; if it shows **Service unavailable**, check plugin load errors and the local bridge before retrying pairing.

### Default Configuration

Defaults live in [cordis.patch.yml](cordis.patch.yml):

| Setting | Default | Purpose |
| --- | --- | --- |
| `port` | `43187` | Local bridge WebSocket &amp; HTTP port |
| `snapshotChars` | `2400` | Page-read and initial reference-context character budget |
| `idleTimeoutMs` | `120000` | Idle duration before detaching the debugger (ms) |

The data directory defaults to `<DSH_HOME>/browser-tabs/` (or `~/.dsh/browser-tabs/` when `DSH_HOME` is unset), with an explicit plugin `home` setting taking precedence. Set environment variables on the DSH process; the plugin does not need its own model API key.

<a id="usage"></a>

## 05 · Usage and Model Tools

### Chat Commands and Panel Entries

| Command / Entry | Purpose |
| --- | --- |
| `/browser` or left-nav **Browser** | Opens the native right sidebar switching between **Pages / Apps / Diagnostics / Guide / Settings**. |
| `/usecomputer` | Opens the Applications view directly for window references and `@`-free conversation access. |
| `/apps` | Opens the local Application Manager to approve connector installations and configure trust policies. |
| `@page` / `@app` | Inserts open tabs or running Windows windows into the chat draft; files, folders, and conversations each show 3 expandable previews. |

- **Panel settings**: The **Settings** tab controls the live activity dock toggle, persistent standby mode, visual style (`glass` / `minimal` / `pill`), left icon (Dot-Matrix by default, or custom text/emoji/image), and left-navigation visibility/label (blank restores default). Preferences persist in the current DSH client.
- **Conversation browser access**: Under **Browser → Pages**, enable conversation browser access and select a paired Chrome/Edge window (off by default). The agent can then open new HTTP(S) tabs in that window or search existing tabs by keyword (existing tabs still require selection in DSH's confirmation card). Turning off the switch revokes access granted by this mode while manual `@` references keep working.
- **Conversation app access**: In `/usecomputer`, choose a window and enable **Allow Agent to use app without @** (off by default; scoped to the current conversation and window; revoked on switch-off, retarget, or plugin restart). The agent calls `app_find` before discovering and connecting an interface, while installation, foreground input, and sensitive actions keep their approval rules.

After referencing a page, you can ask:

> Read the result list on this page and collect its titles and links. Do not submit any forms.

### Browser Model Tools

| Model tool | Behavior |
| --- | --- |
| `browser_read` | Defaults to `mode: "auto"` (tries WebMCP first, otherwise returns a DOM snapshot). Use `mode: "dom"` when site tools do not cover the task; narrow with `selector`, `query`, `depth`, `scope: "main"`, and `cursor` pagination (`limit`: 400–8,000 chars). |
| `browser_act` | Uses the latest snapshot ID to click, fill, press, select, check, hover, scroll, navigate, go back/forward, wait, extract, upload, drag (`toRef`/`toSelector` within the same frame), or drop authorized local `files` / MIME `data`. |
| `browser_upload` | Attaches 1–20 user-specified absolute file paths to a file input or chooser button (optional iframe `frame`); requires a current snapshot and sites may upload immediately. |
| `browser_capture` | Saves a local PNG screenshot and returns its path when visual inspection is needed. |
| `browser_network_requests` | Explicit network metadata capture: `action:start` records up to 200 requests in memory; `list` filters with `query`, `errorsOnly`, `includeStatic`, `afterId`, and `limit` (max 20); `details` adds timing/MIME for a `requestId`; `clear` resets and `stop` detaches listeners. No prior requests, credentials, query strings, fragments, headers, or bodies are stored; idle detach discards records. |
| `browser_webmcp_list` | Discovers or filters page tools with `query`; reuses a valid catalog without relisting. |
| `browser_webmcp_call` | Invokes a matching page tool with `catalog`, `name`, and `arguments`; returns `nextCatalog` on success. |

Pass `tab` when multiple tabs are authorized. `observe: "handle"` omits body text; read its cursor before using element refs (known selectors may continue). See [docs/architecture-optimization.md](docs/architecture-optimization.md) for upload authorization and receipt contracts.

### Annotations and App Control Highlights

- **Element annotations**: Open the target DSH conversation and click **Annotate current page** in the extension popup. Switching tabs starts annotation on the active tab; returning to an still-loaded page resumes its draft. Reloading or full navigation starts a new document, so confirm drafts into chat before leaving. Pick an element, write your note, press `Enter` (`Shift+Enter` for newline) or click **Add to chat draft** with an optional crop, then send from chat.
- **App discovery &amp; calls**: Mention a running program such as `@Unity` and describe the task. DSH runs `app_discover`, `app_connect`, and `app_call`. Connectors outside the catalog can be proposed with official docs or repo sources for human approval.
- **Desktop fallback**: Use `app_desktop` (backed by upstream Cua Driver without bypassing OS permissions) only when structured MCP/CLI tools cannot cover the task. Default reads return bounded control trees without screenshots; pass `screenshot: true` for visual grounding, then batch up to 8 `app_mouse` actions without intermediate captures. Missing windows and repeated unchanged inspections return `stop: true`. See [docs/annotations-and-apps.md](docs/annotations-and-apps.md#english).

<details>
<summary>Tool example: read a page, then extract a short result list</summary>

Call `browser_read` for the single authorized tab:

```json
{
  "mode": "dom",
  "depth": 8,
  "limit": 2400
}
```

Pass the returned snapshot ID to `browser_act`, replacing the selector with one from the actual page:

```json
{
  "snapshot": "<latest snapshot ID>",
  "observe": "summary",
  "steps": [
    {
      "op": "extract",
      "selector": "a.result-title",
      "fields": ["text", "href"],
      "maxRows": 10
    }
  ]
}
```

These are model-tool arguments, not shell commands. `summary` skips the next snapshot; read again before issuing another action.

</details>

<a id="architecture"></a>

## 06 · Architecture and Project Layout

```mermaid
flowchart LR
    subgraph DSH["DeepSeek Harness"]
        UI["Native @ / menus and status dock"]
        Host["Host plugin and activity tracker"]
        Grants["Conversation grants and budgets"]
        Engine["Playwright engine"]
        Bridge["Loopback WebSocket / CDP relay"]
    end
    subgraph Browser["Existing Chrome / Edge"]
        Extension["Manifest V3 extension and isolated HUD"]
        Tabs["Logged-in HTTP/HTTPS and local tabs"]
    end
    UI <-->|"Strict Remote RPC"| Host
    Host --> Grants --> Engine
    Engine <-->|"CDP"| Bridge
    Bridge <-->|"Origin check and pairing token"| Extension
    Extension <-->|"Tab inventory and debugger"| Tabs
    Engine -->|"Snapshots, receipts, PNG paths"| Host
    Host --> Apps["App discovery, approval and desktop overlay"]
    Apps --> Structured["Official / community MCP and CLI"]
    Apps --> Desktop["Cua Driver desktop fallback"]
```

| Layer | Technology |
| --- | --- |
| DSH host plugin | Node.js 22+, JavaScript ESM, Cordis integration |
| Native client UI | React, DSH UI primitives (sidebar panel &amp; Dot-Matrix dock) |
| Browser engine | Playwright Core 1.64.0, Chrome DevTools Protocol |
| Site tools | `document.modelContext`, Ajv 8.20.0 schema validation |
| Local bridge | WebSocket (`ws`), Zod validation |
| Browser extension | Manifest V3, `chrome.tabs`, `chrome.debugger`, closed Shadow DOM HUD |
| App &amp; desktop control | Official MCP SDK 1.32.1, stdio / Streamable HTTP, literal CLI argv, Windows GDI+ layered overlay |
| Build &amp; checks | esbuild, Node.js test runner, GitHub Actions |

<details>
<summary>View repository structure</summary>

```text
src/
  host.js              Plugin lifecycle, tools, and conversation context
  client.js            Native @ and / menu data sources
  client-entry.js      Client entry point and React UI registration
  browser-panel.js     Native Pages / Apps / Diagnostics / Settings sidebar
  activity-model.js    Shared progress, dot-matrix pattern, and foreground-guard logic
  activity-tracker.js  Session-scoped activity state, steps, and stop handles
  activity-dock.js     Composer Dot-Matrix live status dock
  activity.js          CDP lifecycle bridge for the isolated browser HUD
  bridge.js            Pairing, extension relay, and CDP forwarding
  engine.js            Snapshots, batched actions, extraction, and screenshots
  annotations.js       Isolated element picker and acknowledged chat drafts
  diagnostics.js       Bounded in-memory diagnostic log
  network.js           Opt-in network request metadata capture
  apps/                App inventory, MCP/CLI discovery & approval, Cua Driver, and overlay.js
  manage.js            Local application and connector management UI
  webmcp.js            WebMCP discovery, routing, validation, and invocation
  grants.js            Conversation-scoped tab authorization
  protocol.js          Tab references and Remote RPC contract
  output.js            Serialized output budgeting
  vendor/              Adapted Playwright browser model
extension/             Manifest V3 extension, popup, and isolated-world HUD (activity.js)
scripts/               Build, browser integration, screenshot, and contract checks
test/                  Unit tests and fixtures
docs/                  Guides and component preview screenshots
cordis.patch.yml       DSH plugin registration and defaults
lib/                   Generated esbuild output (not committed to Git)
```

</details>

## 07 · Behavior Boundaries, Data, and Security

- **Authorization scope**: Browser tools only access tabs you referenced in the current conversation or explicitly enabled/selected under conversation browser access. Page content cannot grant permissions.
- **Snapshots &amp; cancellation**: Full snapshots are cached locally for cursor pagination. Reads, actions, and navigation can invalidate prior element refs. Operations on a tab run serially. Stopping an operation reports completed and uncertain steps rather than promising rollback.
- **Connection lifetime**: Idle timeouts detach the debugger without closing the tab and reconnect on the next read. Restarting the browser updates tab sessions, so reselect pages with `@`.
- **Data handling &amp; capture cleanup**: Pairing credentials and grants live in the local data directory, with screenshots under `captures/`. New `browser_capture` files in the default directory are indexed and retained for **24 hours or the latest 50 captures**, cleaned up on the next capture (unindexed, unrelated, or edited files are untouched; copy elsewhere to keep permanently). Annotation crops stay ordinary DSH chat attachments. Referenced excerpts enter model context; keep pairing files and private screenshots private. Purchases, deletions, and sensitive submissions require explicit user approval; the plugin adds no separate transaction dialog.
- **Local trust &amp; token revocation**: Approval links are minted over DSH's authenticated client channel; spoofed browser `Origin` headers cannot authorize pairing or management. This is not an OS isolation boundary against processes running under the same user account. Upgrades preserve existing tokens and there is no host-side per-browser revocation yet (extension **Unpair** removes only its own copy). To revoke all old tokens: stop DSH completely, move or delete `<DSH_HOME>/browser-tabs/pairing.json`, restart DSH, click **Unpair** in each trusted extension, and pair again via DSH `/browser` → **Connection settings** (no need to delete other local data or captures).

<details>
<summary>Development check commands</summary>

```sh
npm run build
npm test
npx playwright-core install chromium
npm run test:browser
npm run verify:dsh -- --asar "<path to DeepSeek Harness app.asar>"
```

CI runs unit tests on Windows and Linux plus isolated headless Chromium integration tests on Linux. Badges link to live workflow runs. Headless checks do not replace end-to-end validation against a daily browser profile and the native DSH UI.

</details>

<a id="faq"></a>

## 08 · Roadmap · FAQ · Contributing &amp; License

### Roadmap

Version `0.3.0` ships the Dot-Matrix live activity dock, unified browser/desktop visual overlays, element annotations, and MCP/CLI-first app control. Upcoming work focuses on broader real-world desktop app compatibility and connector configuration UX, with no fixed release dates promised. Report bugs or discuss ideas in [Issues](https://github.com/SheepofSheep/dsh-doyourweb/issues).

### FAQ

<details>
<summary>Do I have to keep the extension popup open?</summary>

No. Pair once and the extension reconnects in the background. You only need to reload it after updating extension files or changing ports.

</details>

<details>
<summary>Why are some open tabs missing from the list?</summary>

Only regular HTTP/HTTPS and authorized local `file://` tabs are exposed; browser-internal and incognito pages are excluded. If no tabs show up at all, verify the extension is enabled and paired.

</details>

<details>
<summary>What if port 43187 is already in use?</summary>

Do not enable both the npm copy and a local development copy of the plugin at once. Stop the duplicate bridge or update `port` in plugin settings and point the extension popup to the matching port.

</details>

<details>
<summary>What are the current limitations?</summary>

The companion extension is loaded unpacked rather than from a browser web store, and Firefox/Safari are not supported. Host API compatibility has been verified against DSH `0.2.0-rc.2`; other versions and native UI flows require their own verification.

</details>

### Contributing and License

Issues and pull requests are welcome. Include reproduction steps along with your DSH and browser versions, and strip tokens, private page content, and account data from any logs. Run the checks covering your changes before opening a PR.

Project code is licensed under [MIT](LICENSE). Playwright-derived code and Lucide artwork retain their respective licenses; see [NOTICE](NOTICE), [Apache-2.0](extension/APACHE-2.0.txt), and [ISC](extension/icons/LICENSE).
