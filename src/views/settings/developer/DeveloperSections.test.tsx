import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults, mergeSettings, useSettings } from '../../../stores/settings'
import { useAnswer } from '../../../stores/answer'
import type { RequestPreview } from '../../../lib/tauri'
import { buildDeveloperDiagnostics, type DiagnosticsInput } from '../../../lib/developerDiagnostics'

const mocks = vi.hoisted(() => ({
  isTauri: vi.fn(() => false),
  devPromptDefaults: vi.fn(),
  devPreviewRequest: vi.fn(),
  copyText: vi.fn(),
  runtimeStatus: vi.fn(),
  shortcutInstalled: vi.fn(),
  captureProtectionStatus: vi.fn(),
  guardEnabled: vi.fn(),
  protectionStatus: vi.fn(),
  defenderExclusionStatus: vi.fn(),
  meetingSignals: vi.fn(),
  hasApiKey: vi.fn(),
  cueAirStatus: vi.fn(),
  getAutostart: vi.fn(),
  runtimeDiagnostics: vi.fn(),
  refreshInput: vi.fn(),
  cleanupUpdateFiles: vi.fn(),
  applySettingsPatch: vi.fn(),
}))

vi.mock('../../../lib/tauri', () => ({
  isTauri: mocks.isTauri,
  devPromptDefaults: mocks.devPromptDefaults,
  devPreviewRequest: mocks.devPreviewRequest,
  copyText: mocks.copyText,
  runtimeStatus: mocks.runtimeStatus,
  shortcutInstalled: mocks.shortcutInstalled,
  captureProtectionStatus: mocks.captureProtectionStatus,
  guardEnabled: mocks.guardEnabled,
  protectionStatus: mocks.protectionStatus,
  defenderExclusionStatus: mocks.defenderExclusionStatus,
  meetingSignals: mocks.meetingSignals,
  hasApiKey: mocks.hasApiKey,
  cueAirStatus: mocks.cueAirStatus,
  getAutostart: mocks.getAutostart,
  runtimeDiagnostics: mocks.runtimeDiagnostics,
  refreshInput: mocks.refreshInput,
  cleanupUpdateFiles: mocks.cleanupUpdateFiles,
  blinkAnswer: vi.fn(),
  blinkBrightness: vi.fn(),
  cancelAnswer: vi.fn(),
  captureAndAnswer: vi.fn(),
  clearClipboard: vi.fn(),
  devTraceClear: vi.fn(),
  devTraceSetOptions: vi.fn(),
  devEditorOpen: vi.fn(),
  devEditorWrite: vi.fn(),
  devEditorReadFiles: vi.fn(),
  devEditorRemove: vi.fn(),
  hideOverlay: vi.fn(),
  meetingActive: vi.fn(),
  publishCueAir: vi.fn(),
  showOverlay: vi.fn(),
  setTrayIcons: vi.fn(),
  setTrayVisible: vi.fn(),
}))

vi.mock('../../../lib/settingsApply', () => ({
  applySettingsPatch: mocks.applySettingsPatch,
}))

import PromptProtocolSection, {
  PromptProtocolView,
  effectiveProtocolOverride,
  validatePromptsJson,
} from './PromptProtocolSection'
import { ExternalEditorView } from './ExternalEditorCard'
import RequestPreviewSection, {
  RequestPreviewContent,
  RequestPreviewView,
  localizePreviewNote,
} from './RequestPreviewSection'
import DiagnosticsSection, { DiagnosticsView } from './DiagnosticsSection'
import MaintenanceSection, { MaintenanceView, type MaintenanceViewProps } from './MaintenanceSection'

beforeEach(() => {
  useSettings.setState({ ...defaults, language: 'ko' })
  useAnswer.setState({ history: [], log: [], lastRequest: null })
  mocks.isTauri.mockReturnValue(false)
  for (const fn of Object.values(mocks)) {
    if (fn !== mocks.isTauri) fn.mockReset()
  }
})

const previewFixture: RequestPreview = {
  api: 'chat',
  protocol: 'auto',
  candidates: ['chat', 'responses'],
  method: 'POST',
  url: 'https://api.example.com/v1/chat/completions?alt=sse',
  headers: [
    { name: 'content-type', value: 'application/json' },
    { name: 'authorization', value: '<redacted>' },
  ],
  prompt: 'PROMPT_TEXT',
  body: {
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'PROMPT_TEXT' },
          { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,<image omitted>' } },
        ],
      },
    ],
  },
  stream: true,
  keyAvailable: false,
  notes: [
    'Sample cursor/size used',
    'Image omitted',
    'No API key stored; request will fail',
    'custom backend note',
  ],
}

