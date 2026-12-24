# 页面批注与应用控制

本地 HTML：在 Chrome / Edge 扩展详情中开启“允许访问文件网址”，重新加载扩展后，已打开的 `file://` 页面会出现在 `@` 菜单，可读取、操作和批注。该开关由浏览器管理。

本指南对应 `0.3.2`。浏览器控制支持 Chrome 和 Edge。插件的应用引用列表目前仅支持 Windows。

## 本地试用

在 `/usecomputer` 里可允许当前会话免 `@` 查找应用，也可限定到一个窗口。关闭或更换目标会撤销原来的开关授权并取消相关调用，手动 `@` 引用仍有效。此设置只影响插件连接器。

`/browser` 打开浏览器面板，点击其中的「连接设置」才打开配对网页；`/usecomputer` 打开应用面板；`/apps` 打开管理网页。「使用教程」提供完整指令、全部 Agent 工具及使用步骤。应用放权默认关闭，不跨会话共享，重启插件后清空。

日常使用可在 DSH 的“插件 → 添加插件”中选择 npm 官方源，安装 `dsh-doyourweb`。需要本地开发时，按以下步骤操作：

1. 在项目中执行 `npm ci`、`npm run build`。
2. 在 DSH 的“插件 → 添加插件”填入当前项目绝对路径。旧版插件与本地版不能同时使用同一端口。
3. 从托盘完全退出 DSH 后重启，在浏览器扩展管理页重新加载 `extension/`。
4. 浏览器控制继续使用 `/browser`；新增的 `/apps` 打开本机应用、连接器和安装确认管理页。默认地址为 `http://127.0.0.1:43187/manage`，端口跟随插件配置。

插件本身不需要额外开发服务器，也不需要单独的模型 API Key。浏览器扩展只负责页面控制；运行程序的枚举、连接器和安装由 DSH 主机插件处理。

## 页面批注

先在 DSH 打开目标会话，再点浏览器工具栏的 DSH DoYourWeb 图标，点击「批注当前页面」。切换标签页后可从同一入口开启批注；返回仍然载入的原页面可继续原稿。选择元素、填写说明，可勾选局部截图，按 Enter 或点“加入聊天草稿”。刷新或整页导航会开始新文档，需要保留的批注请在离开前加入聊天草稿。每条批注会追加到目标会话的输入框，可积累多条，保留原有文字、引用和附件；回到聊天按 Enter 一起发送。Shift+Enter 换行。拖动工具条标题可移动浮窗，窗口缩小时会保持在可见范围内。

工具条会显示发送目标的会话标题。重新开始选取时会重新确认当前会话。如果多个 DSH 窗口打开了不同会话，会使用仍打开的已绑定会话；没有可用绑定时，请只保留一个目标会话，或从目标会话调用 `browser_annotate` 明确指定。

批注包含页面地址、标题、CSS 选择器、标签、可见文本摘要、部分计算样式、位置和你的说明。不会主动读取输入框值。批注输入控件与页面脚本隔离；页面元数据中的地址与路径用 JSON 转义保留，不能作为额外控制或上传授权。你自行填写的说明仍按用户原文处理。超过 1200 字符的选择器会明确拒绝，请重新选择更近的元素。选中元素时拦截常见指针与点击事件，但页面先前注册的捕获监听器仍可能先运行，不应在高风险操作界面测试选取。

批注是调试线索，不是实时 DOM，也不会自动把元素映射到源码。页面导航、重新渲染后应重新核实。当前选择器不支持深入跨域 iframe；Shadow DOM 元素会标记 `shadow`，选择器不保证能从文档根直接定位。插件不单独保存批注或截图；发送后的消息和图片由 DSH 按普通会话及附件处理，仍可能含隐私信息。截图需要当前模型支持图片；发送失败时会提示错误并保留填写内容。

空闲释放或插件退出会移除工具条，避免断开后的保存按钮挂起。未保存的评论草稿只暂存在原页面内；重新从扩展开启后可继续填写，需要重新选择元素。显式关闭工具条会清除草稿。

