import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults, useSettings } from '../../../stores/settings'
import type { DevTraceSnapshot } from '../../../lib/tauri'
import type { TraceEntry } from '../../../lib/developerTrace'

const mocks = vi.hoisted(() => ({
  isTauri: vi.fn(() => false),
  devTraceList: vi.fn(),
  devTraceClear: vi.fn(),
  copyText: vi.fn(),
}))

vi.mock('../../../lib/tauri', () => ({
  isTauri: mocks.isTauri,
  devTraceList: mocks.devTraceList,
  devTraceClear: mocks.devTraceClear,
  devTraceSetOptions: vi.fn(),
  copyText: mocks.copyText,
  blinkAnswer: vi.fn(),
  blinkBrightness: vi.fn(),
  cancelAnswer: vi.fn(),
  captureAndAnswer: vi.fn(),
  clearClipboard: vi.fn(),
  hideOverlay: vi.fn(),
  meetingActive: vi.fn(),
  publishCueAir: vi.fn(),
  showOverlay: vi.fn(),
}))

vi.mock('../../../lib/settingsApply', () => ({
  applySettingsPatch: vi.fn(),
  needsApplyConfirm: vi.fn(),
  validateAdminUnchanged: vi.fn(),
}))

vi.mock('../../../lib/trayDisplay', () => ({
  setTrayAnswer: vi.fn(),
  setTrayError: vi.fn(),
  setTrayIdle: vi.fn(),
  setTrayLoading: vi.fn(),
  setTrayVisible: vi.fn(),
  setTrayForMode: vi.fn(),
}))

import TraceViewer, {
  screenshotTransition,
  shouldRefreshAfterTraceInvalidation,
  TraceViewerView,
  type TraceViewerViewProps,
} from './TraceViewer'

const entry = (patch: Partial<TraceEntry> = {}): TraceEntry => ({
  seq: 1,
  timestampMs: 1_700_000_000_000,
  kind: 'generate',
  preset: 'custom',
  model: 'vision-model',
  api: 'chat',
  method: 'POST',
  url: 'https://api.example.com/v1/chat/completions',
  requestHeaders: [{ name: 'content-type', value: 'application/json' }],
  requestBody: '{"model":"vision-model"}',
  requestTruncated: false,
  status: 200,
  responseBody: '{"ok":true}',
  responseTruncated: false,
  error: null,
  durationMs: 1234,
  imageIncluded: false,
  ...patch,
})

const snapshot = (entries: TraceEntry[], patch: Partial<DevTraceSnapshot> = {}): DevTraceSnapshot => ({
  enabled: true,
  includeScreenshots: false,
  maxEntries: 30,
  totalBytes: 4096,
  entries,
  ...patch,
})

function props(patch: Partial<TraceViewerViewProps> = {}): TraceViewerViewProps {
  return {
    rawLog: { enabled: true, includeScreenshots: false, maxEntries: 30 },
    snapshot: snapshot([entry()]),
    loading: false,
    error: null,
    notice: '',
    search: '',
    statusFilter: 'all',
    selectedSeq: null,
    paused: false,
    confirmingClear: false,
    clearBusy: false,
    onCaptureChange: vi.fn(),
    onScreenshotsChange: vi.fn(),
    onPausedChange: vi.fn(),
    onSearchChange: vi.fn(),
    onStatusFilterChange: vi.fn(),
    onSelect: vi.fn(),
    onRefresh: vi.fn(),
    onCopy: vi.fn(),
    onExport: vi.fn(),
    onClearRequest: vi.fn(),
    onClearCancel: vi.fn(),
    onClearConfirm: vi.fn(),
    ...patch,
  }
}

beforeEach(() => {
  useSettings.setState({ ...defaults, language: 'ko' })
  mocks.isTauri.mockReturnValue(false)
  mocks.devTraceList.mockReset()
  mocks.devTraceClear.mockReset()
  mocks.copyText.mockReset()
})

describe('trace invalidation helpers', () => {
  it('strips immediately when screenshots turn off regardless of pause or Tauri', () => {
    expect(screenshotTransition(true, false, true, true, false)).toBe('strip')
    expect(screenshotTransition(true, false, true, false, true)).toBe('strip')
    expect(screenshotTransition(false, false, true, true, true)).toBe('none')
  })

  it('refreshes when screenshots turn on only while enabled, unpaused, and in Tauri', () => {
    expect(screenshotTransition(false, true, true, false, true)).toBe('refresh')
    expect(screenshotTransition(false, true, true, true, true)).toBe('none')
    expect(screenshotTransition(false, true, false, false, true)).toBe('none')
    expect(screenshotTransition(false, true, true, false, false)).toBe('none')
    expect(screenshotTransition(true, true, true, false, true)).toBe('none')
  })

  it('refetches after trace invalidation only when enabled in Tauri', () => {
    expect(shouldRefreshAfterTraceInvalidation(true, true)).toBe(true)
    expect(shouldRefreshAfterTraceInvalidation(false, true)).toBe(false)
    expect(shouldRefreshAfterTraceInvalidation(true, false)).toBe(false)
  })
})

