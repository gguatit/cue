import type { SiteCopy } from './ko'

export const en: SiteCopy = {
  meta: {
    title: 'Cue — the question under your pointer, in one quiet action',
    description:
      'Cue is a local-first Windows desktop app that captures the question under your pointer, asks the vision AI you connected, and shows the answer through an overlay, tray icon, keyboard LED, screen brightness, or Cue Air. v{version}, PolyForm Noncommercial 1.0.0.',
    legalDescription:
      'Cue {title}. Cue is a local-first Windows desktop app with no server, account, or telemetry.',
  },
  language: { label: 'Language' },
  nav: {
    home: 'Cue home',
    main: 'Main sections',
    mobile: 'Mobile sections',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    download: 'Download',
    items: [
      { href: '#how', label: 'How it works' },
      { href: '#features', label: 'Features' },
      { href: '#honest', label: 'Honest notes' },
      { href: '#privacy', label: 'Privacy' },
      { href: '#compat', label: 'Compatibility' },
      { href: '#faq', label: 'FAQ' },
    ],
  },
  warning: {
    kicker: 'WARNING · NOT FOR EXAMS',
    text: 'Cue was built for research and used only as a personal assistant and for quiz practice — never in real exams, licensing tests, or graded work. Exam use can void results, restrict eligibility, trigger discipline, revoke credentials, and create criminal or civil liability. You bear full responsibility; the creator and contributors accept none.',
    link: 'Legal risks & liability',
  },
  hero: {
    title1: 'The question under your pointer,',
    title2: 'in one quiet action.',
    desc: 'Cue captures the question your pointer is on in Windows, asks the vision AI you connected, and shows the answer through an overlay, tray icon, keyboard LED, screen brightness, or your phone. No server, no account.',
    download: 'Download Cue {version}',
    source: 'View source on GitHub',
    note: 'The installer is downloaded directly from GitHub Releases. · About 303 MB · Windows 10/11 x64',
    badges: ['NO ACCOUNT', 'NO TELEMETRY', 'BYO API KEY', 'LOCAL AI READY'],
    motionCaption: 'MOTION STUDY · simplified example of the real screen',
    mobileNavLabel: 'Mobile menu',
    questionKicker: 'QUESTION 01 · SAMPLE',
    question: 'What is 2 + 2?',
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
    { value: '00', label: 'Cue servers' },
    { value: '00', label: 'Accounts' },
    { value: '00', label: 'Telemetry' },
    { value: '05', label: 'Answer display modes' },
  ],
  how: {
    title: 'One action, four steps.',
    intro: 'No copying the question or moving the answer around. Capture to display is one connected flow.',
    note: 'Shortcuts, mouse buttons, display modes, and shortcut conflict checks can be changed in Settings.',
    steps: [
      {
        no: '01',
        title: 'Connect',
        description:
          'Connect with your own key to OpenCode Go/Zen, OpenAI, Google, Anthropic, or a local Ollama/LM Studio server. Use the connection test to confirm the model supports vision.',
      },
      {
        no: '02',
        title: 'Aim',
        description:
          'Put the pointer on the question, hold the default answer shortcut Ctrl + Alt + Win, and click a mouse button.',
      },
      {
        no: '03',
        title: 'Capture · infer',
        description:
          'Only the monitor with the cursor is sent to the vision AI, cropped around the pointer when needed. Streaming, cross-checking, and a fallback profile are optional.',
      },
      {
        no: '04',
        title: 'Quiet answer',
        description:
          'See the answer however you prefer: overlay, camouflaged tray icon, full-screen flash, keyboard LED, screen brightness, or Cue Air in the Lab.',
      },
    ],
  },
  features: {
    title: 'Only what is needed, tightly built.',
    intro: 'Not a general-purpose AI client — one focused flow for the question under the pointer.',
    captureTitle: 'Pointer-centered capture',
    captureDesc:
      'Capture targets only the monitor with the cursor, not the whole desktop. When needed, a 1600×1000 area around the pointer keeps requests light.',
    displayTitle: 'Five answer displays',
    displayItems: [
      ['Overlay', 'A small panel beside the cursor or in a screen corner'],
      ['Camouflaged tray', 'A tray icon that looks like a system icon'],
      ['Full-screen flash', 'A brief flash that can show several answer candidates'],
      ['Keyboard LED', 'Blink the Caps, Num, or Scroll lock LED'],
      ['Screen brightness', 'Blink brightness through DDC/CI or gamma'],
    ],
    aiTitle: 'Only the AI you choose',
    aiDesc:
      'Use your own API key or local model. Cue handles provider protocol differences, streaming, and retries.',
    aiBullets: ['· Descriptive streaming', '· Cross-checking', '· Fallback model/profile', '· Local-only mode', '· Shared request budget', '· Stage latency & tokens'],
    quietTitle: 'Quiet and protected, as-is',
    quietItems: [
      ['Meeting-safe mode', 'When a meeting or screen share is detected, hide visual output and use only LED/brightness'],
      ['Fail-closed capture protection', 'If protection or affinity verification fails, the answer is not shown'],
      ['Hide on focus loss', 'Hide the settings window on Alt+Tab or when another app is clicked'],
      ['Panic clear', 'Immediately clear the answer, history, clipboard, and Cue Air with a shortcut'],
    ],
    quietNote:
      'Protection features are best effort and do not guarantee undetectability. They cannot stop hardware capture devices, administrator rights, or Group Policy.',
    airTitle: 'Only the latest answer on your phone',
    airDesc:
      'Open the QR code on a phone on the same Wi-Fi to see only the latest answer. No account, cloud, or history.',
    airLines: ['Temporary local server', 'Stops immediately when disabled or when Cue quits', 'Do not share the QR code'],
    personalizeTitle: 'Fit it to your screen',
    personalizeItems: [
      ['5 languages', '한국어 · English · 日本語 · 简体中文 · Русский'],
      ['2–9 answers', 'A–I · 1–9 · ①–⑨ labels'],
      ['Camouflage icons', '30+ tray icons, including the Cue logo'],
      ['Theme', 'Dark · Light · System accent colors'],
    ],
    localTitle: 'History stays on this PC too',
    localDesc:
      'The 10 most recent answers and 20 error entries are stored locally only. You can turn history off or clear it on quit.',
  },
  honest: {
    title1: 'To be clear,',
    title2: 'this is not a universal app.',
    items: [
      ['Use in most exams is prohibited.', 'Using Cue in exams, licensing tests, or coursework can lead to exam invalidation, grade or credential cancellation, discipline, and criminal or civil liability. Use it only where allowed.'],
      ['Undetectability is not guaranteed.', 'Supervised environments can inspect processes, services, window lists, webcams, screen sharing, and network traces.'],
      ['AI answers can be wrong.', 'Even vision-capable models can be wrong depending on the question, image quality, and language. Final verification is the user’s responsibility.'],
      ['Costs and hardware are separate.', 'The app is source-available under PolyForm Noncommercial 1.0.0 for noncommercial use; commercial use, resale, and paid distribution are prohibited. External AI APIs require their own plans and keys. Local AI is free but may be slow or lack vision depending on your PC and model.'],
      ['The scope is intentionally narrow.', 'Windows only, with no OCR text mode, multi-question batch solving, follow-up questions, or mobile app. It will not work perfectly in every app or environment.'],
      ['Protection is best effort.', 'Administrator rights, Group Policy, kernel-level tools, and hardware capture devices cannot be blocked.'],
    ],
    asideTitle: 'Use it only in exams where it is allowed.',
    asideDesc:
      'You are entirely responsible for whether and how you use Cue and for the consequences. The creator and distributor do not assume responsibility for exam rule violations, invalidation, discipline, or criminal or civil liability.',
    legalBtn: 'Read legal risk notes',
    docBtn: 'Full legal risk document (GitHub)',
    asideNote: 'This is general information, not legal advice. Check the latest exam rules and laws directly.',
  },
  privacy: {
    title1: 'Your screen and keys',
    title2: 'stay on your PC.',
    desc: 'Cue has no account, subscription, or server. Settings, history, and keys stay local; screenshots go only to the AI provider you configured or to a local AI.',
    bullets: [
      'No server · account · subscription · telemetry',
      'API keys are stored only in Windows Credential Manager',
      'Keys are never included in logs, backups, or profiles',
      'Local-only mode blocks every non-loopback request',
      'Only signed GitHub Releases updates are used',
      'Source-available under PolyForm Noncommercial 1.0.0 — inspect it yourself',
    ],
    link: 'Read the privacy policy',
    flow: [
      ['01', 'Pointer + screen', 'Local'],
      ['02', 'Cue capture · crop', 'On this PC'],
      ['03', 'AI request', 'Your provider / local AI'],
      ['04', 'Answer display', 'Overlay · tray · LED · Cue Air'],
    ],
    table: [
      ['API KEY', 'Windows Credential Manager'],
      ['HISTORY', 'Stored on this PC only'],
      ['TELEMETRY', 'None'],
      ['CUE AIR', 'Temporary local server · same Wi-Fi'],
    ],
    airNote: 'Cue Air is a Lab feature. The server opens only while enabled, serves only the latest answer, and closes immediately when disabled or when Cue quits.',
  },
  compat: {
    title: 'Requirements and AI.',
    intro: 'Built-in presets are locked to their official endpoints. Custom allows only HTTPS or loopback HTTP.',
    rows: [
      ['OS', 'Windows 10 / 11 x64'],
      ['Install', 'perMachine NSIS · one UAC prompt · WebView2 offline installer included'],
      ['Current version', 'v{version} · about 303 MB'],
      ['AI providers', 'OpenCode Go · Zen, OpenAI, Google, Anthropic, Custom'],
      ['Local AI', 'Ollama (11434) · LM Studio (1234) · loopback needs no API key'],
      ['Answer language', 'Auto · 한국어 · English · 日本語 · 简体中文 · Русский'],
      ['UI language', '한국어 · English · 日本語 · 简体中文 · Русский'],
      ['Updates', 'Signed GitHub Releases verification · auto-check optional'],
      ['License', 'PolyForm Noncommercial 1.0.0 (earlier versions MIT)'],
    ],
    links: ['Architecture', 'AI harness', 'Provider compatibility'],
  },
  download: {
    title1: 'Download',
    title2: 'Cue {version}.',
    desc: 'The installer and updates are downloaded directly from GitHub Releases. This site does not host the installer.',
    getButton: 'Get {file}',
    allReleases: 'View all releases',
    note: 'Windows 10/11 x64 · about 303 MB · one UAC prompt · {portable}',
    portable: 'standalone cue.exe',
    copyAria: 'Copy SHA-256',
    copy: 'Copy',
    copied: 'Copied',
    fileMeta: 'File size {size} · Release v{version} · {notes}',
    releaseNotes: 'release notes',
    quickTitle: 'Three minutes after install',
    quickSteps: [
      ['Run the installer', 'The perMachine install needs one UAC confirmation.'],
      ['Settings → AI', 'Choose a provider and model, or connect local AI, then run the connection test.'],
      ['Settings → Display', 'Turn on at least one answer display: overlay, tray, LED, and so on.'],
      ['Trigger over a question', 'Hold Ctrl + Alt + Win and click a mouse button.'],
    ],
    shortcutNote: 'You can change the default shortcut in Settings → Input. Conflict checks and a test mode are included.',
  },
  faq: {
    title: 'Frequently asked questions.',
    items: [
      ['Is it completely free?', 'The Cue app is free for personal and noncommercial use under PolyForm Noncommercial 1.0.0; commercial use, resale, and paid distribution are prohibited. There is no server, account, or subscription. External AI providers such as OpenAI, Google, Anthropic, and OpenCode require their own plans and API keys, paid directly to those providers. Local AI such as Ollama and LM Studio has no separate API cost, but speed and quality depend on your PC and model.'],
      ['Where are API keys stored?', 'API keys are stored only in Windows Credential Manager. They are not included in settings backup JSON, profiles, logs, or history. Screenshots go only to the AI provider you configured or to loopback local AI; no Cue server exists.'],
      ['Can I use it in exams?', 'No. Cue is generally prohibited in exams, licensing tests, and coursework. Using it can lead to exam invalidation, grade or credential cancellation, discipline, and criminal or civil liability. Cue does not guarantee undetectability. Use it only in exams where it is allowed. See the legal risk notes for details.'],
      ['Can I see answers on my phone?', 'Enable Cue Air in the Lab and the PC creates a temporary local server and QR code. A phone on the same Wi-Fi sees only the latest answer. There is no account, cloud, or history, and the server stops when the feature is disabled or Cue quits. It uses local HTTP, so do not share the QR code.'],
      ['Can I use it without the internet?', 'Yes, with local AI. Choose the loopback address for Ollama or LM Studio in the AI tab to work without an API key. Turn on local-only mode in Settings to block non-loopback requests and prevent accidental cloud sends.'],
      ['Which models work?', 'Because Cue reads the screen, the model must support vision input. Load the model list and use the connection test. Vision support varies by provider and version; a model without vision may fail to answer.'],
      ['How do updates work?', 'Cue checks the signed latest.json on GitHub Releases and reports new versions. Installation starts only after you confirm, and only updates that pass signature verification are used. Auto-check can be turned off.'],
      ['Is any data left after uninstalling?', 'The uninstaller removes the install folder, ProgramData protection files, scheduled tasks, and service. API keys in Windows Credential Manager and WebView data may remain, so on a shared PC check and remove Cue entries in Credential Manager after uninstalling.'],
    ],
    moreBefore: 'For more questions or bug reports, open an issue on ',
    moreAfter: '.',
  },
  footer: {
    tagline: 'A Windows desktop app that reads the question under your pointer, asks the AI you connected, and shows the answer quietly.',
    download: 'Download',
    testLab: 'Cue Test Lab',
    releases: 'GitHub Releases',
    source: 'Source code',
    readme: 'README',
    architecture: 'Architecture',
    aiHarness: 'AI harness',
    changelog: 'Changelog',
    privacy: 'Privacy policy',
    terms: 'Terms of use',
    legalRisk: 'Legal risk notes',
    security: 'Security policy',
    copyright: '© 2026 kalpha (Jae-young Choi). PolyForm Noncommercial 1.0.0. Cue must not be used to violate exam rules.',
    noCookies: 'This site uses no cookies or analytics.',
  },
  legal: {
    titles: {
      privacy: 'Privacy Policy',
      terms: 'Terms of Use and Disclaimer',
      legal: 'Exam Cheating Legal Risk Notes',
    },
    nav: { privacy: 'Privacy', terms: 'Terms', legal: 'Legal risk' },
    back: '← Back to Cue home',
    updated: 'Last updated: December 27, 2026',
    footer: '© 2026 kalpha (Jae-young Choi) · PolyForm Noncommercial 1.0.0',
    testLab: 'Cue Test Lab',
    privacy: [
      {
        title: '1. Overview',
        blocks: [
          { kind: 'p', text: 'Cue is a local-first desktop app for Windows. The Cue app itself does not use an account, subscription, Cue server, or any analytics, advertising, or telemetry SDK. This website is a static site that provides information about Cue and download links.' },
        ],
      },
      {
        title: '2. This website',
        blocks: [
          { kind: 'p', text: 'This website is served as Cloudflare Workers static assets. The site itself sets no cookies and runs no analytics. Cloudflare may process ordinary server logs (IP address, browser details, request time, and so on) for request delivery, security, and incident response under Cloudflare’s privacy policy.' },
          { kind: 'p', text: 'Download buttons lead to GitHub Releases. Data processing on GitHub is governed by GitHub’s privacy policy.' },
        ],
      },
      {
        title: '3. Data the app processes',
        blocks: [
          {
            kind: 'ul',
            items: [
              { strong: 'Screen capture:', text: 'When you request an answer, Cue captures the monitor with the cursor. The image is sent only to the AI provider you configured or to a loopback local AI. It is never sent to or stored on the Cue creator’s server.' },
              { strong: 'AI provider data:', text: 'Screens and prompts sent to external providers such as OpenAI, Google, Anthropic, OpenCode, or a custom endpoint are governed by that provider’s terms and privacy policy. Local AI (Ollama, LM Studio) does not send data outside your PC.' },
              { strong: 'API keys:', text: 'Stored only in Windows Credential Manager. They are not included in settings backups, profiles, error logs, or answer history.' },
              { strong: 'Local settings and history:', text: 'Settings, recent answers (up to 10), error log (up to 20), profiles, and the model vision capability cache are stored in local storage on this PC. You can disable history or clear it on quit.' },
              { strong: 'Cue Air (Lab):', text: 'A temporary local HTTP server opens on the PC only while the feature is enabled. A phone on the same Wi-Fi can connect with the QR token and see only the latest answer. There is no account, cloud, or history, and the server closes when disabled or when Cue quits. Do not share the QR code or URL.' },
              { strong: 'Update check:', text: 'Cue checks the signed latest.json on GitHub Releases. GitHub’s privacy policy applies to that request.' },
            ],
          },
        ],
      },
      {
        title: '4. Retention and deletion',
        blocks: [
          { kind: 'p', text: 'Cue creates no account and the creator holds no user data. You can clear local history in settings or remove it before or after uninstalling. API keys in Windows Credential Manager may remain after uninstalling, so delete them manually on a shared PC.' },
        ],
      },
      {
        title: '5. Children and sensitive information',
        blocks: [
          { kind: 'p', text: 'Cue is not directed at children and must not be used in exams, licensing tests, or coursework. Screenshots may contain sensitive information such as national ID numbers, financial data, or passwords; check the screen before capturing and use only a trusted AI provider or local AI.' },
        ],
      },
      {
        title: '6. Contact and changes',
        blocks: [
          { kind: 'p', text: 'For privacy questions, open an issue on {issues}. This policy may be updated as features or laws change; when it changes, the last-updated date on this page is updated.' },
        ],
      },
    ],
    terms: [
      {
        title: '1. Scope',
        blocks: [
          { kind: 'p', text: 'These terms apply to the Windows desktop app Cue and this landing website provided by kalpha (Jae-young Choi). By downloading, installing, or using Cue, you are deemed to have read and agreed to these terms, the PolyForm Noncommercial License 1.0.0, and the documents in the repository.' },
        ],
      },
      {
        title: '2. License and warranty disclaimer',
        blocks: [
          { kind: 'p', text: 'Cue source code is provided under the PolyForm Noncommercial License 1.0.0. Earlier versions (1.6.3 and earlier) are provided under the MIT License. Commercial use, resale, and paid distribution are prohibited. The app and website are provided “AS IS”, without express or implied warranties of merchantability, fitness for a particular purpose, non-infringement, error-free or uninterrupted operation, or accuracy.' },
        ],
      },
      {
        title: '3. Exam rules and user responsibility',
        blocks: [
          { kind: 'p', text: 'Cue is generally prohibited in exams, licensing tests, online assessments, and coursework. Users must check the latest rules and laws for their exam before use and use Cue only where allowed.' },
          { kind: 'p', text: 'Cue does not guarantee undetectability. Processes, services, window lists, webcams, screen sharing, and network traces can be inspected in supervised environments. You are entirely responsible for whether and how you use Cue and for the consequences.' },
        ],
      },
      {
        title: '4. Third-party AI services and costs',
        blocks: [
          { kind: 'p', text: 'Cue can communicate with third-party AI providers you choose (OpenCode, OpenAI, Google, Anthropic, custom servers, Ollama, LM Studio, and others). Each service’s terms, pricing, availability, and data handling are between you and that provider; the Cue creator does not control or assume responsibility for them. External API charges are paid by you separately.' },
        ],
      },
      {
        title: '5. Prohibited conduct',
        blocks: [
          { kind: 'p', text: 'You must not:' },
          {
            kind: 'ul',
            items: [
              'Use Cue for exam cheating prohibited by exam rules, laws, or institutional terms',
              'Use another person’s API key, account, or device without permission',
              'Use Cue for unlawful or harmful purposes or to infringe the rights of others',
              'Capture or transmit screens that infringe third-party copyright, privacy, or confidential information without authorization',
              'Sell, resell, paid-distribute, or paid-host Cue or derivative works',
            ],
          },
        ],
      },
      {
        title: '6. Limitation of liability',
        blocks: [
          { kind: 'p', text: 'To the maximum extent permitted by applicable law, the Cue creator and distributor are not liable for indirect, incidental, special, punitive, or consequential damages, data loss, lost opportunities, exam invalidation, discipline, test-taking restrictions, credential or degree revocation, criminal or civil liability, or third-party service outages or charges arising from the use of Cue or this website.' },
        ],
      },
      {
        title: '7. Changes, governing law, contact',
        blocks: [
          { kind: 'p', text: 'Cue and these terms may change without prior notice. Changes take effect when posted on this page. These terms are governed by the laws of the Republic of Korea, except for mandatory provisions. For questions, contact us via {issues}. This document is not legal advice.' },
        ],
      },
    ],
    legal: [
      {
        title: 'In one sentence',
        blocks: [
          { kind: 'p', text: 'Using Cue in an exam violates the rules of most exams. Rule violations can lead not only to exam invalidation, test-taking restrictions, or discipline, but also to criminal punishment (fines, imprisonment, or suspended sentences) or admission and degree revocation. Cue use alone is not a specific crime, but criminal liability may arise if it is judged to have obstructed exam supervision or administration by deception or to have obtained dishonest results.' },
        ],
      },
      {
        title: '1. Related liabilities',
        blocks: [
          {
            kind: 'ul',
            items: [
              { strong: 'Exam rule violation:', text: 'Exam invalidation, grade cancellation, warning, suspension, expulsion, or other discipline' },
              { strong: 'Administrative sanctions:', text: 'Suspension of test eligibility, cancellation of pass, credential, or degree' },
              { strong: 'Criminal liability:', text: 'Obstruction of official duties by deception, obstruction of business, forgery of private or official documents, and similar offenses' },
              { strong: 'Civil liability:', text: 'Possible damages or restitution of unjust enrichment' },
            ],
          },
        ],
      },
      {
        title: '2. Sanction examples by exam type',
        blocks: [
          {
            kind: 'table',
            head: ['Exam', 'Main sanctions'],
            rows: [
              ['National civil service appointment exam', 'Exam suspension/invalidation, pass cancellation, 5-year test eligibility suspension'],
              ['National technical qualification exam', 'Test suspension/invalidation, 3-year test eligibility suspension'],
              ['Certified real estate agent exam', 'Exam invalidation, 5-year test eligibility suspension'],
              ['College Scholastic Ability Test', 'Current exam invalidation; 1-year eligibility suspension from the following year depending on the case'],
              ['University admission/degree', 'Admission offer cancellation, revocation of fraudulently obtained degrees'],
              ['School/university exams', 'Grade invalidation, warning, suspension, expulsion, or other discipline under school rules'],
            ],
          },
        ],
      },
      {
        title: '3. Potential criminal penalties',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Cheating on a national exam supervised by a public official: Criminal Act Article 137 (obstruction of official duties by deception) — up to 5 years imprisonment or a fine up to KRW 10 million',
              'Writing answers dishonestly in school, university, or private institution exams: Criminal Act Article 314(1) (obstruction of business) — up to 5 years imprisonment or a fine up to KRW 15 million',
              'A person who provides or brokers answers or equipment may also be punished as a co-principal, instigator, or accessory.',
            ],
          },
          { kind: 'p', note: true, text: 'This is a summary; actual application depends on the exam type, evidence, jurisdiction, and facts.' },
        ],
      },
      {
        title: '4. Points to watch when using Cue',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Undetectability is not guaranteed. Proctoring tools, screen sharing, webcams, and invigilators can inspect processes, services, window lists, LEDs, brightness, and execution traces.',
              'Locally stored records such as answer history, error logs, and settings can become evidence in seizure, submission, or forensics.',
              'For overseas exams, the laws of that country and the exam provider’s rules apply.',
              'Cue is provided under PolyForm Noncommercial 1.0.0 without warranty, but that does not exempt users from criminal, administrative, or rule-based liability.',
            ],
          },
        ],
      },
      {
        title: '5. Full document and contact',
        blocks: [
          { kind: 'p', text: 'More details are available in {legalDoc}. This page is general information, not legal advice. If you need to appeal or respond, consult a lawyer or other expert and check the exam provider’s notices, disposition letters, and appeal deadlines.' },
        ],
      },
    ],
  },
}