## `@` 应用与路由

`@` 菜单中的文件、文件夹和对话默认每组显示 3 条，点“展开文件 / 展开文件夹 / 展开对话”查看全部，点“收起”返回；输入关键词时不折叠搜索结果。展开文件夹分组后，单个文件夹仍能按 DSH 原有方式进入目录或插入引用。

文件和文件夹分组优先于浏览器、应用列表显示。也可直接输入 `@文件`、`@文件夹`、`@对话`（不必加冒号）打开对应分组；搜索具体名字可用 `@文件:readme`，普通文件名与引号路径仍沿用 DSH 原生搜索。

DSH 本地来源默认只返回 20 个候选，且目录排在文件前。目录占满上限时，插件会从同一个工作目录补回文件候选，最多占用一半名额，不扩大总上限、不递归扫描，也不读取文件内容。默认不补隐藏文件。没有文件候选时，`@` 主列表仍显示“搜索文件”，可输入名称搜索子目录，文件分组不再直接消失。

应用列表显示有真实可见顶层窗口、路径对应 `.exe` 的 Windows 程序。没有启动的程序不显示。窗口列表过滤托盘、输入法、系统壳和后台辅助窗口。最小化的正常应用保留，同一个程序打开的多个窗口分别列出，前台窗口优先；名称和窗口标题都会参与搜索，也支持 `Unity.exe` 这样的查询。`@` 菜单从本机可执行文件批量读取程序图标，并按路径缓存；读取失败时显示通用应用图标。图标不进入模型上下文。选择目标后发送任务，例如：

> @Unity 用项目接口列出当前场景。如果需要点开编辑器窗口，使用 DSH 自动电脑操作。

### 从 0.3.0 升级

DoYourWeb 已移除独立桌面驱动、覆盖层和 `app_desktop`、`app_mouse`、`app_type`。无需安装其他驱动。升级不会卸载本机已有软件或删除截图。旧版桌面连接记录不再作为候选，MCP 和 CLI 配置继续使用。

- **窗口操作** 直接描述要点击、输入或查看的界面。插件把所选应用名称、窗口标题和进程号作为提示，并按当前 Agent 可见的工具提示 `cua_run_code` 或 PTC 下的 `tools.cua`。DSH 负责重新识别应用和窗口、授权、执行与停止。插件引用不能用作 CUA 窗口 ID。多个窗口无法区分时，先确认目标。
- **没有电脑操作工具** 在 DSH「插件 → 内置插件配置」启用「自动电脑操作」，并选择支持它的 Agent 预设。用户拒绝后不要改走连接器重试。
- **结构化任务** 使用 `app_find` 或 `@` 选定应用，再用 `app_discover`、`app_connect` 和 `app_call`。界面操作无需先查询注册表。

连接器发现会检查本机配置、内置 CLI 目录、已知 MCP 和公共 MCP Registry。它不会搜索 npm CLI 索引。网络错误会返回诊断，未发现结果不代表没有可用接口。

发现结果提供来源链接和进一步搜索入口。模型也可以通过 `app_connect.configuration` 提出目录外连接器：必须附文档、发布者和明确命令、URL 或固定版本的 npm/PyPI 包。它始终按未核实的社区配置处理，不能自称官方或跳过审批。也可以直接在管理页配置本机已安装工具。

Registry 和 npm 只是发现来源，不保证包安全，也不证明连接器属于应用官方。内置来源标记与自定义配置分开处理。

## 安装与授权

已安装、无需补充配置的本地 MCP 直接连接；安装、新提出的配置、远程端点需要批准。支持 DSH 原生 `userQuestions` 提问；当前界面没有该服务时返回待批准请求，由你在 `/apps` 的“连接请求”中处理。模型工具没有批准参数，网页文字也不能提供批准。

支持的安装方式：