describe('TraceViewer', () => {
  it('shows a run-in-the-Cue-app message outside Tauri without invoking IPC', () => {
    const html = renderToStaticMarkup(<TraceViewer />)
    expect(html).toContain('Cue 앱에서 실행하면 AI 원시 트레이스를 볼 수 있습니다.')
    expect(mocks.devTraceList).not.toHaveBeenCalled()
  })

  it('shows the disabled state when raw capture is off', () => {
    const html = renderToStaticMarkup(
      <TraceViewerView {...props({ rawLog: { enabled: false, includeScreenshots: false, maxEntries: 30 } })} />,
    )
    expect(html).toContain('원시 트레이스 캡처가 꺼져 있습니다')
    expect(html).toContain('원시 트레이스 캡처')
    expect(html).toContain('트레이스에 스크린샷 포함')
    expect(html).toContain('스크린샷은 민감한 정보입니다')
    expect(html).toContain('새로고침 일시 중지')
    expect(html).not.toContain('표시 항목 내보내기')
    expect(html).not.toContain('트레이스 항목 #1')

    const initial = renderToStaticMarkup(
      <TraceViewerView
        {...props({
          rawLog: { enabled: false, includeScreenshots: false, maxEntries: 30 },
          snapshot: null,
          loading: true,
        })}
      />,
    )
    expect(initial).toContain('원시 트레이스 캡처가 꺼져 있습니다')
    expect(initial).not.toContain('트레이스를 불러오는 중')
  })

  it('shows the controls, entry list, selected detail, and image badge', () => {
    const html = renderToStaticMarkup(
      <TraceViewerView
        {...props({
          snapshot: snapshot([
            entry({
              seq: 2,
              imageIncluded: true,
              requestBody: '{"image":"data:image/jpeg;base64,AAAA"}',
              responseBody: '{"second":true}',
            }),
            entry({ seq: 1, model: 'second-model', error: 'http_500', status: 500 }),
          ]),
          notice: 'copied',
        })}
      />,
    )
    expect(html).toContain('원시 트레이스 캡처')
    expect(html).toContain('트레이스에 스크린샷 포함')
    expect(html).toContain('새로고침 일시 중지')
    expect(html).toContain('새로고침')
    expect(html).toContain('검색')
    expect(html).toContain('상태 필터')
    expect(html).toContain('전체')
    expect(html).toContain('정상')
    expect(html).toContain('오류')
    expect(html).toContain('선택 항목 복사')
    expect(html).toContain('표시 항목 내보내기')
    expect(html).toContain('전체 내보내기')
    expect(html).toContain('트레이스 비우기')
    expect(html).toContain('이미지')
    expect(html).toContain('트레이스 항목 #2')
    expect(html).toContain('1.23 s')
    expect(html).toContain('트레이스 항목을 복사했습니다. 이미지는 제거되었습니다.')
    expect(html).toContain('<img')
  })

  it('shows selected entry details and the first matching entry by default', () => {
    const html = renderToStaticMarkup(
      <TraceViewerView
        {...props({
          snapshot: snapshot([
            entry({ seq: 2, model: 'first-model' }),
            entry({ seq: 1, model: 'second-model' }),
          ]),
          selectedSeq: 1,
        })}
      />,
    )
    expect(html).toContain('트레이스 항목 #1')
    expect(html).toContain('second-model')
    expect(html).toContain('aria-pressed="true"')
  })

  it('shows empty and no-match states', () => {
    const empty = renderToStaticMarkup(
      <TraceViewerView {...props({ snapshot: snapshot([]), loading: false })} />,
    )
    expect(empty).toContain('아직 트레이스 항목이 없습니다.')

    const noMatch = renderToStaticMarkup(
      <TraceViewerView {...props({ search: 'does-not-exist' })} />,
    )
    expect(noMatch).toContain('현재 필터와 일치하는 항목이 없습니다.')
    expect(noMatch).not.toContain('트레이스 항목 #1')

    const loading = renderToStaticMarkup(
      <TraceViewerView {...props({ snapshot: null, loading: true })} />,
    )
    expect(loading).toContain('트레이스를 불러오는 중')
  })

  it('maps errors, shows notices, and renders the clear confirmation dialog', () => {
    const html = renderToStaticMarkup(
      <TraceViewerView
        {...props({ error: 'http_401', confirmingClear: true, clearBusy: true })}
      />,
    )
    expect(html).toContain('트레이스 오류')
    expect(html).toContain('API 키가 유효하지 않습니다')
    expect(html).toContain('트레이스를 비울까요?')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('메모리에 있는 모든 AI 트레이스 항목이 제거됩니다.')
    expect(html).toContain('취소')
    expect(html).toContain('비우기')
  })
})