describe('RequestPreviewSection', () => {
  it('localizes known preview notes and keeps unknown notes', () => {
    const translate = (_en: string, ko: string) => ko
    expect(localizePreviewNote('Sample cursor/size used', translate)).toBe('샘플 커서/크기 사용')
    expect(localizePreviewNote('Image omitted', translate)).toBe('이미지 생략됨')
    expect(localizePreviewNote('Paraphrase adds an extra request', translate)).toBe(
      '패러프레이즈는 요청을 한 번 더 보냅니다',
    )
    expect(localizePreviewNote('No API key needed for loopback endpoint', translate)).toBe(
      '루프백 엔드포인트에는 API 키가 필요하지 않습니다',
    )
    expect(localizePreviewNote('No API key stored; request will fail', translate)).toBe(
      '저장된 API 키가 없어 실제 요청은 실패합니다',
    )
    expect(localizePreviewNote('custom backend note', translate)).toBe('custom backend note')
  })

  it('shows a run-in-the-Cue-app message outside Tauri without invoking IPC', () => {
    const html = renderToStaticMarkup(<RequestPreviewSection />)
    expect(html).toContain('Cue 앱에서 실행하면 요청 미리보기를 볼 수 있습니다.')
    expect(mocks.devPreviewRequest).not.toHaveBeenCalled()
  })

  it('renders the loaded preview mode and hides stale preview while loading', () => {
    const loaded = { preview: previewFixture, mode: 'choice' as const }
    const loadingHtml = renderToStaticMarkup(<RequestPreviewContent loading loaded={loaded} />)
    expect(loadingHtml).toContain('미리보기를 만드는 중…')
    expect(loadingHtml).not.toContain('PROMPT_TEXT')
    expect(loadingHtml).not.toContain('객관식')

    const loadedHtml = renderToStaticMarkup(<RequestPreviewContent loading={false} loaded={loaded} />)
    expect(loadedHtml).toContain('객관식')
    expect(loadedHtml).not.toContain('서술형')

    expect(renderToStaticMarkup(<RequestPreviewContent loading={false} loaded={null} />)).toBe('')
  })

  it('renders redacted headers, prompt, body, key availability, mode, notes, and hint', () => {
    const html = renderToStaticMarkup(<RequestPreviewView preview={previewFixture} mode="text" />)
    expect(html).toContain('서술형')
    expect(html).toContain('chat')
    expect(html).toContain('auto')
    expect(html).toContain('chat, responses')
    expect(html).toContain('POST')
    expect(html).toContain('https://api.example.com/v1/chat/completions?alt=sse')
    expect(html).toContain('content-type')
    expect(html).toContain('application/json')
    expect(html).toContain('authorization')
    expect(html).toContain('&lt;redacted&gt;')
    expect(html).toContain('PROMPT_TEXT')
    expect(html).toContain('&lt;image omitted&gt;')
    expect(html).toContain('스트림')
    expect(html).toContain('API 키 사용 가능')
    expect(html).toContain('아니오')
    expect(html).toContain('샘플 커서/크기 사용')
    expect(html).toContain('이미지 생략됨')
    expect(html).toContain('저장된 API 키가 없어 실제 요청은 실패합니다')
    expect(html).toContain('custom backend note')
    expect(html).toContain(
      '헤더와 URL은 마스킹되고 이미지 데이터는 생략되며 네트워크 요청을 보내지 않습니다.',
    )
    expect(html).toContain('<h3')
    expect(html).not.toContain('<h4')
  })
})

const protocolProps = {
  protocolOverride: 'auto' as const,
  fallbackProtocolOverride: 'auto' as const,
  primaryCustom: false,
  fallbackCustom: false,
  onProtocolChange: vi.fn(),
  onFallbackProtocolChange: vi.fn(),
}

