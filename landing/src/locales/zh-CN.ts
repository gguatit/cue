import type { SiteCopy } from './ko'

export const zhCN: SiteCopy = {
  meta: {
    title: 'Cue — 指针下的问题，一次安静的操作',
    description:
      'Cue 是一款本地优先的 Windows 桌面应用：捕获指针下方的问题，发送给你连接的视觉 AI，并通过悬浮层、托盘、键盘 LED、屏幕亮度或 Cue Air 显示答案。v{version}，PolyForm Noncommercial 1.0.0。',
    legalDescription:
      'Cue {title}。Cue 是本地优先的 Windows 桌面应用，没有服务器、账号或遥测。',
  },
  language: { label: '语言' },
  nav: {
    home: 'Cue 首页',
    main: '主要章节',
    mobile: '移动端章节',
    openMenu: '打开菜单',
    closeMenu: '关闭菜单',
    download: '下载',
    items: [
      { href: '#how', label: '工作方式' },
      { href: '#features', label: '功能' },
      { href: '#honest', label: '如实说明' },
      { href: '#privacy', label: '隐私' },
      { href: '#compat', label: '兼容性' },
      { href: '#faq', label: 'FAQ' },
    ],
  },
  warning: {
    kicker: '警告 · 禁止用于考试',
    text: 'Cue 为研究而开发，制作者仅将其用于个人助手和测验练习，从未用于真实考试、资格考试或作业。在考试中使用可能导致成绩无效、限制报考、纪律处分、取消资格以及刑事或民事责任；所有后果由使用者本人承担。制作者和贡献者不承担任何责任。',
    link: '法律风险与免责声明',
  },
  hero: {
    title1: '指针下的问题，',
    title2: '一次动作完成。',
    desc: 'Cue 在 Windows 中捕获指针所指的问题，发送给你连接的视觉 AI，并通过悬浮层、托盘、键盘 LED、屏幕亮度或手机显示答案。无需服务器，也无需账号。',
    download: '下载 Cue {version}',
    source: '在 GitHub 查看源码',
    note: '安装包直接从 GitHub Releases 下载。 · 约 303 MB · Windows 10/11 x64',
    badges: ['NO ACCOUNT', 'NO TELEMETRY', 'BYO API KEY', 'LOCAL AI READY'],
    motionCaption: 'MOTION STUDY · 真实画面的简化示例',
    mobileNavLabel: '移动端菜单',
    questionKicker: 'QUESTION 01 · SAMPLE',
    question: '下列计算的结果是？ 2 + 2',
    options: ['A. 3', 'B. 4', 'C. 5', 'D. 6'],
    answerSub: '4',
    screenLabel: 'CAPTURE VIEW',
    cornerTl: 'CUE / 01',
    cornerBr: 'QUIET ANSWER',
    answerLabel: 'CUE · ANSWER',
    tray: 'TRAY',
    led: 'LED',
    air: 'CUE AIR',
    ready: 'READY',
  },
  stats: [
    { value: '00', label: 'Cue 服务器' },
    { value: '00', label: '账号' },
    { value: '00', label: '遥测' },
    { value: '05', label: '答案显示方式' },
  ],
  how: {
    title: '一次动作，四个步骤。',
    intro: '不再复制题目、再把答案搬来搬去。从捕获到显示，是一条连贯的流程。',
    note: '快捷键、鼠标按键、显示方式和快捷键冲突检查都可以在设置中修改。',
    steps: [
      {
        no: '01',
        title: '连接',
        description:
          '使用自己的密钥连接 OpenCode Go/Zen、OpenAI、Google、Anthropic，或本地 Ollama/LM Studio。用连接测试确认模型支持视觉。',
      },
      {
        no: '02',
        title: '瞄准',
        description:
          '将指针放在题目上，按住默认回答快捷键 Ctrl + Alt + Win，然后点击鼠标按键。',
      },
      {
        no: '03',
        title: '捕获 · 推理',
        description:
          '只发送光标所在的显示器，需要时只裁剪指针周边区域。流式输出、交叉验证和替代配置都是可选项。',
      },
      {
        no: '04',
        title: '安静的答案',
        description:
          '按喜欢的方式查看答案：悬浮层、伪装托盘图标、全屏闪烁、键盘 LED、屏幕亮度，或实验室里的 Cue Air。',
      },
    ],
  },
  features: {
    title: '只做需要的，做得细致。',
    intro: '不是通用 AI 客户端，而是专注于指针下问题的单一流程。',
    captureTitle: '以指针为中心的捕获',
    captureDesc:
      '只针对光标所在显示器，而不是整个桌面。需要时裁剪指针周围 1600×1000 区域，让请求更轻。',
    displayTitle: '五种答案显示',
    displayItems: [
      ['悬浮层', '在光标旁或屏幕角落显示小面板'],
      ['伪装托盘', '使用看起来像系统图标的托盘图标'],
      ['全屏闪烁', '用短暂闪烁显示多个答案候选'],
      ['键盘 LED', '通过 Caps、Num、Scroll LED 闪烁显示'],
      ['屏幕亮度', '通过 DDC/CI 或伽马让亮度闪烁'],
    ],
    aiTitle: '只使用你选择的 AI',
    aiDesc: '直接使用自己的 API 密钥或本地模型。不同提供商的协议差异、流式输出和重试由 Cue 处理。',
    aiBullets: ['· 描述题流式输出', '· 交叉验证', '· 替代模型/配置', '· 仅本地模式', '· 共享请求预算', '· 分阶段延迟与令牌'],
    quietTitle: '安静与保护，如实呈现',
    quietItems: [
      ['会议安全模式', '检测到会议或屏幕共享时隐藏画面，只使用 LED/亮度'],
      ['捕获保护 fail-closed', '保护应用或 affinity 校验失败时不显示答案'],
      ['失去焦点时隐藏', '按 Alt+Tab 或点击其他应用时隐藏设置窗口'],
      ['紧急清除', '用快捷键立即清除答案、历史、剪贴板和 Cue Air'],
    ],
    quietNote:
      '保护功能是尽力而为，不保证无法被检测。无法阻止硬件采集设备、管理员权限或组策略。',
    airTitle: '手机只显示最新答案',
    airDesc: '在同一 Wi-Fi 的手机上打开二维码，只会显示最新的一条答案。没有账号、云端或历史。',
    airLines: ['临时本地服务器', '关闭功能或退出应用后立即停止', '请勿分享二维码'],
    personalizeTitle: '适配你的屏幕',
    personalizeItems: [
      ['5 种语言', '한국어 · English · 日本語 · 简体中文 · Русский'],
      ['2–9 个答案', 'A–I · 1–9 · ①–⑨ 标记'],
      ['伪装图标', '30 多种托盘图标，包括 Cue 标志'],
      ['主题', '深色 · 浅色 · 系统强调色'],
    ],
    localTitle: '历史也只留在这台电脑',
    localDesc: '最近 10 条答案和 20 条错误日志只存储在本地。可关闭历史记录，也可设置为退出时清除。',
  },
  honest: {
    title1: '如实说明，',
    title2: '它不是万能应用。',
    items: [
      ['大多数考试禁止使用。', '在考试、资格考试或作业中使用可能导致考试无效、成绩或资格取消、处分以及刑事或民事责任。请仅在允许的考试中使用。'],
      ['不保证无法被检测。', '监考环境可能检查进程、服务、窗口列表、摄像头、屏幕共享和网络痕迹。'],
      ['AI 答案可能出错。', '即使支持视觉的模型也可能因题目、图像质量或语言而出错。最终核实由用户负责。'],
      ['费用和硬件另计。', '应用基于 PolyForm Noncommercial 1.0.0，仅限个人和非商业用途免费使用；禁止商业使用、转售和收费分发。外部 AI API 需要各自的套餐和密钥。本地 AI 免费，但速度和视觉支持取决于电脑性能和模型。'],
      ['范围有意保持狭窄。', '仅支持 Windows，没有 OCR 文本模式、多题批量解答、追问或移动应用。无法在所有应用和环境中完美运行。'],
      ['保护功能是尽力而为。', '无法阻止管理员权限、组策略、内核级工具和硬件采集设备。'],
    ],
    asideTitle: '请仅在允许的考试中使用。',
    asideDesc:
      '是否以及如何使用 Cue 及其后果，完全由用户本人负责。制作者和分发者不承担考试规则违规、考试无效、处分或刑事、民事责任。',
    legalBtn: '查看法律风险说明',
    docBtn: '完整法律风险文档（GitHub）',
    asideNote: '本说明是一般信息，不构成法律建议。请直接查看考试机构的最新规定和法律。',
  },
  privacy: {
    title1: '画面和密钥，',
    title2: '留在你的电脑。',
    desc: 'Cue 没有账号、订阅或服务器。设置、历史和密钥留在本地；画面只发送给你配置的 AI 提供商或本地 AI。',
    bullets: [
      '没有服务器 · 账号 · 订阅 · 遥测',
      'API 密钥只保存在 Windows 凭据管理器',
      '日志、设置备份和配置中不包含密钥',
      '仅本地模式阻止所有非回环请求',
      '只使用经过签名的 GitHub Releases 更新',
      '源码公开（PolyForm Noncommercial 1.0.0）— 可自行验证',
    ],
    link: '阅读隐私政策',
    flow: [
      ['01', '指针 + 屏幕', '本地'],
      ['02', 'Cue 捕获 · 裁剪', '此电脑内'],
      ['03', 'AI 请求', '你配置的提供商 / 本地 AI'],
      ['04', '显示答案', '悬浮层 · 托盘 · LED · Cue Air'],
    ],
    table: [
      ['API KEY', 'Windows 凭据管理器'],
      ['HISTORY', '仅保存在此电脑'],
      ['TELEMETRY', '无'],
      ['CUE AIR', '临时本地服务器 · 同一 Wi-Fi'],
    ],
    airNote: 'Cue Air 是实验室功能。只在开启时开放服务器，只提供最新一条答案，关闭功能或退出应用时立即关闭。',
  },
  compat: {
    title: '支持环境与 AI。',
    intro: '内置预设固定使用官方端点。Custom 只允许 HTTPS 或回环 HTTP。',
    rows: [
      ['操作系统', 'Windows 10 / 11 x64'],
      ['安装', 'perMachine NSIS · 一次 UAC · 包含 WebView2 离线安装程序'],
      ['当前版本', 'v{version} · 约 303 MB'],
      ['AI 提供商', 'OpenCode Go · Zen, OpenAI, Google, Anthropic, Custom'],
      ['本地 AI', 'Ollama (11434) · LM Studio (1234) · 回环无需 API 密钥'],
      ['回答语言', '自动 · 한국어 · English · 日本語 · 简体中文 · Русский'],
      ['界面语言', '한국어 · English · 日本語 · 简体中文 · Русский'],
      ['更新', 'GitHub Releases 签名验证 · 自动检查可选'],
      ['许可证', 'PolyForm Noncommercial 1.0.0（早期版本为 MIT）'],
    ],
    links: ['架构文档', 'AI 工具链文档', '提供商兼容性'],
  },
  download: {
    title1: '下载',
    title2: 'Cue {version}。',
    desc: '安装包和更新直接从 GitHub Releases 下载。本站不托管安装包。',
    getButton: '获取 {file}',
    allReleases: '查看所有版本',
    note: 'Windows 10/11 x64 · 约 303 MB · 安装时一次 UAC · {portable}',
    portable: '独立 cue.exe',
    copyAria: '复制 SHA-256',
    copy: '复制',
    copied: '已复制',
    fileMeta: '文件大小 {size} · 版本 v{version} · {notes}',
    releaseNotes: '更新说明',
    quickTitle: '安装后三分钟',
    quickSteps: [
      ['运行安装程序', 'perMachine 安装需要确认一次 UAC。'],
      ['设置 → AI', '选择提供商和模型，或连接本地 AI，然后运行连接测试。'],
      ['设置 → 显示', '至少开启一种答案显示方式：悬浮层、托盘、LED 等。'],
      ['在题目上触发', '按住 Ctrl + Alt + Win 并点击鼠标按键。'],
    ],
    shortcutNote: '可以在设置 → 输入中更改默认快捷键。也有测试模式和冲突检查。',
  },
  faq: {
    title: '常见问题。',
    items: [
      ['完全免费吗？', 'Cue 应用基于 PolyForm Noncommercial 1.0.0，对个人和非商业用途免费；禁止商业使用、销售和收费分发。没有服务器、账号或订阅。但 OpenAI、Google、Anthropic、OpenCode 等外部 AI 提供商需要各自的套餐和 API 密钥，费用由用户直接支付给提供商。Ollama、LM Studio 等本地 AI 无需额外 API 费用，但速度和质量取决于电脑性能和模型。'],
      ['API 密钥保存在哪里？', 'API 密钥只保存在 Windows 凭据管理器，不会包含在设置备份 JSON、配置、日志或历史中。屏幕捕获只发送给你配置的 AI 提供商或回环本地 AI，不存在 Cue 服务器。'],
      ['可以在考试中使用吗？', '不可以。Cue 通常在考试、资格考试和作业中被禁止使用。使用可能导致考试无效、成绩或资格取消、处分以及刑事或民事责任。Cue 不保证无法被检测。请仅在允许的考试中使用。详情请查看法律风险说明。'],
      ['可以在手机上看答案吗？', '在实验室开启 Cue Air 后，电脑会创建临时本地服务器和二维码。同一 Wi-Fi 的手机只能看到最新一条答案。没有账号、云端或历史，关闭功能或退出应用后服务器停止。因为是本地 HTTP，请勿分享二维码。'],
      ['没有网络也能用吗？', '连接本地 AI 即可。在 AI 选项卡选择 Ollama 或 LM Studio 的回环地址，无需 API 密钥。开启设置中的仅本地模式可以阻止非回环请求，防止误发到云端。'],
      ['需要什么模型？', '因为要读取屏幕，需要支持视觉输入的模型。加载模型列表后使用连接测试确认。视觉支持因提供商和版本而异，不支持视觉的模型可能回答失败。'],
      ['更新如何进行？', 'Cue 会检查 GitHub Releases 上经过签名的 latest.json 并提示新版本。只有用户确认后才会安装，并且只使用通过签名验证的更新。可以关闭自动检查。'],
      ['卸载后会留下数据吗？', '卸载程序会清理安装目录、ProgramData 保护文件、计划任务和服务。但 Windows 凭据管理器中的 API 密钥和 WebView 数据可能残留，因此在共用电脑上请在卸载后手动检查并删除凭据管理器中的 Cue 条目。'],
    ],
    moreBefore: '更多问题或错误报告请到 ',
    moreAfter: ' 提交。',
  },
  footer: {
    tagline: '读取指针下方的问题，询问你连接的 AI，并安静地显示答案的 Windows 桌面应用。',
    download: '下载',
    testLab: 'Cue Test Lab',
    releases: 'GitHub Releases',
    source: '源代码',
    readme: 'README',
    architecture: '架构',
    aiHarness: 'AI 工具链',
    changelog: '更新日志',
    privacy: '隐私政策',
    terms: '使用条款',
    legalRisk: '法律风险说明',
    security: '安全策略',
    copyright: '© 2026 kalpha (최재영). PolyForm Noncommercial 1.0.0. 不得将 Cue 用于违反考试规则的行为。',
    noCookies: '本站不使用 Cookie 或分析工具。',
  },
  legal: {
    titles: {
      privacy: '隐私政策',
      terms: '使用条款与免责声明',
      legal: '考试作弊法律风险说明',
    },
    nav: { privacy: '隐私', terms: '条款', legal: '法律风险' },
    back: '← 返回 Cue 首页',
    updated: '最后更新：2026年12月27日',
    footer: '© 2026 kalpha (최재영) · PolyForm Noncommercial 1.0.0',
    testLab: 'Cue Test Lab',
    privacy: [
      {
        title: '1. 概述',
        blocks: [
          { kind: 'p', text: 'Cue 是一款运行于 Windows 的本地优先桌面应用。Cue 应用本身不使用账号、订阅、Cue 服务器或任何分析、广告、遥测 SDK。本网站是提供 Cue 介绍和下载链接的静态站点。' },
        ],
      },
      {
        title: '2. 本网站',
        blocks: [
          { kind: 'p', text: '本网站以 Cloudflare Workers 静态资源形式提供。网站本身不设置 Cookie，也不运行分析工具。Cloudflare 可能为请求分发、安全和故障处理而处理一般服务器日志（IP 地址、浏览器信息、请求时间等），并遵循 Cloudflare 的隐私政策。' },
          { kind: 'p', text: '下载按钮会跳转到 GitHub Releases。GitHub 上的数据处理遵循 GitHub 的隐私政策。' },
        ],
      },
      {
        title: '3. 应用处理的数据',
        blocks: [
          {
            kind: 'ul',
            items: [
              { strong: '屏幕捕获:', text: '请求答案时，会捕获光标所在显示器的画面。该图像只发送给你配置的 AI 提供商或回环本地 AI，不会发送或存储到 Cue 制作者的服务器。' },
              { strong: 'AI 提供商数据:', text: '发送给 OpenAI、Google、Anthropic、OpenCode、自定义端点等外部提供商的画面和提示词，遵循该提供商的条款和隐私政策。本地 AI（Ollama、LM Studio）不会将数据发送到你的电脑之外。' },
              { strong: 'API 密钥:', text: '只保存在 Windows 凭据管理器，不会包含在设置备份、配置、错误日志或答案历史中。' },
              { strong: '本地设置和历史:', text: '设置、最近答案（最多 10 条）、错误日志（最多 20 条）、配置和模型视觉 capability 缓存存储在电脑本地存储中。可以关闭历史记录，或设置为退出时清除。' },
              { strong: 'Cue Air（实验室）:', text: '仅在开启功能时，电脑会打开临时本地 HTTP 服务器。同一 Wi-Fi 的手机可以使用二维码令牌连接，并只能看到最新一条答案。没有账号、云端或历史；关闭功能或退出应用后服务器关闭。请勿分享二维码和 URL。' },
              { strong: '更新检查:', text: 'Cue 检查 GitHub Releases 上经过签名的 latest.json。该请求适用 GitHub 的隐私政策。' },
            ],
          },
        ],
      },
      {
        title: '4. 保存期限与删除',
        blocks: [
          { kind: 'p', text: 'Cue 不创建账号，制作者也不保存任何用户数据。可以在应用设置中清除本地历史，或在卸载前后自行清理。Windows 凭据管理器中的 API 密钥在卸载后可能残留，因此在共用电脑上请手动删除。' },
        ],
      },
      {
        title: '5. 儿童与敏感信息',
        blocks: [
          { kind: 'p', text: 'Cue 不面向儿童，禁止在考试、资格考试或作业中使用。屏幕捕获可能包含身份证号、金融信息、密码等敏感信息，请在捕获前检查屏幕内容，只使用可信的 AI 提供商或本地 AI。' },
        ],
      },
      {
        title: '6. 联系与变更',
        blocks: [
          { kind: 'p', text: '隐私相关问题请到 {issues} 提交。本政策可能因功能或法律变化而更新；变更时会更新本页面的最后更新日期。' },
        ],
      },
    ],
    terms: [
      {
        title: '1. 适用',
        blocks: [
          { kind: 'p', text: '本条款适用于 kalpha（최재영）提供的 Windows 桌面应用 Cue 及本介绍网站。下载、安装或使用 Cue 即视为已阅读并同意本条款、PolyForm Noncommercial License 1.0.0 及仓库中的文档。' },
        ],
      },
      {
        title: '2. 许可证与免责声明',
        blocks: [
          { kind: 'p', text: 'Cue 源代码基于 PolyForm Noncommercial License 1.0.0 提供。早期版本（1.6.3 及以前）按 MIT 许可证提供。禁止商业使用、转售和收费分发。应用和网站按“现状（AS IS）”提供，不对适销性、特定用途适用性、非侵权、无错误、不中断或准确性作任何明示或默示保证。' },
        ],
      },
      {
        title: '3. 考试规则与用户责任',
        blocks: [
          { kind: 'p', text: 'Cue 通常在考试、资格考试、在线评估和作业中被禁止使用。用户在使用前必须自行确认该考试的最新规则和法律，并仅在允许的考试中使用。' },
          { kind: 'p', text: 'Cue 不保证无法被检测。监考环境可能检查进程、服务、窗口列表、摄像头、屏幕共享和网络痕迹。是否以及如何使用 Cue 及其后果，完全由用户本人负责。' },
        ],
      },
      {
        title: '4. 第三方 AI 服务与费用',
        blocks: [
          { kind: 'p', text: 'Cue 可能与用户选择的第三方 AI 提供商（OpenCode、OpenAI、Google、Anthropic、自定义服务器、Ollama、LM Studio 等）通信。各服务的条款、费用、可用性和数据处理属于用户与该提供商之间的关系，Cue 制作者不控制也不承担责任。外部 API 费用由用户另行承担。' },
        ],
      },
      {
        title: '5. 禁止行为',
        blocks: [
          { kind: 'p', text: '用户不得进行以下行为：' },
          {
            kind: 'ul',
            items: [
              '将 Cue 用于考试规则、法律或机构条款禁止的考试作弊行为',
              '未经许可使用他人的 API 密钥、账号或设备',
              '商业销售、转售、收费分发或收费托管 Cue 或其衍生作品',
              '用于违法、有害目的或侵害他人权利',
              '未经授权捕获或传输侵犯第三方版权、隐私或保密信息的画面',
            ],
          },
        ],
      },
      {
        title: '6. 责任限制',
        blocks: [
          { kind: 'p', text: '在适用法律允许的最大范围内，Cue 制作者和分发者不对因使用 Cue 或本网站而产生的间接、附带、特殊、惩罚性或后果性损害、数据丢失、机会损失、考试无效、处分、应试限制、资格或学位取消、刑事或民事责任、第三方服务故障或费用承担责任。' },
        ],
      },
      {
        title: '7. 变更、准据法与联系',
        blocks: [
          { kind: 'p', text: 'Cue 和本条款可能不经事先通知而变更。变更后的条款自在本页面发布时生效。本条款适用大韩民国法律，强制性规定除外。如有疑问请通过 {issues} 联系。本文件不构成法律建议。' },
        ],
      },
    ],
    legal: [
      {
        title: '一句话总结',
        blocks: [
          { kind: 'p', text: '在考试中使用 Cue 在大多数考试中属于违规。违规不仅可能导致考试无效、应试限制或处分，还可能导致刑事处罚（罚金、监禁、缓刑）或取消入学、学位。使用 Cue 本身并不当然构成特定犯罪，但如果被认定以欺骗手段妨害考试监督或考试实施工作，或取得不正当结果，可能涉及刑事责任。' },
        ],
      },
      {
        title: '1. 可能同时承担的责任',
        blocks: [
          {
            kind: 'ul',
            items: [
              { strong: '违反考试规则:', text: '考试无效、成绩取消、警告、停学、退学等处分' },
              { strong: '行政制裁:', text: '暂停应试资格，取消合格、资格或学位' },
              { strong: '刑事责任:', text: '以欺骗手段妨害公务执行、妨害业务、伪造私文书或公文书等' },
              { strong: '民事责任:', text: '可能承担损害赔偿或返还不当得利' },
            ],
          },
        ],
      },
      {
        title: '2. 按考试类型的制裁示例',
        blocks: [
          {
            kind: 'table',
            head: ['考试', '主要制裁'],
            rows: [
              ['国家公务员录用考试', '停止/无效考试、取消合格、5 年暂停应试资格'],
              ['国家技术资格考试', '停止/无效考试、3 年暂停应试资格'],
              ['公认中介士考试', '考试无效、5 年暂停应试资格'],
              ['大学修学能力考试', '当次考试无效，视类型从次年起暂停应试资格 1 年'],
              ['大学入学/学位', '取消入学许可，可能撤销不正当取得的学位'],
              ['学校/大学考试', '成绩无效，按校规给予警告、停学、退学等处分'],
            ],
          },
        ],
      },
      {
        title: '3. 刑事处罚可能性',
        blocks: [
          {
            kind: 'ul',
            items: [
              '在公务员监督的国家考试中作弊：刑法第137条以欺骗手段妨害公务执行 — 5 年以下监禁或 1 千万韩元以下罚金',
              '在学校、大学或民间机构考试中以不正当方法作答：刑法第314条第1款妨害业务 — 5 年以下监禁或 1 千 5 百万韩元以下罚金',
              '提供答案或提供、介绍设备的人也可能作为共同正犯、教唆犯或帮助犯受到处罚。',
            ],
          },
          { kind: 'p', note: true, text: '以上为摘要，实际适用取决于考试类型、证据、管辖和事实关系。' },
        ],
      },
      {
        title: '4. 使用 Cue 时尤其注意',
        blocks: [
          {
            kind: 'ul',
            items: [
              '不保证无法被检测。监考程序、屏幕共享、摄像头和监考人员可能检查进程、服务、窗口列表、LED、亮度和执行痕迹。',
              '答案历史、错误日志、设置等本地记录可能在扣押、提交或取证过程中成为证据。',
              '海外考试适用该国法律和考试机构规定。',
              'Cue 以 PolyForm Noncommercial 1.0.0 无保证提供，但这不免除用户的刑事、行政或规则违规责任。',
            ],
          },
        ],
      },
      {
        title: '5. 完整文档与联系',
        blocks: [
          { kind: 'p', text: '更多内容请在 {legalDoc} 查看。本页面是一般信息，不构成法律建议。如需申诉或应对，请咨询律师等专业人士，并确认考试机构的公告、处分通知书和异议申请期限。' },
        ],
      },
    ],
  },
}
