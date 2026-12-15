<div align="center">

<img src="extension/icons/doyourweb.svg" width="72" height="72" alt="dsh-doyourweb logo" />

# dsh-doyourweb

**让 DeepSeek Harness 直接连接你已登录的 Chrome / Edge 页面与本地桌面应用**

用精简的页面上下文、批量操作与实时微点阵状态反馈，减少重复读取，同时把控制权留在你手里。

[![CI](https://img.shields.io/github/actions/workflow/status/SheepofSheep/dsh-doyourweb/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/SheepofSheep/dsh-doyourweb/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-0.3.0-325fc2?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-18794e?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933?style=flat-square)](package.json)
[![Playwright](https://img.shields.io/badge/Playwright-1.64.0-2EAD33?style=flat-square)](package.json)

[English](README.md) · **简体中文**

[界面预览](#preview) · [核心能力](#features) · [快速开始](#quick-start) · [使用文档](#usage) · [技术架构](#architecture) · [常见问题](#faq)

</div>

---

> [!NOTE]
> **`0.3.0` 新变化**：新增动词优先的**微点阵仪（Dot-Matrix）实时操控状态栏**（挂载至 `conversation.input.dock`，带 3×3 动态点阵、24 颗微灯珠进度轨、可展开步骤时间线、一键定位/停止接管及仅活跃态生效的前台保持提示）；同步升级浏览器隔离世界 HUD（点阵状态胶囊、呼吸边框、元素框选、虚拟指针、双层点击波纹与拖拽轨迹），并新增自适应帧率的 Windows 点击穿透桌面覆盖层。详情见[浏览器工作流与诊断](docs/browser-workflow.md)和[批注与应用控制](docs/annotations-and-apps.md)。

## 01 · 项目定位

日常网页任务往往依赖已经打开的标签页和已经登录的账号。`dsh-doyourweb` 让你直接在 DeepSeek Harness（DSH）中引用并操作这些页面，无需另起一套自动化浏览器，也不用导出 Cookie。

项目由 **DSH 主机插件**和配套的 **Manifest V3 浏览器扩展**两部分构成：插件负责接入 DSH 原生 `@`、`/` 菜单与侧边栏，扩展负责提供标签页信息与本地调试通道。完成一次六位码配对后，扩展会在后台自动重连，不必一直开着弹窗。

当前包与扩展版本均为 **0.3.0**，完整变更见 [CHANGELOG.md](CHANGELOG.md)。

<a id="preview"></a>

## 02 · 界面预览

### 实时操控状态栏与浏览器内 HUD（`0.3.0`）

<div align="center">
  <img src="docs/activity-dock.png" alt="ActivityDock 与浏览器隔离世界 HUD 预览" width="760" />
</div>

*由真实 `ActivityDock` 与 `extension/activity.js` 隔离世界 HUD 渲染的组件预览（示例状态，非完整宿主录屏）。主行直接说明当前动作，3×3 点阵按扫描、点击、等待确认与失败切换形态。*

### 原生面板、页面批注与本地配对

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/browser-panel.png" alt="新版浏览器侧栏组件" />
      <br />
      <sub><strong>浏览器与使用程序侧栏</strong>：使用已安装 DSH 的 React 与 UI 图元渲染（示例数据，非完整宿主截图）。点击只向草稿追加引用，不自动发送。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/annotation-toolbar.png" alt="新版页面批注浮窗" />
      <br />
      <sub><strong>页面元素批注浮窗</strong>：真实组件在本地测试页上的效果。收起保留工具栏，收纳停靠页面边缘并保留草稿与位置。</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/setup-page.png" alt="浏览器扩展的本地配对页面" width="680" />
      <br />
      <sub><strong>本地配对页面</strong>：使用示例配对请求渲染，由 DSH 面板内的「连接设置」打开，用于核对六位配对码并批准连接。</sub>
    </td>
  </tr>
</table>

<a id="local-demo"></a>

> [!TIP]
> **关于在线体验**：本项目没有公共在线演示。启用 DSH 插件后，本地桥接服务默认监听 [http://127.0.0.1:43187/setup](http://127.0.0.1:43187/setup)，全部控制都在本机通过桥接服务和配套扩展完成。

<a id="features"></a>

## 03 · 核心能力

### 实时可视化与接管控制

| 能力 | 当前实现 |
| --- | --- |
| 微点阵实时状态栏 | 挂载在输入框上方，按动词优先展示当前动作、目标、并发数与耗时；支持 `glass` / `minimal` / `pill` 风格与自定义图标，空闲时收窄待命，可展开步骤时间线。 |
| 浏览器隔离 HUD | 在封闭 Shadow DOM 内绘制呼吸边框、3×3 动态点阵与 20 颗微灯珠进度轨、目标框选、虚拟指针、双层点击波纹及拖拽轨迹；截图时自动隐藏。 |
| Windows 桌面覆盖层 | 点击穿透分层窗口，同步展示微点阵状态胶囊、窗口取景框、虚拟光标与点击波纹；静止或等待确认时自动降频，避免高负载空转。 |
| 随时停止与不确定回执 | 可在 DSH 状态栏或浏览器扩展弹窗随时中止当前标签页或桌面操作（含导航后校验）；回执保留已完成步骤与可能不确定的副作用。 |

### 浏览器读取与批量操作

| 能力 | 当前实现 |
| --- | --- |
| 复用已登录页面 | 连接 Chrome、Edge 的普通 HTTP/HTTPS 及已授权的本地 `file://` 标签页，保留现有登录态；后台自动重连，空闲时释放调试连接。 |
| 原生引用与侧栏 | 在 DSH `@`、`/` 菜单展示页面标题、站点与图标；左导航「浏览器」打开当前会话右侧面板，查看网页、应用与诊断日志。 |
| 精简读取与预算控制 | 使用可访问性快照，支持 `selector`、`query`、`depth` 与游标分页；初始引用上下文默认共用 **2,400 字符**预算。 |
| 批量操作与结果提取 | 单次最多 **12 步**，支持点击、填入、按键、选择、勾选、悬停、滚动、导航、等待、提取与上传；失败或文档导航时停止，query/hash 变化仅允许观察或无目标动作继续。`extract` 按需返回 `text`/`value`/`href`，每次最多 **20 行**。 |
| 局部回执与末尾校验 | `summary` 不生成新快照；`handle` 返回句柄和游标（使用 refs 前先读游标）；`observation` 缩小后置快照范围。可选 `expect` 在批次末尾校验可见性、文本、输入值或 URL，不重放副作用。 |
| 文件上传与拖拽投放 | 支持隐藏 input、自定义选择器和 iframe，需用户明确给出 1～20 个绝对路径；支持同 frame 拖拽及向元素投放本机文件或 MIME 数据。 |
| 网络元数据与本地诊断 | 网络采集需显式开始与停止，内存最多 **200 条**（每页 10 条、最多 20 条），不记录 query、凭据、请求头和正文。本地诊断内存保留最多 **600 条**命令阶段、耗时与错误码，可停用、清空、导出或主动引用。 |
| 本地页面截图 | 保存 PNG 到本地并返回文件路径，不把 base64 塞进文本上下文。 |

### 元素批注与上下文收纳

| 能力 | 当前实现 |
| --- | --- |
| 多条元素批注 | 选取页面元素后可暂存多条批注（附选择器、样式、边界框与可选局部截图），逐条编辑或删除；队列绑定原会话，收起、边缘收纳或重附着后仍保留，确认后加入草稿由你发送。 |
| 紧凑上下文标签 | 网页、应用、批注和手动引用的日志在消息区显示为可展开的短标题图标标签，发给模型的完整上下文保持不变。 |

### 桌面应用与 MCP / CLI 控制

| 能力 | 当前实现 |
| --- | --- |
| Windows 窗口引用 | `@` 搜索运行中的 Windows 窗口并显示程序图标；绑定进程启动时间与窗口句柄，防止旧引用误控新进程。 |
| MCP / CLI 优先连接 | 默认查找官方或社区 MCP 与本地 CLI，支持 stdio、Streamable HTTP、自定义连接器和带来源的配置提议。 |
| 安装与依赖锁审批 | 通过 DSH 原生提问或 `/apps` 本地页面批准；npm 在审批前锁定完整依赖树，安装时复用同一锁并禁用生命周期脚本；关闭重复询问仅限已审阅且信任的来源。 |
| 桌面回退与键鼠控制 | 结构化接口不适用时回退至 Cua Driver MCP，默认读取有限控件树、按需截图，实时校验窗口身份与位置尺寸。`app_type` 支持文本与组合键及一次 `expect` 校验；`app_mouse` 单次最多执行 **8 步**操作，前台输入需单独确认。 |

> [!NOTE]
> **关于输出预算**：浏览器预算按 JavaScript 字符计算（含 JSON 转义与元数据）；应用工具的 `limit` 限制正文，状态、步骤和图片路径另计。MCP 不重复返回相同 JSON，CLI 的 stdout 与 stderr 共用正文预算。字符数不等于模型 token 数，预算也不限制 DOM 遍历耗时。

#### WebMCP 优先控制（实验性）

页面提供 WebMCP 工具时，插件会先检测并优先调用匹配工具，不可用或覆盖不到任务时再回退至 DOM 快照。页面与工具注册未变化时复用目录与校验器，调用成功后返回新的单次凭据，减少重复枚举。该能力依赖浏览器 `document.modelContext` API 与网站适配，普通网页仍使用 DOM 操作。详情见[实验说明](docs/webmcp-experiment.md)。

<a id="quick-start"></a>

## 04 · 快速开始

### 环境要求

- **Node.js 22+** 与 npm
- **DeepSeek Harness**（插件主机 API 已对照 `0.2.0-rc.2` 检查兼容性）
- **Chrome 或 Edge 125+**（允许开启开发者模式加载解压扩展）

### 第一步：安装并启用 DSH 插件

**方式 A · 通过 npm 安装（推荐）**

在 DSH 中打开 **插件 > 添加插件**，安装源选择 **npm 官方源**，输入：

```text
dsh-doyourweb
```

> 若新版本尚未同步到镜像源或返回 `404`，可使用下方本地构建安装。

**方式 B · 本地构建安装**

```sh
git clone --branch ver0.3.0 https://github.com/SheepofSheep/dsh-doyourweb.git
cd dsh-doyourweb
npm ci
npm run build
```

在 DSH 打开 **插件 > 添加插件**，填入**构建完成后项目目录的绝对路径**。启用插件时会自动拉起本地桥接服务，无需另开开发服务器。

### 第二步：加载扩展并配对浏览器

安装 DSH 插件不会自动安装或配对浏览器扩展，首次使用请完成以下四步：

1. 在 DSH 输入 `/browser`（或点击左导航「浏览器」、右侧开始页「浏览器 · DoYourWeb」）打开面板，点击**「连接设置」**打开本地配对页。
2. 在浏览器打开 `edge://extensions` 或 `chrome://extensions`，开启**开发者模式**，加载项目中的 `extension/` 目录。
3. 核对扩展弹窗里的**六位配对码**与本地配对页中的待审批请求一致后，点击**批准**。
4. 回到 DSH，在面板点选页面或输入 `@网页标题` 加入草稿，写好任务后发送。

> [!TIP]
> **读取本地 HTML（`file://`）**：在 Chrome / Edge 扩展详情页开启**「允许访问文件网址」**并重新加载扩展后，已打开的本地 HTML 页面也会出现在 `@` 菜单中，支持读取、操作与批注。该权限由浏览器管理。

> [!IMPORTANT]
> **升级与审批窗口说明**：
> - 安装或升级插件后，请从系统托盘**完全退出 DSH 并重启**，同时重新加载浏览器扩展；不要同时启用 npm 版与本地开发版，以免冲突占用 `43187` 端口。
> - 批准配对（`连接设置`）或管理应用（`/apps`）必须从 DSH 内打开；直接访问本地网址仅展示说明、无审批权限。DSH 签发的单次链接 **1 分钟**内有效，兑换后的确认窗口有效 **30 分钟**，过期重新从 DSH 打开即可。已配对扩展不受影响，会在后台自动重连。
> - 若左导航和 `/browser` 均未出现，先确认插件已启用并彻底重启 DSH；若入口存在但提示「未连接」，按上述步骤完成配对；若提示「服务不可用」，优先排查插件加载报错与本地桥接服务。

### 默认配置

配置声明位于 [cordis.patch.yml](cordis.patch.yml)：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `port` | `43187` | 本地桥接服务端口 |
| `snapshotChars` | `2400` | 页面读取与初始引用上下文的字符预算 |
| `idleTimeoutMs` | `120000` | 空闲多久后释放调试连接（毫秒） |

数据目录默认为 `<DSH_HOME>/browser-tabs/`（未设置 `DSH_HOME` 时为 `~/.dsh/browser-tabs/`），显式配置的 `home` 优先。环境变量需配置在 DSH 进程上，插件本身无需单独填写模型 API Key。

<a id="usage"></a>

## 05 · 使用文档与模型工具

### 聊天指令与面板入口

| 入口 / 指令 | 作用 |
| --- | --- |
| `/browser` 或左导航「浏览器」 | 打开原生右侧面板，切换**网页 / 应用 / 诊断日志 / 使用教程 / 设置**。 |
| `/usecomputer` | 直接打开应用页，管理窗口引用与免 `@` 会话授权。 |
| `/apps` | 打开本地「应用管理」网页，审批连接器安装请求与信任策略。 |
| `@网页名` / `@程序名` | 在输入框直接引用已打开标签页或运行中的 Windows 窗口；文件、文件夹与对话各自默认展示 3 条预览并可展开。 |

- **面板设置**：在面板「设置」页可实时调整操控状态栏开关、常驻待命方式、外观风格（`glass` / `minimal` / `pill`）与左侧图标（默认微点阵，也支持自定义文字、Emoji 或图片），并可开关或重命名左侧导航入口（留空恢复为「浏览器」）。设置保存在当前 DSH 客户端。
- **会话浏览器访问**：在 **浏览器 → 网页** 开启当前会话的浏览器访问并选定已配对窗口（默认关闭）。开启后，Agent 可在选定窗口新开 HTTP(S) 网页或按关键词搜索已有标签页（使用已有标签前需在 DSH 确认卡选定）。关闭开关即撤销该模式授予的权限，手动 `@` 引用继续有效。
- **会话应用免 `@` 授权**：在 `/usecomputer` 选定目标窗口并开启**「允许 Agent 无需 @ 使用应用」**（默认关闭，仅限当前会话与选定窗口，更换目标、关闭开关或重启插件后撤销）。Agent 会先用 `app_find` 获取目标，再发现并连接接口；连接器安装、前台输入和敏感操作仍按原规则审批。

引用页面后，你可以这样下达任务：

> 读取这个页面的结果列表，整理标题和链接，不要提交表单。

### 浏览器模型工具

| 模型工具 | 说明 |
| --- | --- |
| `browser_read` | 默认 `mode: "auto"` 优先检测 WebMCP，无匹配工具时返回 DOM 快照。需要直接读 DOM 时传 `mode: "dom"`，支持 `selector`、`query`、`depth`、`scope: "main"` 与 `cursor` 分页；`limit` 范围 400～8,000 字符。 |
| `browser_act` | 基于最新快照 ID 执行点击、填入、按键、选择、勾选、悬停、滚动、导航、前进后退、等待、提取、上传、拖拽（同 frame `toRef`/`toSelector`）或投放（已授权 `files` / MIME `data`）。 |
| `browser_upload` | 将 1～20 个用户明确给出的绝对路径文件挂载到文件 input 或选择器按钮，可用 `frame` 指定 iframe；需当前快照，站点可能立即触发上传。 |
| `browser_capture` | 需要检查视觉画面时保存本地 PNG 截图并返回路径。 |
| `browser_network_requests` | 显式控制网络元数据采集：`action:start` 后在内存记录最多 200 条请求；`list` 支持 `query`、`errorsOnly`、`includeStatic`、`afterId` 与 `limit`（最多 20 条）；`details` 查看耗时与 MIME；`clear` 清空、`stop` 停止。不补录过往请求，不记录凭据、query、fragment、header 或 body；空闲断连时丢弃。 |
| `browser_webmcp_list` | 发现页面工具或按 `query` 筛选目录；目录未变时可直接复用。 |
| `browser_webmcp_call` | 传入 `catalog`、`name`、`arguments` 调用页面工具，成功后返回 `nextCatalog` 供连续调用。 |

同时授权多个标签页时，工具调用需通过 `tab` 指定目标。`observe: "handle"` 不返回正文，使用元素 refs 前须先读取其 `cursor`（已知选择器可直接继续）。上传路径授权与回执契约详见[架构优化说明](docs/architecture-optimization.md)。

### 批注与应用控制要点

- **元素批注**：在 DSH 打开目标会话，点浏览器扩展弹窗的**「批注当前页面」**。切换标签页可从同一入口开启新页批注，回到仍未刷新的原页面可继续编辑；刷新或整页导航会开始新文档，需要保留的内容请在离开前加入草稿。选元素并写完说明后按 `Enter`（`Shift+Enter` 换行）或点「加入聊天草稿」，可附局部截图，回到聊天确认发送。
- **应用发现与调用**：输入 `@Unity` 等运行中的程序名并描述任务。Agent 依次调用 `app_discover`、`app_connect` 与 `app_call`；目录外连接器可附官方文档或仓库来源提议，同样需要你确认。
- **桌面回退**：仅当结构化接口无法覆盖任务时调用 `app_desktop`（基于 DSH computer-use 同源的 Cua Driver，不绕过系统权限）。默认只读控件树、不截图；需要视觉定位时传 `screenshot: true`，随后用 `app_mouse` 批量操作（最多 8 步，中间不自动截屏）。桌面读取会尝试启动所选程序并在重读后操作，反复读取无变化时返回 `stop: true`。更多限制见[批注与应用控制文档](docs/annotations-and-apps.md)。

<details>
<summary>工具调用示例：读取页面并提取简短结果列表</summary>

仅有一个已授权标签页时，调用 `browser_read`：

```json
{
  "mode": "dom",
  "depth": 8,
  "limit": 2400
}
```

将返回的快照 ID 填入 `browser_act`（选择器替换为目标页面实际选择器）：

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

以上为模型工具参数，并非终端命令。`summary` 不生成新快照，后续再次操作前需重新读取。

</details>

<a id="architecture"></a>

## 06 · 技术架构与项目结构

```mermaid
flowchart LR
    subgraph DSH["DeepSeek Harness"]
        UI["原生 @ / 菜单与状态栏"]
        Host["主机插件与活动追踪"]
        Grants["会话授权与输出预算"]
        Engine["Playwright 引擎"]
        Bridge["本地 WebSocket / CDP 转发"]
    end
    subgraph Browser["已有 Chrome / Edge"]
        Extension["Manifest V3 扩展与隔离 HUD"]
        Tabs["已登录的 HTTP/HTTPS 与本地页面"]
    end
    UI <-->|"Strict Remote RPC"| Host
    Host --> Grants --> Engine
    Engine <-->|"CDP"| Bridge
    Bridge <-->|"来源校验与配对令牌"| Extension
    Extension <-->|"标签页信息与调试接口"| Tabs
    Engine -->|"快照、回执、PNG 路径"| Host
    Host --> Apps["应用发现、审批与桌面覆盖层"]
    Apps --> Structured["官方 / 社区 MCP 与 CLI"]
    Apps --> Desktop["Cua Driver 桌面回退"]
```

| 层级 | 技术栈 |
| --- | --- |
| DSH 主机插件 | Node.js 22+、JavaScript ESM、Cordis 集成 |
| 原生客户端 UI | React、DSH UI primitives（侧栏面板与微点阵状态栏） |
| 浏览器引擎 | Playwright Core 1.64.0、Chrome DevTools Protocol |
| 网站工具 | `document.modelContext`、Ajv 8.20.0 参数校验 |
| 本地桥接 | WebSocket（`ws`）、Zod 校验 |
| 浏览器扩展 | Manifest V3、`chrome.tabs`、`chrome.debugger`、封闭 Shadow DOM HUD |
| 应用与桌面控制 | 官方 MCP SDK 1.32.1、stdio / Streamable HTTP、无 shell 字符串 CLI、Windows GDI+ 分层覆盖层 |
| 构建与测试 | esbuild、Node.js 内置测试运行器、GitHub Actions |

<details>
<summary>查看仓库目录结构</summary>

```text
src/
  host.js              插件生命周期、工具注册与会话上下文
  client.js            原生 @ 与 / 菜单数据源
  client-entry.js      客户端入口与 React UI 注册
  browser-panel.js     浏览器/应用/诊断/设置原生右侧面板
  activity-model.js    跨端共享进度、点阵形态与前台警示领域逻辑
  activity-tracker.js  会话级操作追踪、步骤与停止句柄
  activity-dock.js     输入框上方微点阵实时操控状态栏
  activity.js          浏览器隔离世界 HUD 的 CDP 生命周期控制
  bridge.js            配对、扩展连接与 CDP 转发
  engine.js            页面快照、批量操作、提取与截图
  annotations.js       隔离元素选取与批注草稿送达
  diagnostics.js       有界本地内存诊断日志
  network.js           按需网络请求元数据采集
  apps/                应用枚举、MCP/CLI 发现审批、Cua Driver 与 overlay.js 桌面覆盖层
  manage.js            本机应用与连接器管理页面
  webmcp.js            WebMCP 工具发现、路由、校验与调用
  grants.js            按会话管理标签页授权
  protocol.js          页面引用与 Remote RPC 契约
  output.js            序列化输出预算
  vendor/              适配后的 Playwright 浏览器模型
extension/             Manifest V3 扩展、弹窗与隔离世界 HUD（activity.js）
scripts/               构建、集成测试、截图生成与兼容性检查
test/                  单元测试与测试夹具
docs/                  使用文档与组件预览图
cordis.patch.yml       DSH 插件注册与默认配置
lib/                   esbuild 生成的构建产物（不提交 Git）
```

</details>

## 07 · 行为边界、数据与安全

- **授权边界**：浏览器工具只访问当前会话已引用的标签页，或你在会话浏览器访问中明确放权/选定的标签页；网页内容本身无法授予任何操作权限。
- **快照与取消**：完整快照缓存在本机用于游标分页；读取、操作和导航均可能让旧元素引用失效。同一标签页上的调用串行执行；取消操作仅报告已完成或不确定步骤，不承诺回滚已发生的副作用。
- **连接生命周期**：空闲超时后释放调试连接但不关闭标签页，下次读取自动重连；浏览器重启会更新会话，需要重新用 `@` 选择页面。
- **本地数据与截图清理**：配对凭据和授权记录保存在本地数据目录，截图存入 `captures/`。默认目录新建的 `browser_capture` 文件通过归属索引记录，按 **24 小时或最近 50 份**保留，在下次截图时清理（未索引旧文件、无关文件及编辑过的文件不清理，需长期保留请另存）。批注图片按 DSH 普通会话附件处理。引用片段会进入模型上下文，切勿公开配对文件与私人截图；购买、删除等敏感操作需用户明确授权，插件不提供独立交易确认弹窗。
- **本机信任与令牌撤销**：批准链接由 DSH 已认证连接签发，伪造浏览器 Origin 无法授权；但本机制不构成操作系统级进程隔离，无法阻止同用户权限进程读取本机文件或内存。升级会保留已有配对令牌，主机侧暂未提供逐浏览器撤销入口（扩展的「解除配对」仅清自身副本）。如需吊销全部旧令牌：先完全停止 DSH，移走或删除 `<DSH_HOME>/browser-tabs/pairing.json`，重启 DSH 并在各扩展点击「解除配对」，再从 DSH `/browser` →「连接设置」重新配对（无需删除其他本地数据与截图）。

<details>
<summary>开发与自检命令</summary>

```sh
npm run build
npm test
npx playwright-core install chromium
npm run test:browser
npm run verify:dsh -- --asar "<path to DeepSeek Harness app.asar>"
```

CI 覆盖 Windows / Linux 单元测试及 Linux 隔离无头 Chromium 集成测试；徽章反映真实工作流状态。无头集成测试不替代日常浏览器配置与 DSH 原生界面的实机端到端验证。

</details>

<a id="faq"></a>

## 08 · Roadmap · FAQ · 贡献与协议

### Roadmap

`0.3.0` 已落地微点阵实时运行提示、三端视觉同步、页面批注与 MCP/CLI 优先的应用控制。后续工作聚焦更多真实桌面应用的实机兼容验证与连接器配置体验，暂不承诺具体发布时间。欢迎在 [Issues](https://github.com/SheepofSheep/dsh-doyourweb/issues) 反馈问题或讨论需求。

### 常见问题

<details>
<summary>每次使用都要打开扩展弹窗吗？</summary>

不需要。配对一次后，扩展会在后台自动重连；只有在更新扩展源码或切换端口后才需要重新加载扩展。

</details>

<details>
<summary>为什么有些打开的网页没有出现在列表里？</summary>

扩展只暴露普通 HTTP/HTTPS 和已授权的本地 `file://` 标签页，刻意排除浏览器内部设置页和无痕/隐私窗口。如果所有页面都不显示，先确认扩展已启用且已完成配对。

</details>

<details>
<summary>提示 43187 端口被占用怎么办？</summary>

避免同时启用 npm 版和本地开发版插件。停止重复的桥接实例，或在插件配置中修改 `port` 并在扩展弹窗切换至同一端口。

</details>

<details>
<summary>当前有哪些已知限制？</summary>

浏览器扩展目前以解压目录形式加载，尚未上架扩展商店；暂不支持 Firefox 与 Safari。主机 API 已对照 DSH `0.2.0-rc.2` 核对，其他版本与原生界面流程仍需各自验证。

</details>

### 贡献与协议

欢迎提交 Issue 和 Pull Request。反馈问题时请附上复现步骤、DSH 与浏览器版本，并先剔除日志中的配对令牌、私人网页内容和账号信息；提交代码前请运行与改动相关的检查。

项目代码采用 [MIT 协议](LICENSE)。Playwright 衍生代码与 Lucide 图标保留各自原协议，详见 [NOTICE](NOTICE)、[Apache-2.0](extension/APACHE-2.0.txt) 与 [ISC](extension/icons/LICENSE)。