describe('PromptProtocolSection', () => {
  it('shows a run-in-the-Cue-app message outside Tauri', () => {
    const html = renderToStaticMarkup(<PromptProtocolSection />)
    expect(html).toContain('Cue 앱에서 실행하면 프롬프트와 프로토콜을 편집할 수 있습니다.')
  })

  it('renders disabled protocol selectors for built-in profiles with hints and no code editor', () => {
    const html = renderToStaticMarkup(<PromptProtocolView {...protocolProps} />)
    const selects = html.match(/<select[^>]*>/g) ?? []
    expect(selects).toHaveLength(2)
    for (const select of selects) expect(select).toMatch(/\sdisabled(?:=""|\s|>)/)
    expect(html).toContain('기본 프로토콜 재정의')
    expect(html).toContain('대체 프로토콜 재정의')
    expect(html).toContain('기본 제공 프리셋은 항상 자동 프로토콜을 사용합니다.')
    expect(html).toContain('모델 목록 요청은 프로토콜 재정의의 영향을 받지 않습니다.')
    expect(html).toContain('기본 제공 프리셋은 항상 자동을 사용합니다.')
    expect(html).toContain('프롬프트와 프로토콜')
    expect(html).not.toContain('<textarea')
  })

  it('enables protocol selectors only for custom profiles', () => {
    const bothCustom = renderToStaticMarkup(
      <PromptProtocolView {...protocolProps} primaryCustom fallbackCustom />,
    )
    for (const select of bothCustom.match(/<select[^>]*>/g) ?? []) {
      expect(select).not.toMatch(/\sdisabled(?:=""|\s|>)/)
    }
    const onlyFallback = renderToStaticMarkup(
      <PromptProtocolView {...protocolProps} fallbackCustom />,
    )
    const selects = onlyFallback.match(/<select[^>]*>/g) ?? []
    expect(selects[0]).toMatch(/\sdisabled(?:=""|\s|>)/)
    expect(selects[1]).not.toMatch(/\sdisabled(?:=""|\s|>)/)
  })

  it('shows auto for disabled protocol selectors without changing stored values', () => {
    expect(effectiveProtocolOverride(false, 'responses')).toBe('auto')
    expect(effectiveProtocolOverride(true, 'responses')).toBe('responses')
    const html = renderToStaticMarkup(
      <PromptProtocolView
        {...protocolProps}
        protocolOverride="responses"
        fallbackProtocolOverride="anthropic"
      />,
    )
    const selects = html.match(/<select[\s\S]*?<\/select>/g) ?? []
    expect(selects).toHaveLength(2)
    for (const select of selects) {
      expect(select).toMatch(/<option value="auto" selected="">/)
      expect(select).not.toMatch(/<option value="responses" selected="">/)
    }
    const customHtml = renderToStaticMarkup(
      <PromptProtocolView
        {...protocolProps}
        protocolOverride="responses"
        primaryCustom
      />,
    )
    const customSelects = customHtml.match(/<select[\s\S]*?<\/select>/g) ?? []
    expect(customSelects[0]).toMatch(/<option value="responses" selected="">/)
  })

  it('validates prompt documents with localized errors', () => {
    const translate = (_en: string, ko: string) => ko
    const current = mergeSettings({ ...defaults })
    expect(validatePromptsJson(null, current, translate)).toEqual({
      ok: false,
      error: '프롬프트 설정은 객체여야 합니다',
    })
    expect(validatePromptsJson({ other: 'x' }, current, translate)).toEqual({
      ok: false,
      error: '프롬프트 설정에서는 프롬프트 템플릿과 extraInstruction만 변경할 수 있습니다',
    })
    expect(validatePromptsJson({ choice: 1 }, current, translate)).toEqual({
      ok: false,
      error: '프롬프트 템플릿은 문자열이어야 합니다',
    })
    expect(validatePromptsJson({ choice: 'x'.repeat(32001) }, current, translate)).toEqual({
      ok: false,
      error: '프롬프트 템플릿은 32,000자, extraInstruction은 4,000자로 제한됩니다.',
    })
    const applied = validatePromptsJson({ choice: 'custom' }, current, translate)
    expect(applied.ok).toBe(true)
    if (applied.ok) expect(applied.next.developer.promptOverrides.choice).toBe('custom')
  })
})