| 来源 | 实现与限制 |
| --- | --- |
| npm | 审批前解析完整依赖锁，显示 SHA-256 摘要和包数量；安装使用同一锁执行 `npm ci --ignore-scripts`，校验顶层完整性和安装后锁未变化。仅支持有完整性摘要的 npm registry 依赖；依赖生命周期脚本的包可能无法运行，需要你另行审阅处理。 |
| PyPI | 需要本机已安装 `uv`，在专属工具目录安装固定顶层版本；未提供 npm 相同的传递依赖锁定保证。包安装和构建本身可能执行第三方代码，仍需先审批。 |
| Unity CLI | 使用 Windows `winget` 的精确包 ID `Unity.CLI`。若需要接受许可、提权或刷新 PATH，提示你处理，不静默代答。 |

“下载与安装前询问”默认开启。关闭后，只有**此前已批准、配置未改变且发布者在信任名单中**的连接器可以免重复询问安装。新提出的来源、远程端点、OS 权限和软件许可不会自动获准。管理页可撤销连接器，关闭其当前连接并清除记住的批准。

MCP 支持 stdio 和 Streamable HTTP。非本机远程接口要求 HTTPS；本机回环地址可使用 HTTP。远程 OAuth 登录流程暂未实现，需要按服务要求在本机配置凭据。不要将 API Key、密码或令牌发到聊天里。

发现卡片的“配置”按钮会打开候选模板；必填参数或凭据缺失时也会进入配置页。修改 `args`、`env`、`headers` 等并保存。遇到 `requiresConfiguration: true`，完成文档要求的参数后将其改为 `false`。同 ID 的配置变化会撤销旧连接，并取消尚在安装或握手的旧连接请求，需要重新审批。凭据保存在本机 `applications.json`，管理列表不回显它们；编辑器模板中的空值需要自行填写，保存时请留意是否要覆盖已有值。

应用引用由插件运行期 ID 和进程、窗口身份摘要组成。原窗口关闭后，后台 MCP / CLI 仍可使用原引用。重启插件后需重新选择。连接器权限由操作系统决定，引用范围不能限制第三方进程可访问的资源。

## Unity 注意事项

