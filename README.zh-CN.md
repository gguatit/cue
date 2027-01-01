# Cue

**一款 Windows 考试辅助工具：读取鼠标指针下的题目，向 AI 提问，并尽可能隐蔽地显示答案。**

[한국어](README.md) · [English](README.en.md) · [日本語](README.ja.md) · [Русский](README.ru.md) · [贡献指南](CONTRIBUTING.md) · [架构](docs/ARCHITECTURE.md) · [AI 调用框架](docs/AI_HARNESS.md) · [想法与决策](docs/IDEAS.md) · [更新日志](docs/CHANGELOG.md)

当前版本 **1.8.1** · Windows 10/11 x64 · Tauri 2 + React 19 + Rust · PolyForm Noncommercial 1.0.0

作者：**kalpha (Choi Jaeyoung)** · GitHub [@gguatit](https://github.com/gguatit)

> [!CAUTION]
> **警告——考试作弊被禁止，作者不承担任何责任。请先阅读本节。**
>
> Cue **在考试、资格证书考试、在线测评和计分作业中通常是被禁止的**。使用它可能导致**考试成绩作废、成绩或资格被撤销、学术处分（包括停学或开除）或未来资格受限**，并可能根据所在机构的规定或适用法律构成**民事或刑事责任**。监考工具可以检测到进程、服务、窗口列表或摄像头活动；Cue **不** 保证不被检测到。
>
> **作者和分发者无法控制 Cue 的使用方式或目的，对因使用 Cue 而产生的任何违规、考试作废、纪律处分、资格限制、资格或学位撤销、刑事处罚、民事损害赔偿或法律纠纷概不负责。**
>
> **作者仅为研究而开发 Cue，只将其用于个人助手和测验练习，从未在真实考试中使用。若在考试中使用，一切后果由使用者本人承担。**
>
> **在使用 Cue 之前，请查阅你所在考试的最新规则。仅在允许的地方使用。是否使用 Cue 以及由此产生的一切后果完全由你自己负责。作者和分发者不会为你的违规行为承担责任。**

## 目录

1. [什么是 Cue？](#what-is-cue)
2. [核心设计](#core-design)
3. [功能特性](#features)
4. [快速开始](#quick-start)
5. [AI 服务商设置](#ai-provider-setup)
6. [使用方法](#usage)
7. [答案输出](#answer-output)
8. [隐蔽与保护](#stealth-and-protection)
9. [隐私与安全](#privacy-and-security)
10. [架构](#architecture)
11. [文档](#documentation)
12. [构建与测试](#build-and-test)
13. [发布与更新](#release-and-updates)
14. [故障排除](#troubleshooting)
15. [常见问题](#faq)
16. [许可证与致谢](#license-and-credits)
17. [考试规则与处罚](#exam-rules-and-sanctions)
18. [责任限制与免责声明](#limitation-of-liability-and-disclaimer)

## <a id="what-is-cue"></a>什么是 Cue？

Cue 是一款 **Windows 桌面应用，它会捕获鼠标指针下的题目，将其发送给具备视觉能力的 AI，并通过小面板、托盘图标、键盘 LED 或屏幕亮度显示答案**。

Cue 的目标是无需把题目复制到聊天应用再把答案搬回来，而是通过 **一个动作完成整个流程：按住热键并点击鼠标按键**。

- **单一动作**：热键加鼠标点击会同时启动捕获和 AI 请求。
- **基于指针**：捕获的是光标所在的显示器，而非整个桌面，并且可以围绕指针裁剪。
- **多种输出方式**：可组合使用悬浮层、伪装的托盘图标、全屏闪烁、键盘 LED 和屏幕亮度。
- **使用自己的密钥**：可使用 OpenCode Go/Zen、OpenAI、Google、Anthropic 或自定义的 OpenAI 兼容 API。
- **本地优先**：没有服务器、账号、订阅或遥测。API 密钥仅保存在 Windows 凭据管理器中。

> Cue 不是通用 AI 客户端。它是一套高度集成的捕获、提示词、输出与保护流水线，专为 **一次安静地给出一个答案** 而构建。

### 演示

![Cue 演示](docs/promo/cue-promo.gif)

一段 18 秒的使用流程。完整视频见 [docs/promo/cue-promo.mp4](docs/promo/cue-promo.mp4)。视频中的答案面板为演示摆拍，可能与实际应用有所不同。

## <a id="core-design"></a>核心设计

| 原则 | 实现方式 |
|---|---|
| 本地优先 | 设置、历史和密钥都保存在本机；没有服务器、账号或遥测。 |
| 与服务商无关 | Rust 调用框架将 Chat、Anthropic、Google 和 Responses API 封装在同一契约之下。 |
| 与输出方式无关 | 同一个答案可发送到悬浮层、托盘、LED 或亮度。 |
| 故障关闭 | 如果无法应用捕获保护，Cue 会隐藏答案而不是显示它。 |
| 可观测的错误 | Rust 返回字符串错误码；UI 将其映射为英文/韩文。 |
| 签名更新 | 仅使用来自 GitHub Releases 的已签名 `latest.json`。 |
| 较小的依赖面 | 应用不新增 JavaScript 依赖；UI 组件均为本地实现。 |

完整结构见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，AI 请求与提示词契约见 [docs/AI_HARNESS.md](docs/AI_HARNESS.md)。

## <a id="features"></a>功能特性

### 捕获与触发

- **热键 + 鼠标点击**：将指针指向题目时，按住 `Ctrl+Alt+Win`（可配置）并点击已配置的鼠标按键。默认为左键；单独按热键不执行任何操作。
- **纯鼠标触发**：在键盘热键被屏蔽的环境下，可使用按住左键或左右晃动。包含预设、滑块、高级毫秒/像素值以及实时钩子测试。
- **仅捕获光标所在显示器**：在多显示器设置下，只捕获指针所在的显示器。
- **缩小与裁剪**：将长边缩小至 1920 或以下，并可裁剪指针周围的 1600×1000 区域。
- **重复请求防护**：捕获进行中时，新请求会以 `busy` 为由被拒绝。

### 答案

- **选择题**：找到距离光标最近的选择题，并以 JSON 形式接收答案标签。最多按置信度顺序显示四个候选答案。
- **描述题**：读取题目和上下文，然后以纯文本作答。可选的水印清理和改写。
- **自由模式**：按住答题热键并点击另一个鼠标按键，可解释、总结或翻译光标附近的代码、文本或图表。指令可配置。
- **交叉验证**：由同一服务商的第二个模型验证选择题答案。Cue 会显示两者是否一致，不一致时列出两个答案。
- **回退模型**：如果主模型失败，Cue 会尝试已配置的回退模型一次。
- **回退配置档案**：主服务商因网络、超时、5xx 或协议错误失败时，Cue 会尝试一次已配置的其他服务商/模型档案。本地回退档案遵循回环与空密钥规则，本地专用模式下不会使用非回环的回退档案。
- **描述题流式输出**：SSE 文本会根据积压量调整节奏，使其平滑显示。可在“设置 → AI”中禁用。
- **模型检查与延迟测量**：按模型缓存视觉连接检查结果（30 天后标记为过期），并在最近请求和历史记录中显示捕获、请求、首 token、总耗时以及是否使用了回退。
- **自适应面板**：悬浮层初始很小，并随答案行数增长。流式输出期间每 80 毫秒更新一次，最高扩展至显示器高度的 70%（光标旁的答案扩展至 50%），内容超出后滚动。
- **Token 用量**：服务商报告的输入、输出和总 token 数会显示在“最近请求”卡片和历史记录中。可在“设置 → AI”中禁用。
- **答案历史**：最近的答案和持久化错误日志保存在本地。
- **紧急清除**：`Ctrl+Alt+Shift+X`（可配置）可立即清除答案。
- **最后答案快捷键**：可选择设置用于再次显示或复制最后答案的全局快捷键。默认值为空。

### 答案输出

- **悬浮层**：可显示在光标附近、中央、四角或摄像头下方。可穿透点击并受捕获保护。
- **伪装托盘图标**：外观看起来像系统托盘图标的图标。
- **全屏闪烁**：短暂的闪烁，可显示多个答案。
- **键盘 LED**：Caps/Num/Scroll 闪烁（1 = A … 9 = I，A–I/1–9/①–⑨）。
- **屏幕亮度**：DDC/CI 亮度闪烁，带 gamma 回退。
- **多个答案**：悬浮层和闪烁显示全部答案；托盘、LED 和亮度使用第一个答案。
- **会议安全模式**：检测到 Zoom/Teams/Webex/Meet 或屏幕共享/远程应用时，基于屏幕的输出会被隐藏，仅保留 LED/亮度。

### AI 服务商

- **OpenCode Go**：订阅制模型，拥有专用的模型列表和路由。
- **OpenCode Zen**：按额度计费的模型。模型系列会自动路由到 Anthropic Messages、Google generateContent 或 Responses API。
- **OpenAI**：Chat Completions 或 Responses API。
- **Google**：原生 Gemini `generateContent`。
- **Anthropic**：Messages API。
- **自定义**：HTTPS 或回环 HTTP 的 OpenAI 兼容基础 URL。
- **本地 AI**：在“本地 AI”区域选择 Ollama (11434) 或 LM Studio (1234)。回环端点无需 API 密钥；请选择支持视觉的模型。
- **本地专用模式**：开启后会阻止除自定义回环地址（Ollama、LM Studio 等）之外的所有 AI 请求、连接测试和模型列表请求。可在“设置 → AI”中启用。
- **模型助手**：列出模型，运行带视觉检查的连接测试，并运行五秒实时测试。

### 隐蔽与保护

- **从任务栏隐藏**：主窗口会从任务栏移除。
- **捕获排除**：Windows 的 `WDA_EXCLUDEFROMCAPTURE` 将 Cue 窗口排除在软件屏幕捕获之外。**硬件捕获设备（采集卡、外部录像机）是例外。**
- **伪装托盘**：使托盘图标看起来像系统图标。
- **静默登录启动**：登录时启动且不显示窗口。
- **会议安全模式**：检测到会议或屏幕共享时隐藏屏幕输出。
- **存活守护**：可选的用户计划任务会在 Cue 被杀掉后重新启动它（尽力而为）。
- **最大保护**：以提权方式运行，拒绝普通的任务管理器终止，并注册最高权限的登录任务以及 **CueWatchdog SYSTEM 服务**。该服务会在 Cue 被杀掉时重新启动它。它无法阻止管理员停止/删除服务、组策略或 Windows 关机。
- **保护恢复诊断**：“保护”选项卡会检查十个保护组件，并显示失败原因、管理员路径、受保护副本以及 ProgramData ACL 状态。`Copy diagnostics` 可分享当前状态。
- **故障关闭式捕获保护**：如果保护或亲和性验证失败，Cue 会隐藏答案。

> 隐蔽并不等于无法被检测。进程、服务、托盘图标、LED、亮度和执行痕迹仍可被观察到。请先查阅你的考试规则。

### 设置与数据

- **设置**：服务商、模型、密钥、答题语言/水平、显示时长、输出方式、热键、鼠标触发、主题以及会议检测策略。
- **配置档案**：保存并应用本地设置档案。不包含 API 密钥。
- **备份/导入**：以 JSON 导出和导入设置。密钥永远不会被导出。
- **测试快捷方式**：在浏览器中使用 [Cue Test Lab](https://cue-lab.neikos.kr)，用于在演示时检查捕获、AI 答案和水印。
- **主题**：在设置中选择深色、浅色或跟随系统主题以及强调色。悬浮层和托盘保持深色。

### 实验室

- **实验性功能**：在 **设置 → 实验室** 中试用仍在验证中的功能。这些功能默认处于关闭状态。
- **警告**：启用实验性功能时会要求确认，“实验室”中也会显示持久警告。关闭 **显示实验性警告** 可隐藏确认和横幅；之后可随时重新开启。
- **静止时预捕获**：静止约 0.4 秒后，在本地捕获原始屏幕。在你触发答题之前，不会向 AI 发送任何内容。
- **答案高亮**：当模型返回正确选项的可选坐标时，仅绘制一个方框。不会使屏幕变暗或显示答案文本；缺少坐标时不绘制方框。
- **仅剪贴板答案**：将答案复制到剪贴板，而不会在悬浮层、托盘或 LED 中显示。其他应用可以读取剪贴板；请用“紧急清除”清空。
- **答案来源信息**：在悬浮层中显示服务商、模型、延迟和 token 徽章。启用后将使用最终答案面板，而不用流式输出。
- **预览**：使用 **预览高亮** 可在不发起 AI 请求的情况下检查布局。
- **Cue Air**：启动临时本地服务器并生成二维码。在同一 Wi-Fi 下用手机打开二维码只会显示最新答案。“实验室”中的 `Regenerate server` 按钮会轮换二维码和令牌；手机页面会显示连接状态、最后更新时间和复制按钮。没有账号、云端或历史记录；停止该功能或退出应用即会停止服务器。本地 HTTP 未加密，因此请勿分享二维码。
- 实验性功能在实际使用验证后要么转正为常规选项卡，要么被移除。**光标锚定答案** 已在 0.6.0 中移至 **模式 → 描述题答案位置 → 光标旁**。

### 开发者

- **开发者模式**：在 **设置 → 开发者** 中确认警告后手动开启。默认关闭，且不是安全边界。可以隐藏和恢复警告。
- **外部编辑器编辑**：用外部编辑器打开并编辑完整设置、`provider`、`answer`、`free`、`privacy` 请求设置，以及提示词模板和额外指令。保存文件后会自动应用，并可恢复到上一个状态或原始值。以管理员权限运行时无法打开外部编辑器。拒绝类似密钥的键名和管理员模式更改；敏感更改（AI 端点或模型、删除历史、保护或管理员模式、开发者设置等）会经过共享确认对话框。
- **提示词与协议**：调整各目标的提示词模板和额外指令，仅可为 Custom 主配置或备用配置指定协议覆盖。固定的安全与输出规则以及字符数上限仍然生效。
- **预览、诊断与维护**：查看由真实构建器生成的请求预览（密钥和敏感 URL 查询值已脱敏、省略图像、不发起网络请求），复制基于白名单的运行时诊断，并运行复用现有 Cue 操作的维护工具。
- **AI 原始追踪**：默认关闭；开启后仅**在内存中**记录最近的请求。移除 URL 查询、脱敏密钥和认证值、默认省略图像并应用容量上限。不会自动保存到磁盘、设置或配置，也不会上传。复制和导出（`cue-trace.json`）同样移除截图图像。

### 更新与界面

- **自动检查更新**：检查已签名的 GitHub Releases。可禁用自动检查；仅在用户确认后才开始安装。
- **perMachine 安装**：需要一次 UAC 提示。
- **五种语言界面**：支持韩语、英语、日语、简体中文和俄语。默认为韩语。
- **懒加载**：设置选项卡和悬浮层被拆分为懒加载块。

## <a id="quick-start"></a>快速开始

1. 从 [最新版本](https://github.com/gguatit/cue/releases/latest) 下载 `Cue_<version>_x64-setup.exe`。
2. 运行安装程序。perMachine 安装会请求一次 UAC。
3. 启动 Cue 并保持托盘图标可见。新手引导会说明各步骤。
4. 进入 **设置 → AI**，选择服务商预设，加载模型，选择支持视觉的模型，输入 API 密钥并测试连接。
5. 进入 **设置 → 显示**，至少启用一种答案输出方式。
6. 指向题目，按住热键并点击已配置的鼠标按键。

> `npm run dev` 仅运行 Vite，没有 Tauri IPC。请使用 `npm run tauri dev` 或已安装的应用验证真实行为。

## <a id="ai-provider-setup"></a>AI 服务商设置

| 服务商 | 用途 | 密钥存储 |
|---|---|---|
| OpenCode Go | 订阅制模型 | Windows 凭据管理器 |
| OpenCode Zen | 按额度计费的模型 | Windows 凭据管理器 |
| OpenAI | GPT 系列 | Windows 凭据管理器 |
| Google | Gemini 系列 | Windows 凭据管理器 |
| Anthropic | Claude 系列 | Windows 凭据管理器 |
| Custom | OpenAI 兼容服务器 | Windows 凭据管理器 |

- 内置预设固定为官方端点。自定义 URL 必须是 HTTPS 或回环 HTTP。
- HTTP 客户端不跟随重定向。
- API 密钥不会出现在日志、设置导出和配置档案中。
- token 字段因模型而异。见 [docs/AI_PARAMETER_PRESETS.md](docs/AI_PARAMETER_PRESETS.md)。

### 推荐的 max_tokens

在 **设置 → AI → 附加参数（JSON）** 中输入以下内容。

- Anthropic：应用默认设置为 **4096**。如需覆盖：`{"max_tokens": 4096}`
- OpenAI 兼容 Chat——选择题：`{"max_tokens": 1024}`
- OpenAI 兼容 Chat——描述题/自由模式：`{"max_tokens": 4096}`
- OpenCode Responses 模型（`gpt-`、`grok-`、`muse-`）：`{"max_output_tokens": 4096}`
- Google 原生：`{"generationConfig":{"maxOutputTokens":4096}}`
- OpenAI Responses：`{"max_output_tokens":4096}`

`max_tokens` 是 **输出** token 上限。截图和提示词输入 token 单独计算。交叉验证会使请求数、成本和延迟翻倍。

如果模型返回 400 或失败，**请先清空附加参数**。被路由到 Responses API 的 OpenCode 模型在使用 `{"max_tokens": 4096}` 时可能返回 `400 Failed inference failed`；请改用 `{"max_output_tokens": 4096}`。

## <a id="usage"></a>使用方法

### 选择题

1. 保持题目和选项可见。
2. 将指针放在题目附近。
3. 按住热键并点击鼠标按键。
4. 答案会通过已启用的输出方式出现。

存在多个候选答案时，悬浮层和闪烁会显示全部；托盘、LED 和亮度使用第一个答案。

### 描述题

描述题答案仅通过悬浮层显示。启用流式输出后，文本会在到达时逐步显示，并在配置的时长后消失。悬浮层可穿透点击，因此过长的文本可能被截断。

### 自由模式

在“设置 → 输入”中启用自由模式。按住答题热键并点击另一个鼠标按键，可解释、总结或翻译光标附近的代码、文本或图表。指令可配置。

如果你不想自己写提示词，可将以下内容粘贴到自由模式指令中：

```text
Answer or explain the question directly using your judgement.

- Lead with the point and omit unnecessary introductions, repetition, or meta commentary.
- Match the answer length and format to the question and context.
- Focus on the answer itself; do not describe how you are writing it.
- Avoid phrases such as "the cursor is", "is doing", "this explains that", and similar filler.
- If no explanation is needed, give only the answer.
```

### 纯鼠标触发

在键盘热键被屏蔽的环境下，可使用按住左键或左右晃动。按住左键仍会将点击传递给目标应用。测试模式仅发出 `gesture-test` 事件，不会捕获或调用 AI。

### 紧急清除

按 `Ctrl+Alt+Shift+X`（可配置）可立即清除答案。如果与其他快捷键冲突，请在设置中选择其他组合。

## <a id="answer-output"></a>答案输出

| 方式 | 多个答案 | 说明 |
|---|---|---|
| 悬浮层 | 全部 | 可穿透点击、六个位置、流式文本 |
| 托盘 | 第一个 | 伪装成系统图标 |
| 闪烁 | 全部 | 短暂的全屏显示 |
| 键盘 LED | 第一个 | Caps/Num/Scroll，1=A … 9=I |
| 亮度 | 第一个 | DDC/CI，回退到 gamma |

显示时长在“设置 → 显示”中设置。悬浮层的徽章和文本大小使用目标显示器的 DPI。

## <a id="stealth-and-protection"></a>隐蔽与保护

Cue 的隐蔽功能旨在让应用**不那么显眼**，而非保证无法被检测。

- 从任务栏隐藏
- `WDA_EXCLUDEFROMCAPTURE` 软件捕获排除
- 伪装托盘图标
- 会议安全模式
- 可选的存活守护（计划任务）
- 最大保护（提权模式 + CueWatchdog 服务）
- 故障关闭式捕获保护

### 捕获保护范围

- **软件捕获**：Windows 捕获 API、屏幕录制以及 Zoom/Teams/Webex/Meet 屏幕共享会排除 Cue 窗口。
- **硬件捕获**：读取物理输出的 HDMI 采集卡和外部录像机是例外。
- **检测**：进程、服务、托盘图标、LED、亮度和执行痕迹仍可能被观察到。

### 保护限制

- 提权模式会拒绝普通的任务管理器终止，但无法阻止管理员停止/删除服务、组策略或 Windows 关机。
- 看门狗和计划任务均属尽力而为，可能被操作系统策略覆盖。
- 安装和卸载均由用户执行。Cue 不会静默安装或卸载自身。

## <a id="privacy-and-security"></a>隐私与安全

- **无服务器**：Cue 不运营任何服务器，也不提供账号、订阅或遥测。
- **密钥存储**：API 密钥仅保存在 Windows 凭据管理器中。
- **官方端点**：内置预设固定为官方端点。
- **自定义 URL**：仅支持 HTTPS 或回环 HTTP；HTTP 客户端不跟随重定向。
- **设置导出**：从不包含 API 密钥。
- **历史记录**：答案历史和错误日志保存在本地。
- **开发者追踪**：仅存在于内存且默认关闭。不包含 API 密钥，在复制和导出时移除截图图像，没有自动保存或上传。
- **捕获保护**：如果无法应用保护，Cue 不会显示答案。

## <a id="architecture"></a>架构

```mermaid
flowchart LR
  A[Global hotkey / mouse trigger] --> B[Capture]
  B --> C[AI harness]
  C --> D[Provider APIs]
  D --> C
  C --> E[Parse / verify / sanitize]
  E --> F[Answer payload]
  F --> G[Overlay]
  F --> H[Tray]
  F --> I[Flash]
  F --> J[LED / brightness]
  K[Settings / keyring] --> C
  L[Meeting detector] --> G
```

- **前端**：React 19 + Vite + Tailwind 4。设置和悬浮层共享 `index.html`，并依据 Tauri webview 标签进行分支。
- **后端**：Rust + Tauri 2。负责 Windows、捕获、AI、输入钩子、托盘、保护和更新。
- **IPC**：前端仅通过 `src/lib/tauri.ts` 调用。
- **AI 调用框架**：服务商抽象、提示词、重试、修正、交叉验证和流式输出位于 `src-tauri/src/ai.rs`。
- **捕获**：GDI 捕获、缩小和裁剪位于 `src-tauri/src/capture.rs`。
- **保护**：计划任务、服务和 ProgramData 状态位于 `guard.rs` 和 `elevation.rs`。

详情见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

### 开发工具链

Cue 的构建以 OpenCode 作为开发伙伴，使用了 Context7、sequentialthinking、OpenCode browse、Playwright、shadcn 和 Cloudflare MCP，以及 brainstorming、writing-plans、systematic-debugging 和 verification-before-completion 技能。这与应用运行时的 AI 调用框架是分开的。

## <a id="documentation"></a>文档

| 文档 | 内容 |
|---|---|
| [README.md](README.md) | 韩语 README |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 进程、捕获、AI、输出、保护与更新结构（韩语） |
| [docs/AI_HARNESS.md](docs/AI_HARNESS.md) | 服务商路由、系统提示词、修正、验证与流式输出（韩语） |
| [docs/IDEAS.md](docs/IDEAS.md) | 产品原则、已评审的想法、延后与被否决的决策（韩语） |
| [docs/OUT_OF_SCOPE.md](docs/OUT_OF_SCOPE.md) | 明确排除的功能与永久性约束（韩语） |
| [docs/AI_PARAMETER_PRESETS.md](docs/AI_PARAMETER_PRESETS.md) | 按模型区分的 token 与参数预设（韩语） |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | 版本历史（韩语） |
| [docs/LEGAL_RISKS.md](docs/LEGAL_RISKS.md) | 考试作弊的法律风险与处罚（韩语） |
| [AGENTS.md](AGENTS.md) | 仓库规则与不变量（韩语） |

## <a id="build-and-test"></a>构建与测试

需要 Node.js、Rust stable (MSVC) 和 WebView2。请在 Windows 上构建和测试。

```powershell
npm ci
npm run check
npm test
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build
```

- `npm run dev`：仅运行 Vite。无 Tauri IPC；invoke 会以 `network` 错误失败。
- `npm run tauri dev`：运行真实应用。
- `npm run build`：TypeScript 检查 + Vite 构建。
- `npm run tauri build`：发布构建 + NSIS 安装程序。
- 安装程序：`src-tauri/target/release/bundle/nsis/`。
- **发布构建需要签名密钥。** 没有 `TAURI_SIGNING_PRIVATE_KEY` 和 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`，`npm run tauri build` 无法生成发布用的 `.sig`。

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = "$env:USERPROFILE\.tauri\cue\cue.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "<password>"
npm run tauri build
```

切勿将签名密钥或密码放入仓库、日志或设置导出中。

## <a id="release-and-updates"></a>发布与更新

- 更新端点：`https://github.com/gguatit/cue/releases/latest/download/latest.json`（固定 HTTPS）。
- `latest.json` 必须是 UTF-8 且不含 BOM。
- 安装程序为 perMachine NSIS，内含 WebView2 离线运行时（约 303 MB）。
- 更新仅在用户确认后运行 NSIS `/P /UPDATE /R`。
- 草稿/预发布版本不会由 `/releases/latest` 提供。
- 更新检查和下载使用 `Cache-Control` / `Pragma: no-cache`。
- 如果签名密钥丢失，将无法为自动更新签名。更换密钥需要现有用户手动安装。

## <a id="troubleshooting"></a>故障排除

| 症状 | 检查项 |
|---|---|
| `no_key` | 在“设置 → AI”中保存 API 密钥。 |
| `http_401` | 检查密钥、服务商和模型。 |
| 模型返回 400 | 清空附加参数后重试。Responses 模型使用 `max_output_tokens`。 |
| 热键无反应 | 检查是否与其他应用/Windows 快捷键冲突，或尝试纯鼠标触发。 |
| 仅在目标应用中失败 | 如果目标应用已提权，Cue 可能也需要提权运行。 |
| 没有悬浮层 | 至少启用一种输出方式，并检查会议安全模式。 |
| SmartScreen 警告 | 安装程序没有 Authenticode 签名。更新签名仅验证完整性。 |
| 更新返回 404 | 确认发布已发布（非草稿/预发布）且 `latest.json` 已上传。 |
| 更新不断提供旧版本 | 检查代理缓存，并使用 `Cache-Control: no-cache` 请求。 |
| 管理员模式因 `admin_copy` 失败 | 重新运行安装程序以准备 `C:\ProgramData\Cue\cue.exe`。 |

## <a id="faq"></a>常见问题

**Cue 需要服务器或账号吗？**<br />
不需要。它使用你自己的密钥直接调用服务商 API。

**API 密钥存储在哪里？**<br />
仅存储在 Windows 凭据管理器中。设置导出和配置档案不包含它。

**屏幕内容会被发送到别处吗？**<br />
只会发送给你配置的 AI 服务商。Cue 没有自己的服务器。

**悬浮层会被屏幕录制捕获吗？**<br />
软件捕获通过 `WDA_EXCLUDEFROMCAPTURE` 排除。硬件捕获设备是例外。不保证无法被检测。

**我可以在考试中使用 Cue 吗？**<br />
在大多数考试和测评中都被禁止。请先阅读 [考试规则与处罚](#exam-rules-and-sanctions)。

**支持 macOS/Linux 吗？**<br />
不支持。仅支持 Windows 10/11 x64。

**我可以给应用添加新的库吗？**<br />
项目避免新增 JavaScript 依赖。见 [AGENTS.md](AGENTS.md)。

## <a id="license-and-credits"></a>许可证与致谢

PolyForm Noncommercial License 1.0.0。禁止商业使用、转售和收费分发。作者：**kalpha (Choi Jaeyoung)** · GitHub [@gguatit](https://github.com/gguatit)。

- Tauri 2、React 19、Vite、Tailwind CSS、Motion、Rust。
- AI 服务商和模型受其各自条款约束。

## <a id="exam-rules-and-sanctions"></a>考试规则与处罚

- **确认考试是否允许。** 如果机构规则、学籍规定或认证条款禁止“辅助工具、AI、屏幕捕获或外部程序”，则使用 Cue 属于违规。
- **处罚示例**：考试作废/被逐出考场、成绩或资格被撤销、暂停或失去认证、学术处分（警告、停学、开除）、未来资格限制，以及追溯撤销资格或学位。
- **检测**：屏幕共享、监考软件、监考人员以及摄像头可以观察到托盘图标、任务栏条目、进程/服务列表、LED 或亮度闪烁以及执行痕迹。Cue 的隐蔽功能 **不** 保证无法被检测。
- **责任**：因使用 Cue 而产生的任何违规、处罚或法律纠纷完全由你自行承担。作者和分发者不承担你合规情况的责任。
- **禁止用于作弊部署**：不得在组织内部以违反规则为目的分发或销售 Cue。
- **详细法律风险**：处罚、刑事处罚及相关案例见 [docs/LEGAL_RISKS.md](docs/LEGAL_RISKS.md)（韩语）。

## <a id="limitation-of-liability-and-disclaimer"></a>责任限制与免责声明

- **Cue 是“按原样（AS IS）”提供的源码公开软件。** 作者和分发者不保证 Cue 符合任何特定考试、机构或国家的规则或法律。
- **你对自己如何使用 Cue 及其后果承担全部责任。** 你有责任在使用前查阅相关规则，并决定是否在考试、测评或作业中使用 Cue。
- **作者和分发者不承担任何责任。** 在法律允许的最大范围内，作者和分发者对因使用、未使用或误用 Cue 而导致的任何考试作废、被逐出考场、成绩或通过资格撤销、资格取消、纪律处分、资格限制、刑事处罚、民事损害赔偿，或其他直接或间接损失或法律纠纷，均不承担责任。
- **查阅最新规则**：规则因国家、机构和考试而异，且可能变化。使用前请直接查阅最新规则和适用法律。