describe('ExternalEditorView', () => {
  const base = {
    title: '설정 JSON',
    description: '설명',
    hint: '힌트',
    opened: false,
    busy: false,
    status: '',
    error: null,
    canUndo: false,
    canReset: false,
    onOpen: vi.fn(),
    onOpenWith: vi.fn(),
    onUndo: vi.fn(),
    onReset: vi.fn(),
  }

  it('renders compact buttons without code areas and disables unavailable actions', () => {
    const html = renderToStaticMarkup(<ExternalEditorView {...base} />)
    expect(html).not.toContain('<textarea')
    expect(html).not.toContain('<pre')
    for (const label of ['편집하기', '다른 앱으로 열기', '이전으로 되돌리기', '원래대로 되돌리기']) {
      expect(html).toContain(label)
    }
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>이전으로 되돌리기<\/button>/)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>원래대로 되돌리기<\/button>/)
    expect(html).toContain('편집하기는 기본 연결 앱으로 JSON 파일을 열고')
  })

  it('shows external save hint, status, error, and enabled actions', () => {
    const html = renderToStaticMarkup(
      <ExternalEditorView
        {...base}
        opened
        status="적용됨"
        error="오류"
        canUndo
        canReset
      />,
    )
    expect(html).toContain('외부 편집기에서 파일을 저장하면 자동으로 적용됩니다.')
    expect(html).toContain('적용됨')
    expect(html).toContain('오류')
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>이전으로 되돌리기<\/button>/)
  })
})

const diagnosticsInput = (): DiagnosticsInput => ({
  app: {
    version: '1.2.3',
    uiLanguage: 'ko',
    theme: 'dark',
    accent: 'blue',
    tauri: true,
    userAgent: 'CueAgent/1.0',
  },
  runtime: {
    status: { keyboardHook: true, mouseHook: false, trayVisible: true },
    shortcutInstalled: true,
    captureProtection: { main: 17, overlay: null },
    guardEnabled: false,
    protection: {
      elevated: false,
      adminPath: true,
      adminCopy: false,
      programDirLocked: null,
      guardRunning: false,
      adminTasks: true,
      guardTasks: false,
      programMarker: false,
      adminPrepareFailed: false,
      serviceInstalled: true,
      serviceRunning: false,
    },
    defender: {
      available: true,
      complete: false,
      pathsPresent: 1,
      pathsTotal: 2,
      processesPresent: 0,
      processesTotal: 2,
    },
    meeting: { process: false, share: true, window: false },
    autostart: true,
    diagnostics: {
      overlayCreated: false,
      overlayReady: false,
      captureInFlight: true,
      preCaptureCached: false,
      contentProtection: true,
      cueAirEnabled: false,
    },
  },
  provider: {
    preset: 'custom',
    baseUrl: 'https://api.example.com/v1?key=secret',
    model: 'vision-model',
    answerType: 'text',
    streaming: true,
    paraphrase: false,
    consensus: false,
    verifyModel: '',
    fallbackModel: '',
    fallbackProfile: { preset: '', baseUrl: '', model: '' },
    localOnly: false,
    keySaved: true,
  },
  cueAir: { enabled: true, lan: true, port: '8123' },
  lastRequest: {
    at: 1000,
    ms: 50,
    kind: 'text',
    provider: 'custom',
    model: 'vision-model',
    fallback: false,
    timings: { captureMs: 5, requestMs: 40, totalMs: 45 },
    usage: { input: 2, output: 3, total: 5 },
  },
  storage: {
    history: { count: 2, bytes: 2048 },
    errors: { count: 1, bytes: 512 },
    capabilities: { count: 3, latestCheckedAt: 500 },
  },
  updates: { autoCheck: true },
})

describe('DiagnosticsSection', () => {
  it('shows a run-in-the-Cue-app message outside Tauri without invoking IPC', () => {
    const html = renderToStaticMarkup(<DiagnosticsSection />)
    expect(html).toContain('Cue 앱에서 실행하면 런타임 진단을 볼 수 있습니다.')
    expect(mocks.runtimeStatus).not.toHaveBeenCalled()
    expect(mocks.runtimeDiagnostics).not.toHaveBeenCalled()
  })

  it('renders allowlisted diagnostics rows and action states', () => {
    const snapshot = buildDeveloperDiagnostics(diagnosticsInput(), Date.UTC(2027, 0, 1))
    const html = renderToStaticMarkup(
      <DiagnosticsView
        snapshot={snapshot}
        loading={false}
        error={null}
        notice="진단 정보를 복사했습니다."
        onRefresh={vi.fn()}
        onCopy={vi.fn()}
      />,
    )
    expect(html).toContain('런타임 진단')
    expect(html).toContain('진단 복사')
    expect(html).toContain('새로고침')
    expect(html).toContain('앱 버전')
    expect(html).toContain('1.2.3')
    expect(html).toContain('https://api.example.com/v1')
    expect(html).not.toContain('secret')
    expect(html).toContain('8123')
    expect(html).toContain('Cue Air')
    expect(html).toContain('기록 개수')
    expect(html).toContain('2 KB')
    expect(html).toContain('마지막 요청')
    expect(html).toContain('진단 정보를 복사했습니다.')
    expect(html).toContain('API 키와 추가 JSON, 답변, 토큰, Cue Air URL은 포함되지 않습니다.')

    const loading = renderToStaticMarkup(
      <DiagnosticsView
        snapshot={null}
        loading
        error="clipboard"
        notice=""
        onRefresh={vi.fn()}
        onCopy={vi.fn()}
      />,
    )
    expect(loading).toContain('진단 정보를 불러오는 중…')
    expect(loading).toContain('클립보드에 복사할 수 없습니다')
  })
})