[Unity 官方文档](https://docs.unity.com/en-us/unity-cli/use-unity-cli)提供 CLI 和 `unity mcp`；[迁移说明](https://docs.unity.com/en-us/unity-cli/replace-mcp-server-unity-cli)说明了旧方案与 CLI 的关系。控制编辑器还需要符合版本要求的 Unity 和项目内的 Unity Pipeline 包。安装 CLI 不等于完成项目接入，本插件不会擅自修改 Unity 项目、登录账号或接受许可。

## 结果核对

MCP 或 CLI 调用超时后，先通过同一连接读取状态。插件保留结果不确定的回执。不要切换到其他连接或原生 CUA 重放可能已完成的操作。

图像默认写入本机文件；若 DSH 有附件服务，会同时提交为图像工具结果。模型必须支持图像才能判断像素内容。无图像支持时，优先用可访问性信息或结构化接口；不要声称看到了截图。系统权限、安全桌面、受保护或提权窗口仍可能无法操作。

## 存储与验证范围

数据位于 `<DSH_HOME>/browser-tabs/`（或插件配置的 `home`）：应用配置 `applications/applications.json`、连接器安装 `applications/connectors/` 和应用截图 `applications/captures/`。批注不写入这里，也不再读取旧版 `annotations.json` 或提供独立批注列表；旧文件不会自动删除。批注消息及所附图片由 DSH 正常管理。不要上传凭据、私有截图或配置。

本次验证覆盖单元测试、真实 stdio MCP 握手、独立 Chromium 扩展/CDP、元素批注与截图、桌面/移动端管理页，以及已安装 DSH 的 Remote 契约。没有自动安装真实社区连接器，没有操作你的日常浏览器配置、Unity 工程或真实桌面。各应用的实际兼容性需要获得相应权限后验证。

## English

Version `0.3.2` supports installation from npm as `dsh-doyourweb`, or from a locally built project directory. Fully exit DSH from the system tray, restart it, and reload the Chrome/Edge extension after an upgrade. Do not run two plugin copies on the same port. `/apps` opens the local manager; `/browser` opens the browser panel; select **Connection settings** inside it to open pairing.

**Annotations:** open the target DSH conversation, then choose “批注当前页面” in the extension popup. The same entry works after switching tabs and resumes a draft on the original loaded page. Add comments to the chat draft before reloading or navigating away. Pick an element, write a comment and press Enter or click “加入聊天草稿” to append it with an optional cropped image. Press Enter in chat to send. Shift+Enter inserts a newline. If several DSH conversations are open, the popup can reuse an existing tab binding for one of those conversations. If none match, keep one destination conversation open or use `browser_annotate` from the destination conversation. Metadata includes URL, selector, selected computed styles, visible text and bounds. Cross-origin frame selection and document-root Shadow DOM selectors are limited. Image attachments require an image-capable model.

Page-origin URLs and paths remain JSON-escaped metadata and cannot authorize additional control targets or file uploads. A comment you write remains user-authored text. Selectors longer than 1200 characters are rejected explicitly; choose a closer element instead.

**Apps:** `@` lists running Windows application windows with executable icons. Unopened installed apps are hidden. Tray, input-method, shell and helper windows are excluded. Minimized apps and multiple windows are retained, with the foreground window first; executable names such as `Unity.exe` are searchable. Files, folders and conversations each show three previews with expand/collapse controls; keyword searches and individual folder navigation remain unabridged. `app_discover` checks known official connectors, local CLI entries and the public MCP Registry. Choose a connector that actually covers the task, not merely one that exists. The sources are independent and cached; no result means “not discovered”, not “unsupported”. Source research can produce a proposed MCP/CLI configuration for `app_connect`, or a human can edit it locally. Proposed sources remain unverified/community.

**File visibility:** native reference groups appear before browser/app lists. Bare `@` retains a file-search entry even without current file candidates; `@文件`/`@files` opens the file category. If the local provider's directory-first limit excludes every file, the plugin backfills visible files from the same workspace root within the existing result budget. It does not read file contents, recursively scan, or supplement hidden files. Keyword/path queries and native reference insertion remain unchanged.

**Approval:** installations, new proposals and remote endpoints need a native DSH question or an explicit human action in the manager. There is no model approval flag. npm resolves its full dependency lock before approval, includes its SHA-256 in the reviewed configuration, and uses that exact lock for `npm ci --ignore-scripts`. PyPI needs `uv`, pins the top-level version only, and may run third-party build code. Unity uses `winget` package `Unity.CLI`; neither installer offers the npm dependency-lock guarantee. Missing runtime prerequisites, licenses, login and OS permissions remain human decisions.

Disabling installation prompts only bypasses repeat-install approval for an unchanged, previously reviewed connector whose publisher is in the local trust list. It does not approve new sources, DSH Computer Use or OS elevation. Configuration changes close old connections, cancel pending installation/handshake requests and require fresh approval. The manager can revoke a connector. Credentials are stored locally and not echoed in lists; never paste secrets into chat. Remote OAuth is not implemented; configure supported server credentials locally.

**Native Computer Use** DoYourWeb 0.3.1 removes its own input tools, driver installer and desktop overlay. Mention a window for context. The agent must resolve the target through DSH Computer Use and request separate permission. If unavailable, enable the built-in plugin and choose a supported preset. A denied or uncertain action must never be replayed through a different channel.

Background MCP/CLI connections keep working without a visible window. References expire on plugin restart. This scopes routing, not the third-party connector's OS privileges: MCP servers and CLIs are not sandboxed to the selected application. Unity additionally requires compatible editor/project integration such as Unity Pipeline; installing its CLI alone does not configure the project.

Validation uses unit tests, a real stdio MCP fixture, disposable Chromium extension/CDP tests, responsive annotation/management screenshots and the installed DSH Remote contract. Real desktop applications, user browser profiles and third-party installations were not exercised. Browser support remains Chromium-based Chrome/Edge; app inventory is Windows-only.