function maintenanceProps(patch: Partial<MaintenanceViewProps> = {}): MaintenanceViewProps {
  return {
    busy: null,
    confirm: null,
    status: '',
    error: null,
    onApplyRuntime: vi.fn(),
    onRefreshInput: vi.fn(),
    onCleanupUpdates: vi.fn(),
    onClearCapabilities: vi.fn(),
    onClearHistoryRequest: vi.fn(),
    onClearErrorsRequest: vi.fn(),
    onClearProfilesRequest: vi.fn(),
    onResetDeveloperRequest: vi.fn(),
    onResetAllRequest: vi.fn(),
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
    ...patch,
  }
}

describe('MaintenanceSection', () => {
  it('shows a run-in-the-Cue-app message outside Tauri without invoking IPC', () => {
    const html = renderToStaticMarkup(<MaintenanceSection />)
    expect(html).toContain('Cue 앱에서 실행하면 유지보수 도구를 사용할 수 있습니다.')
    expect(mocks.applySettingsPatch).not.toHaveBeenCalled()
    expect(mocks.refreshInput).not.toHaveBeenCalled()
    expect(mocks.cleanupUpdateFiles).not.toHaveBeenCalled()
  })

  it('renders all actions with status and disables buttons while busy', () => {
    const html = renderToStaticMarkup(
      <MaintenanceView {...maintenanceProps({ status: '완료', error: 'clipboard' })} />,
    )
    for (const label of [
      '런타임 설정 다시 적용',
      '입력 훅 재연결',
      '업데이트 임시 파일 정리',
      '모델 capability 캐시 비우기',
      '답변 기록 비우기',
      '오류 로그 비우기',
      '저장 프로필 모두 삭제',
      '개발자 설정 초기화',
      '모든 설정 초기화',
    ]) {
      expect(html).toContain(label)
    }
    expect(html).not.toContain('role="dialog"')
    expect(html).toContain('완료')
    expect(html).toContain('클립보드에 복사할 수 없습니다')

    const busy = renderToStaticMarkup(<MaintenanceView {...maintenanceProps({ busy: 'apply' })} />)
    expect((busy.match(/<button[^>]*disabled/g) ?? []).length).toBeGreaterThanOrEqual(9)
  })

  it('shows a single reset-all confirmation describing protection resets', () => {
    const html = renderToStaticMarkup(
      <MaintenanceView {...maintenanceProps({ confirm: 'all' })} />,
    )
    expect((html.match(/role="dialog"/g) ?? []).length).toBe(1)
    expect(html).toContain('모든 설정을 초기화할까요?')
    expect(html).toContain('생존 보호')
    expect(html).toContain('화면 캡처 보호')
    expect(html).toContain('Cue Air')
    expect(html).toContain('관리자 모드와 온보딩은 유지됩니다.')
  })

  it('shows developer reset confirmation and individual confirmations', () => {
    const developer = renderToStaticMarkup(
      <MaintenanceView {...maintenanceProps({ confirm: 'developer' })} />,
    )
    expect((developer.match(/role="dialog"/g) ?? []).length).toBe(1)
    expect(developer).toContain('개발자 설정을 초기화할까요?')
    expect(developer).toContain('원시 트레이스')

    for (const confirm of ['history', 'errors', 'profiles'] as const) {
      const html = renderToStaticMarkup(<MaintenanceView {...maintenanceProps({ confirm })} />)
      expect((html.match(/role="dialog"/g) ?? []).length).toBe(1)
    }
  })
})
