import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/tauri', () => ({
  captureAndAnswer: vi.fn(),
  showOverlay: vi.fn().mockResolvedValue(undefined),
  hideOverlay: vi.fn().mockResolvedValue(undefined),
  blinkAnswer: vi.fn().mockResolvedValue(undefined),
  blinkBrightness: vi.fn().mockResolvedValue(undefined),
  copyText: vi.fn().mockResolvedValue(undefined),
  meetingActive: vi.fn().mockResolvedValue(false),
  cancelAnswer: vi.fn().mockResolvedValue(undefined),
  clearClipboard: vi.fn().mockResolvedValue(undefined),
  publishCueAir: vi.fn().mockResolvedValue(undefined),
  devEditorRemove: vi.fn().mockResolvedValue(undefined),
  devTraceClear: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../lib/trayDisplay', () => ({
  setTrayIdle: vi.fn().mockResolvedValue(undefined),
  setTrayLoading: vi.fn().mockResolvedValue(undefined),
  setTrayAnswer: vi.fn().mockResolvedValue(undefined),
  setTrayError: vi.fn().mockResolvedValue(undefined),
  setTrayVisible: vi.fn().mockResolvedValue(undefined),
}))

import {
  blinkAnswer,
  blinkBrightness,
  cancelAnswer,
  captureAndAnswer,
  clearClipboard,
  copyText,
  devEditorRemove,
  devTraceClear,
  hideOverlay,
  meetingActive,
  publishCueAir,
  showOverlay,
} from '../lib/tauri'
import { setTrayAnswer, setTrayError, setTrayIdle, setTrayLoading, setTrayVisible } from '../lib/trayDisplay'
import { historyAfterAdd, startMeetingWatch, useAnswer } from './answer'
import { getCapability } from '../lib/modelCapabilities'
import { defaults, useSettings } from './settings'

let stopMeeting: (() => void) | undefined

beforeEach(() => {
  stopMeeting?.()
  stopMeeting = undefined
  vi.useFakeTimers()
  vi.clearAllTimers()
  vi.clearAllMocks()
  vi.mocked(meetingActive).mockResolvedValue(false)
  localStorage.clear()
  useSettings.setState({
    display: { tray: true, overlay: false, flash: false, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' },
    provider: structuredClone(defaults.provider),
    answer: structuredClone(defaults.answer),
    privacy: structuredClone(defaults.privacy),
    storage: structuredClone(defaults.storage),
    stealth: structuredClone(defaults.stealth),
    experimental: structuredClone(defaults.experimental),
    developer: structuredClone(defaults.developer),
  })
  useAnswer.setState({
    mode: { kind: 'idle' },
    running: false,
    log: [],
    history: [],
    lastRequest: null,
    meetingHidden: false,
    panicHidden: false,
    traceRevision: 0,
  })
})

describe('answer store', () => {
  it('sample flow: loading -> answer B -> idle after 8s', async () => {
    const p = useAnswer.getState().run(true)
    expect(useAnswer.getState().mode.kind).toBe('loading')
    await vi.advanceTimersByTimeAsync(4000)
    await p
    expect(useAnswer.getState().mode).toEqual({ kind: 'answer', answers: ['B'] })
    expect(useAnswer.getState().history).toEqual([])
    expect(setTrayAnswer).toHaveBeenCalledWith('B')
    await vi.advanceTimersByTimeAsync(8000)
    expect(useAnswer.getState().mode.kind).toBe('idle')
  })

  it('sends provider settings on a real run', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['C'] })
    useSettings.setState({
      provider: {
        preset: 'custom',
        baseUrl: 'https://x/v1',
        model: 'm',
        extraJson: '',
        answerType: 'choice',
        paraphrase: false,
        consensus: false,
        verifyModel: '',
        fallbackModel: '',
        fallbackProfile: { preset: '', baseUrl: '', model: '' },
        streaming: false,
      },
    })
    await useAnswer.getState().run(false)
    expect(captureAndAnswer).toHaveBeenCalledWith(
      'custom',
      'https://x/v1',
      'm',
      '',
      'choice',
      false,
      false,
      'auto',
      'normal',
      'exam',
      '',
      false,
      '',
      '',
      '',
      '',
      '',
      false,
      false,
      false,
      'bottom-right',
      false,
      false,
      'both',
      null,
    )
    expect(useAnswer.getState().mode).toEqual({ kind: 'answer', answers: ['C'] })
  })

  it('sends cursor crop and answer language/level settings', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'text', text: 'Answer' })
    useSettings.setState({
      provider: { ...defaults.provider, answerType: 'text' },
      privacy: { ...defaults.privacy, crop: true },
      answer: { language: 'en', level: 'detailed', showUsage: true },
    })
    await useAnswer.getState().run(false)
    expect(captureAndAnswer).toHaveBeenCalledWith(
      defaults.provider.preset,
      defaults.provider.baseUrl,
      defaults.provider.model,
      '',
      'text',
      false,
      true,
      'en',
      'detailed',
      'exam',
      '',
      false,
      '',
      '',
      '',
      '',
      '',
      false,
      true,
      true,
      'bottom-right',
      false,
      false,
      'both',
      null,
    )
  })

  it('passes developer overrides to capture when developer mode is enabled', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['C'] })
    useSettings.setState({
      provider: {
        ...defaults.provider,
        preset: 'custom',
        baseUrl: 'https://x/v1',
        model: 'm',
      },
      developer: {
        ...defaults.developer,
        enabled: true,
        protocolOverride: 'google',
        fallbackProtocolOverride: 'anthropic',
        promptOverrides: {
          ...defaults.developer.promptOverrides,
          choice: 'Custom {cx}',
        },
        extraInstruction: 'Be brief',
      },
    })
    await useAnswer.getState().run(false)
    expect(captureAndAnswer).toHaveBeenCalledWith(
      'custom',
      'https://x/v1',
      'm',
      '',
      'choice',
      false,
      false,
      'auto',
      'normal',
      'exam',
      '',
      false,
      '',
      '',
      '',
      '',
      '',
      false,
      false,
      false,
      'bottom-right',
      false,
      false,
      'both',
      {
        protocolOverride: 'google',
        fallbackProfileProtocol: 'auto',
        promptOverrides: { choice: 'Custom {cx}', extraInstruction: 'Be brief' },
      },
    )
  })

  it('passes the fallback profile and local-only flag to capture', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({
      provider: {
        ...defaults.provider,
        fallbackProfile: { preset: 'custom', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llava' },
      },
      privacy: { ...defaults.privacy, localOnly: true },
    })
    await useAnswer.getState().run(false)
    const args = vi.mocked(captureAndAnswer).mock.calls.at(-1)
    expect(args?.slice(14, 18)).toEqual(['custom', 'http://127.0.0.1:11434/v1', 'llava', true])
  })

  it('ignores a second trigger while running', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['C'] })
    const p1 = useAnswer.getState().run(false)
    await useAnswer.getState().run(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(captureAndAnswer).toHaveBeenCalledTimes(1)
    await p1
  })

  it('error path logs and auto-clears after 3s', async () => {
    vi.mocked(captureAndAnswer).mockRejectedValueOnce('http_401')
    await useAnswer.getState().run(false)
    expect(useAnswer.getState().mode).toEqual({ kind: 'error', code: 'http_401' })
    expect(useAnswer.getState().log[0].code).toBe('http_401')
    await vi.advanceTimersByTimeAsync(3000)
    expect(useAnswer.getState().mode.kind).toBe('idle')
  })

  it('a tray error timer does not cancel a newer answer request', async () => {
    await useAnswer.getState().logError('parse')
    let resolveCapture: (value: { kind: 'choice'; answers: string[] }) => void = () => {}
    vi.mocked(captureAndAnswer).mockImplementationOnce(
      () => new Promise((resolve) => { resolveCapture = resolve }),
    )
    const pending = useAnswer.getState().run(false)
    await vi.advanceTimersByTimeAsync(3000)
    expect(useAnswer.getState().running).toBe(true)
    expect(useAnswer.getState().mode.kind).toBe('loading')
    resolveCapture({ kind: 'choice', answers: ['B'] })
    await pending
    expect(useAnswer.getState().mode).toEqual({ kind: 'answer', answers: ['B'] })
    expect(useAnswer.getState().history[0].answers).toEqual(['B'])
  })

  it('a new request hides the previous overlay immediately', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValueOnce({ kind: 'choice', answers: ['B'] })
    useSettings.setState({ display: { ...defaults.display, overlay: true } })
    await useAnswer.getState().run(false)
    vi.mocked(hideOverlay).mockClear()
    let resolveCapture: (value: { kind: 'choice'; answers: string[] }) => void = () => {}
    vi.mocked(captureAndAnswer).mockImplementationOnce(
      () => new Promise((resolve) => { resolveCapture = resolve }),
    )
    const pending = useAnswer.getState().run(false)
    expect(hideOverlay).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(0)
    resolveCapture({ kind: 'choice', answers: ['C'] })
    await pending
  })

  it('logs a tray loading failure and still answers', async () => {
    vi.mocked(setTrayLoading).mockRejectedValueOnce('tray')
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    await useAnswer.getState().run(false)
    expect(useAnswer.getState().running).toBe(false)
    expect(useAnswer.getState().mode).toEqual({ kind: 'answer', answers: ['B'] })
    expect(useAnswer.getState().log[0].code).toBe('tray')
  })

  it('both display modes: flash first, badge after flashMs', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({ display: { tray: true, overlay: true, flash: true, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    await useAnswer.getState().run(false)
    expect(showOverlay).toHaveBeenCalledTimes(1)
    expect(showOverlay).toHaveBeenNthCalledWith(1, 'B', 'flash', 800)
    await vi.advanceTimersByTimeAsync(799)
    expect(showOverlay).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(showOverlay).toHaveBeenNthCalledWith(2, 'B', 'badge', 8000)
  })

  it('tray display off: leaves the tray icon alone during the run', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({ display: { tray: false, overlay: true, flash: false, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    await useAnswer.getState().run(false)
    expect(setTrayLoading).not.toHaveBeenCalled()
    expect(setTrayAnswer).not.toHaveBeenCalled()
    expect(showOverlay).toHaveBeenCalledWith('B', 'badge', 8000)
  })

  it('overlay only: badge immediately', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({ display: { tray: true, overlay: true, flash: false, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    await useAnswer.getState().run(false)
    expect(showOverlay).toHaveBeenCalledTimes(1)
    expect(showOverlay).toHaveBeenCalledWith('B', 'badge', 8000)
  })

  it('uses the configured badge duration for the badge and tray reset', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true, badgeMs: 5000 },
    })
    await useAnswer.getState().run(false)
    expect(showOverlay).toHaveBeenCalledWith('B', 'badge', 5000)
    await vi.advanceTimersByTimeAsync(4999)
    expect(useAnswer.getState().mode.kind).toBe('answer')
    await vi.advanceTimersByTimeAsync(1)
    expect(useAnswer.getState().mode.kind).toBe('idle')
  })

  it('uses the configured text duration for descriptive answers', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'text', text: '설명' })
    useSettings.setState({
      display: { ...defaults.display, overlay: true, textMs: 20000, textPosition: 'bottom-right' },
      provider: { ...defaults.provider, answerType: 'text' },
    })
    await useAnswer.getState().run(false)
    expect(showOverlay).toHaveBeenCalledWith('설명', 'text', 20000, undefined, 'bottom-right')
    const hideCalls = vi.mocked(hideOverlay).mock.calls.length
    await vi.advanceTimersByTimeAsync(20000)
    expect(vi.mocked(hideOverlay).mock.calls.length).toBe(hideCalls)
    await vi.advanceTimersByTimeAsync(500)
    expect(vi.mocked(hideOverlay).mock.calls.length).toBeGreaterThan(hideCalls)
  })

  it('copyLast joins the newest answers with a comma', async () => {
    useAnswer.setState({
      history: [
        { ts: 2, answers: ['A', 'C'] },
        { ts: 1, answers: ['B'] },
      ],
    })
    await useAnswer.getState().copyLast()
    expect(copyText).toHaveBeenCalledWith('A, C')
  })

  it('copyLast copies descriptive text', async () => {
    useAnswer.setState({ history: [{ ts: 1, answers: [], text: '설명 답변' }] })
    await useAnswer.getState().copyLast()
    expect(copyText).toHaveBeenCalledWith('설명 답변')
  })

  it('copyLast does nothing without history', async () => {
    await useAnswer.getState().copyLast()
    expect(copyText).not.toHaveBeenCalled()
  })

  it('flash only: flash immediately', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({ display: { tray: true, overlay: false, flash: true, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    await useAnswer.getState().run(false)
    expect(showOverlay).toHaveBeenCalledTimes(1)
    expect(showOverlay).toHaveBeenCalledWith('B', 'flash', 800)
  })

  it('a new run cancels the pending badge', async () => {
    vi.mocked(captureAndAnswer)
      .mockResolvedValueOnce({ kind: 'choice', answers: ['B'] })
      .mockResolvedValueOnce({ kind: 'choice', answers: ['C'] })
    useSettings.setState({ display: { tray: true, overlay: true, flash: true, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    await useAnswer.getState().run(false)
    expect(showOverlay).toHaveBeenNthCalledWith(1, 'B', 'flash', 800)
    await useAnswer.getState().run(false)
    expect(showOverlay).toHaveBeenNthCalledWith(2, 'C', 'flash', 800)
    await vi.advanceTimersByTimeAsync(800)
    const badges = vi.mocked(showOverlay).mock.calls.filter((c) => c[1] === 'badge')
    expect(badges).toEqual([['C', 'badge', 8000]])
  })

  it('clearTray cancels the pending badge', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({ display: { tray: true, overlay: true, flash: true, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    await useAnswer.getState().run(false)
    useAnswer.getState().clearTray()
    await vi.advanceTimersByTimeAsync(800)
    expect(vi.mocked(showOverlay).mock.calls.filter((c) => c[1] === 'badge')).toEqual([])
  })

  it('blinks the keyboard LED when the LED mode is on', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['C'] })
    useSettings.setState({
      display: { tray: true, overlay: false, flash: false, led: true, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' },
      led: { key: 'caps' },
    })
    await useAnswer.getState().run(false)
    expect(blinkAnswer).toHaveBeenCalledWith('C', 'caps')
  })

  it('dims the screen when the brightness mode is on', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['D'] })
    useSettings.setState({
      display: { tray: true, overlay: false, flash: false, led: false, brightness: true, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' },
    })
    await useAnswer.getState().run(false)
    expect(blinkBrightness).toHaveBeenCalledWith('D')
  })

  it('shows every answer in the overlay and tooltip but the first on LED/brightness', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['A', 'C'] })
    useSettings.setState({
      display: { tray: true, overlay: true, flash: false, led: true, brightness: true, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' },
      led: { key: 'scroll' },
    })
    await useAnswer.getState().run(false)
    expect(showOverlay).toHaveBeenCalledWith('A, C', 'badge', 8000)
    expect(setTrayAnswer).toHaveBeenCalledWith('A')
    expect(blinkAnswer).toHaveBeenCalledWith('A', 'scroll')
    expect(blinkBrightness).toHaveBeenCalledWith('A')
  })

  it('descriptive run uses the text panel only and records text history', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'text', text: '광합성입니다.' })
    useSettings.setState({
      display: { tray: true, overlay: true, flash: true, led: true, brightness: true, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' },
      provider: {
        preset: 'custom',
        baseUrl: 'https://x/v1',
        model: 'm',
        extraJson: '',
        answerType: 'text',
        paraphrase: true,
        consensus: false,
        verifyModel: '',
        fallbackModel: '',
        fallbackProfile: { preset: '', baseUrl: '', model: '' },
        streaming: false,
      },
    })
    await useAnswer.getState().run(false)
    expect(captureAndAnswer).toHaveBeenCalledWith(
      'custom',
      'https://x/v1',
      'm',
      '',
      'text',
      true,
      false,
      'auto',
      'normal',
      'exam',
      '',
      false,
      '',
      '',
      '',
      '',
      '',
      false,
      true,
      false,
      'bottom-right',
      false,
      false,
      'both',
      null,
    )
    expect(useAnswer.getState().mode).toEqual({ kind: 'text', text: '광합성입니다.' })
    expect(setTrayLoading).toHaveBeenCalled()
    expect(setTrayAnswer).not.toHaveBeenCalled()
    expect(blinkAnswer).not.toHaveBeenCalled()
    expect(blinkBrightness).not.toHaveBeenCalled()
    expect(showOverlay).toHaveBeenCalledWith('광합성입니다.', 'text', 12000, undefined, 'bottom-right')
    expect(useAnswer.getState().history[0]).toMatchObject({
      answers: [],
      text: '광합성입니다.',
    })
    await vi.advanceTimersByTimeAsync(30000)
    expect(useAnswer.getState().mode).toEqual({ kind: 'text', text: '광합성입니다.' })
    expect(hideOverlay).toHaveBeenCalled()
  })

  it('does not redisplay text that the overlay already streamed', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValueOnce({
      kind: 'text',
      text: '스트리밍 답변',
      streamed: true,
    })
    useSettings.setState({ provider: { ...defaults.provider, answerType: 'text' } })
    await useAnswer.getState().run(false)
    expect(showOverlay).not.toHaveBeenCalled()
    expect(publishCueAir).toHaveBeenCalledWith('스트리밍 답변')
    expect(useAnswer.getState().mode).toEqual({ kind: 'text', text: '스트리밍 답변' })
    expect(useAnswer.getState().history[0]).toMatchObject({
      answers: [],
      text: '스트리밍 답변',
    })
  })

  it('keeps token usage only while the usage toggle is on', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValueOnce({
      kind: 'choice',
      answers: ['B'],
      usage: { input: 10, output: 5, total: 15 },
    })
    await useAnswer.getState().run(false)
    expect(useAnswer.getState().lastRequest?.usage).toEqual({ input: 10, output: 5, total: 15 })
    expect(useAnswer.getState().history[0].usage).toEqual({ input: 10, output: 5, total: 15 })

    useSettings.setState({ answer: { ...defaults.answer, showUsage: false } })
    vi.mocked(captureAndAnswer).mockResolvedValueOnce({
      kind: 'text',
      text: '설명',
      usage: { input: 20, output: 6, total: 26 },
    })
    await useAnswer.getState().run(false)
    expect(useAnswer.getState().lastRequest?.usage).toBeUndefined()
    expect(useAnswer.getState().history[0].usage).toBeUndefined()
  })

  it('showLast redisplays a text history entry in the text panel', async () => {
    useAnswer.setState({ history: [{ ts: 1, answers: [], text: '저장된 설명' }] })
    await useAnswer.getState().showLast()
    expect(captureAndAnswer).not.toHaveBeenCalled()
    expect(useAnswer.getState().mode).toEqual({ kind: 'text', text: '저장된 설명' })
    expect(showOverlay).toHaveBeenCalledWith('저장된 설명', 'text', 12000, undefined, 'bottom-right')
    expect(setTrayAnswer).not.toHaveBeenCalled()
  })

  it('descriptive failure shows tray loading and error', async () => {
    vi.mocked(captureAndAnswer).mockRejectedValueOnce('http_401')
    useSettings.setState({
      display: { tray: true, overlay: true, flash: false, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' },
      provider: { ...defaults.provider, answerType: 'text' },
    })
    await useAnswer.getState().run(false)
    expect(setTrayLoading).toHaveBeenCalled()
    expect(setTrayError).toHaveBeenCalled()
    expect(useAnswer.getState().mode).toEqual({ kind: 'error', code: 'http_401' })
  })

  it('keeps the ten newest answers, newest first', async () => {
    for (let i = 0; i < 11; i++) {
      vi.mocked(captureAndAnswer).mockResolvedValueOnce({ kind: 'choice', answers: [String(i)] })
    }
    for (let i = 0; i < 11; i++) await useAnswer.getState().run(false)
    const history = useAnswer.getState().history
    expect(history.map((h) => h.answers)).toEqual(
      Array.from({ length: 10 }, (_, i) => [String(10 - i)]),
    )
    expect(history.every((h) => typeof h.ts === 'number')).toBe(true)
  })

  it('showLast redisplays the newest answer without capture or AI', async () => {
    useSettings.setState({
      display: { tray: true, overlay: true, flash: false, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' },
    })
    useAnswer.setState({ history: [{ ts: 1, answers: ['A', 'C'] }] })
    await useAnswer.getState().showLast()
    expect(captureAndAnswer).not.toHaveBeenCalled()
    expect(setTrayLoading).not.toHaveBeenCalled()
    expect(useAnswer.getState().mode).toEqual({ kind: 'answer', answers: ['A', 'C'] })
    expect(showOverlay).toHaveBeenCalledWith('A, C', 'badge', 8000)
    expect(setTrayAnswer).toHaveBeenCalledWith('A')
  })

  it('showLast does nothing without history', async () => {
    await useAnswer.getState().showLast()
    expect(useAnswer.getState().mode.kind).toBe('idle')
    expect(showOverlay).not.toHaveBeenCalled()
    expect(setTrayAnswer).not.toHaveBeenCalled()
  })

  it('meeting safe mode hides tray and overlay but keeps LED and brightness', async () => {
    vi.mocked(meetingActive).mockResolvedValue(true)
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['C'] })
    useSettings.setState({
      display: { tray: true, overlay: true, flash: true, led: true, brightness: true, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' },
      stealth: { ...defaults.stealth, meetingSafe: true },
    })
    await useAnswer.getState().run(false)
    expect(setTrayLoading).not.toHaveBeenCalled()
    expect(setTrayAnswer).not.toHaveBeenCalled()
    expect(showOverlay).not.toHaveBeenCalled()
    expect(blinkAnswer).toHaveBeenCalledWith('C', 'scroll')
    expect(blinkBrightness).toHaveBeenCalledWith('C')
    expect(useAnswer.getState().mode).toEqual({ kind: 'answer', answers: ['C'] })
    expect(useAnswer.getState().history[0].answers).toEqual(['C'])
  })

  it('meeting safe mode shows nothing when LED and brightness are off', async () => {
    vi.mocked(meetingActive).mockResolvedValue(true)
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({
      display: { tray: true, overlay: true, flash: true, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' },
      stealth: { ...defaults.stealth, meetingSafe: true },
    })
    await useAnswer.getState().run(false)
    expect(setTrayLoading).not.toHaveBeenCalled()
    expect(setTrayAnswer).not.toHaveBeenCalled()
    expect(showOverlay).not.toHaveBeenCalled()
    expect(blinkAnswer).not.toHaveBeenCalled()
    expect(blinkBrightness).not.toHaveBeenCalled()
    expect(useAnswer.getState().history[0].answers).toEqual(['B'])
  })

  it('meeting safe mode hides the descriptive overlay but records history', async () => {
    vi.mocked(meetingActive).mockResolvedValue(true)
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'text', text: '설명' })
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true },
      provider: { ...defaults.provider, answerType: 'text' },
      stealth: { ...defaults.stealth, meetingSafe: true },
    })
    await useAnswer.getState().run(false)
    expect(showOverlay).not.toHaveBeenCalled()
    expect(useAnswer.getState().mode).toEqual({ kind: 'text', text: '설명' })
    expect(useAnswer.getState().history[0]).toMatchObject({ answers: [], text: '설명' })
  })

  it('meeting safe mode off shows the normal tray and overlay answer', async () => {
    vi.mocked(meetingActive).mockResolvedValue(true)
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['D'] })
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true },
      stealth: { ...defaults.stealth, meetingSafe: false },
    })
    await useAnswer.getState().run(false)
    expect(setTrayLoading).toHaveBeenCalled()
    expect(setTrayAnswer).toHaveBeenCalledWith('D')
    expect(showOverlay).toHaveBeenCalledWith('D', 'badge', 8000)
  })

  it('shows the normal answer when no meeting is detected', async () => {
    vi.mocked(meetingActive).mockResolvedValue(false)
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['A'] })
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true },
      stealth: { ...defaults.stealth, meetingSafe: true },
    })
    await useAnswer.getState().run(false)
    expect(setTrayAnswer).toHaveBeenCalledWith('A')
    expect(showOverlay).toHaveBeenCalledWith('A', 'badge', 8000)
  })

  it('showLast follows meeting safe mode', async () => {
    vi.mocked(meetingActive).mockResolvedValue(true)
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true, led: true },
      stealth: { ...defaults.stealth, meetingSafe: true },
    })
    useAnswer.setState({ history: [{ ts: 1, answers: ['A', 'C'] }] })
    await useAnswer.getState().showLast()
    expect(setTrayAnswer).not.toHaveBeenCalled()
    expect(showOverlay).not.toHaveBeenCalled()
    expect(blinkAnswer).toHaveBeenCalledWith('A', 'scroll')
    expect(useAnswer.getState().mode).toEqual({ kind: 'answer', answers: ['A', 'C'] })
  })

  it('descriptive run clears a previous choice answer from the tray', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValueOnce({ kind: 'choice', answers: ['B'] })
    await useAnswer.getState().run(false)
    vi.mocked(setTrayIdle).mockClear()
    vi.mocked(setTrayAnswer).mockClear()
    vi.mocked(captureAndAnswer).mockResolvedValueOnce({ kind: 'text', text: '설명' })
    useSettings.setState({ provider: { ...defaults.provider, answerType: 'text' } })
    await useAnswer.getState().run(false)
    expect(setTrayIdle).toHaveBeenCalled()
    expect(setTrayAnswer).not.toHaveBeenCalled()
  })

  it('clears a previous choice answer when a descriptive request fails', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValueOnce({ kind: 'choice', answers: ['B'] })
    await useAnswer.getState().run(false)
    vi.mocked(setTrayIdle).mockClear()
    vi.mocked(setTrayAnswer).mockClear()
    vi.mocked(captureAndAnswer).mockRejectedValueOnce('http_401')
    useSettings.setState({ provider: { ...defaults.provider, answerType: 'text' } })
    await useAnswer.getState().run(false)
    expect(setTrayIdle).toHaveBeenCalled()
    expect(useAnswer.getState().mode).toEqual({ kind: 'error', code: 'http_401' })
  })

  it('hides a visible answer when a meeting starts later', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true, flash: true, flashMs: 3000, badgeMs: 8000 },
    })
    await useAnswer.getState().run(false)
    expect(showOverlay).toHaveBeenCalledTimes(1)

    vi.mocked(meetingActive).mockResolvedValue(true)
    stopMeeting = startMeetingWatch()
    await vi.advanceTimersByTimeAsync(1500)

    expect(useAnswer.getState().meetingHidden).toBe(true)
    expect(setTrayVisible).toHaveBeenCalledWith(false)
    expect(hideOverlay).toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(3000)
    expect(showOverlay).toHaveBeenCalledTimes(1)
  })

  it('keeps hiding the tray while a meeting is active', async () => {
    vi.mocked(meetingActive).mockResolvedValue(true)
    stopMeeting = startMeetingWatch()
    await vi.advanceTimersByTimeAsync(1500)

    await setTrayVisible(true)
    await vi.advanceTimersByTimeAsync(1500)

    expect(setTrayVisible).toHaveBeenLastCalledWith(false)
  })

  it('restores the tray when the meeting ends', async () => {
    vi.mocked(meetingActive).mockResolvedValueOnce(true).mockResolvedValue(false)
    stopMeeting = startMeetingWatch()
    await vi.advanceTimersByTimeAsync(1500)

    expect(useAnswer.getState().meetingHidden).toBe(true)
    expect(setTrayVisible).toHaveBeenCalledWith(false)

    await vi.advanceTimersByTimeAsync(1500)

    expect(useAnswer.getState().meetingHidden).toBe(false)
    expect(setTrayVisible).toHaveBeenLastCalledWith(true)
    expect(setTrayIdle).toHaveBeenCalled()
  })

  it('does not hide the tray when meeting safe mode is off', async () => {
    useSettings.setState({ stealth: { ...defaults.stealth, meetingSafe: false } })
    vi.mocked(meetingActive).mockResolvedValue(true)
    stopMeeting = startMeetingWatch()
    await vi.advanceTimersByTimeAsync(1500)

    expect(useAnswer.getState().meetingHidden).toBe(false)
    expect(setTrayVisible).not.toHaveBeenCalledWith(false)
  })

  it('restores the tray when meeting safe mode is turned off', async () => {
    useAnswer.setState({ meetingHidden: true })
    useSettings.setState({
      stealth: { ...useSettings.getState().stealth, meetingSafe: false },
    })
    await vi.advanceTimersByTimeAsync(0)

    expect(setTrayIdle).toHaveBeenCalled()
    expect(setTrayVisible).toHaveBeenCalledWith(true)
    expect(useAnswer.getState().meetingHidden).toBe(false)
  })

  it('panic during tray render does not show the stale overlay', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    let resolveTray: () => void = () => {}
    vi.mocked(setTrayAnswer).mockImplementationOnce(
      () => new Promise<void>((resolve) => { resolveTray = resolve }),
    )
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true },
    })
    const p = useAnswer.getState().run(false)
    await vi.advanceTimersByTimeAsync(0)
    useAnswer.getState().panicClear()
    resolveTray()
    await p
    expect(showOverlay).not.toHaveBeenCalled()
    expect(setTrayIdle).toHaveBeenCalled()
  })

  it('panic during showLast meeting check does not replay cleared history', async () => {
    let resolveMeeting: (value: boolean) => void = () => {}
    vi.mocked(meetingActive).mockImplementationOnce(
      () => new Promise<boolean>((resolve) => { resolveMeeting = resolve }),
    )
    useAnswer.setState({ history: [{ ts: 1, answers: ['A'] }] })
    const p = useAnswer.getState().showLast()
    useAnswer.getState().panicClear()
    resolveMeeting(true)
    await p
    expect(showOverlay).not.toHaveBeenCalled()
    expect(setTrayAnswer).not.toHaveBeenCalled()
  })

  it('a stale overlay continuation does not hide a newer answer', async () => {
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true, flash: false },
    })
    let resolveShow: () => void = () => {}
    vi.mocked(showOverlay).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveShow = resolve
        }),
    )
    vi.mocked(captureAndAnswer).mockResolvedValueOnce({ kind: 'choice', answers: ['B'] })
    const first = useAnswer.getState().run(false)
    await vi.advanceTimersByTimeAsync(0)

    useAnswer.getState().panicClear()
    vi.mocked(showOverlay).mockResolvedValue(undefined)
    vi.mocked(captureAndAnswer).mockResolvedValueOnce({ kind: 'choice', answers: ['C'] })
    const second = useAnswer.getState().run(false)
    await second

    vi.mocked(hideOverlay).mockClear()
    resolveShow()
    await first
    expect(hideOverlay).not.toHaveBeenCalled()
  })

  it('rechecks meeting safe mode after the AI request', async () => {
    vi.mocked(meetingActive).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['C'] })
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true },
      stealth: { ...defaults.stealth, meetingSafe: true },
    })
    await useAnswer.getState().run(false)
    expect(setTrayLoading).toHaveBeenCalled()
    expect(setTrayAnswer).not.toHaveBeenCalled()
    expect(showOverlay).not.toHaveBeenCalled()
    expect(setTrayVisible).toHaveBeenCalledWith(false)
    expect(useAnswer.getState().meetingHidden).toBe(true)
    expect(useAnswer.getState().history[0].answers).toEqual(['C'])
  })

  it('keeps the flash duration and the badge duration separate', async () => {
    vi.mocked(meetingActive).mockResolvedValue(false)
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({
      display: { ...defaults.display, tray: false, overlay: true, flash: true, flashMs: 3000, badgeMs: 1000 },
    })
    await useAnswer.getState().run(false)
    expect(showOverlay).toHaveBeenNthCalledWith(1, 'B', 'flash', 3000)
    await vi.advanceTimersByTimeAsync(2999)
    expect(showOverlay).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(showOverlay).toHaveBeenNthCalledWith(2, 'B', 'badge', 1000)
    await vi.advanceTimersByTimeAsync(999)
    expect(useAnswer.getState().mode.kind).toBe('answer')
    await vi.advanceTimersByTimeAsync(1)
    expect(useAnswer.getState().mode.kind).toBe('idle')
  })

  it('a superseded run does not clear the running flag of the new run', async () => {
    let resolveCapture: (value: { kind: 'choice'; answers: string[] }) => void = () => {}
    vi.mocked(captureAndAnswer).mockImplementationOnce(
      () => new Promise((resolve) => { resolveCapture = resolve }),
    )
    const first = useAnswer.getState().run(true)
    await vi.advanceTimersByTimeAsync(1000)
    useAnswer.getState().panicClear()
    const second = useAnswer.getState().run(false)
    await vi.advanceTimersByTimeAsync(3000)
    await first
    expect(useAnswer.getState().running).toBe(true)
    resolveCapture({ kind: 'choice', answers: ['D'] })
    await second
    expect(useAnswer.getState().running).toBe(false)
  })

  it('does not record or persist history while storage is off', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({ storage: { history: false, errors: false, clearOnQuit: { history: false, errors: false, clipboard: false } } })
    await useAnswer.getState().run(false)
    expect(useAnswer.getState().history).toEqual([])
    expect(localStorage.getItem('cue-history')).toBeNull()
  })

  it('logs a clipboard failure instead of rejecting', async () => {
    vi.mocked(copyText).mockRejectedValueOnce('clipboard')
    useAnswer.setState({ history: [{ ts: 1, answers: ['B'] }] })
    await expect(useAnswer.getState().copyLast()).resolves.toBeUndefined()
    expect(useAnswer.getState().log[0]?.code).toBe('clipboard')
  })

  it('panicClear clears answer, history, log, stored keys and hides overlay', () => {
    useAnswer.setState({
      mode: { kind: 'answer', answers: ['B'] },
      running: true,
      history: [{ ts: 1, answers: ['B'] }],
      log: [{ ts: 1, code: 'parse' }],
    })
    expect(localStorage.getItem('cue-history')).not.toBeNull()
    expect(localStorage.getItem('cue-errors')).not.toBeNull()
    useAnswer.getState().panicClear()
    expect(useAnswer.getState().mode).toEqual({ kind: 'idle' })
    expect(useAnswer.getState().running).toBe(false)
    expect(useAnswer.getState().history).toEqual([])
    expect(useAnswer.getState().log).toEqual([])
    expect(localStorage.getItem('cue-history')).toBeNull()
    expect(localStorage.getItem('cue-errors')).toBeNull()
      expect(setTrayIdle).toHaveBeenCalled()
      expect(hideOverlay).toHaveBeenCalled()
      expect(cancelAnswer).toHaveBeenCalled()
      expect(clearClipboard).toHaveBeenCalled()
      expect(publishCueAir).toHaveBeenCalledWith('')
      expect(devTraceClear).toHaveBeenCalled()
    expect(devEditorRemove).toHaveBeenCalled()
    })

    it('tray clear empties the phone answer', () => {
    useAnswer.setState({ mode: { kind: 'answer', answers: ['B'] } })
    vi.mocked(publishCueAir).mockClear()
    useAnswer.getState().clearAnswer()
    expect(publishCueAir).toHaveBeenCalledWith('')
    expect(useAnswer.getState().mode).toEqual({ kind: 'idle' })
  })

  it('automatic badge clear keeps the phone answer', () => {
    useAnswer.setState({ mode: { kind: 'answer', answers: ['B'] } })
    vi.mocked(publishCueAir).mockClear()
    useAnswer.getState().clearTray()
    expect(publishCueAir).not.toHaveBeenCalled()
  })

  it('panicClear increments traceRevision to invalidate cached trace views', () => {
    const before = useAnswer.getState().traceRevision
    expect(typeof before).toBe('number')
    useAnswer.getState().panicClear()
    expect(useAnswer.getState().traceRevision).toBe(before + 1)
    useAnswer.getState().panicClear()
    expect(useAnswer.getState().traceRevision).toBe(before + 2)
  })

  it('panicClear hides the tray icon', () => {
    useAnswer.setState({ mode: { kind: 'answer', answers: ['B'] } })
    useAnswer.getState().panicClear()
    expect(setTrayVisible).toHaveBeenCalledWith(false)
    expect(useAnswer.getState().panicHidden).toBe(true)
  })

  it('shows the tray again on the next run after panic', async () => {
    useAnswer.getState().panicClear()
    vi.mocked(setTrayVisible).mockClear()
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    await useAnswer.getState().run(false)
    expect(useAnswer.getState().panicHidden).toBe(false)
    expect(setTrayVisible).toHaveBeenCalledWith(true)
  })

  it('persists history and errors while storage is enabled', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    await useAnswer.getState().run(false)
    await useAnswer.getState().logError('parse')
    expect(JSON.parse(localStorage.getItem('cue-history') ?? '[]')).toEqual([
      expect.objectContaining({ answers: ['B'] }),
    ])
    expect(JSON.parse(localStorage.getItem('cue-errors') ?? '[]')).toEqual([
      expect.objectContaining({ code: 'parse' }),
    ])
  })

  it('does not replace an active answer with a transient error', async () => {
    useAnswer.setState({ mode: { kind: 'answer', answers: ['B'] }, running: false })
    await useAnswer.getState().logError('parse')
    expect(useAnswer.getState().mode).toEqual({ kind: 'answer', answers: ['B'] })
    expect(setTrayError).not.toHaveBeenCalled()
    expect(hideOverlay).not.toHaveBeenCalled()
    expect(useAnswer.getState().log[0]?.code).toBe('parse')
  })

  it('clears the stored key when storage is turned off', () => {
    useAnswer.setState({ history: [{ ts: 1, answers: ['B'] }], log: [{ ts: 1, code: 'parse' }] })
    expect(localStorage.getItem('cue-history')).not.toBeNull()
    useSettings.getState().setStorage({ history: false, errors: false, clearOnQuit: { history: false, errors: false, clipboard: false } })
    expect(localStorage.getItem('cue-history')).toBeNull()
    expect(localStorage.getItem('cue-errors')).toBeNull()
  })

  it('does not write while storage is off', async () => {
    useSettings.getState().setStorage({ history: false, errors: false, clearOnQuit: { history: false, errors: false, clipboard: false } })
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    await useAnswer.getState().run(false)
    await useAnswer.getState().logError('parse')
    expect(localStorage.getItem('cue-history')).toBeNull()
    expect(localStorage.getItem('cue-errors')).toBeNull()
  })

  it('clearHistory and clearErrors empty the arrays and stored keys', () => {
    useAnswer.setState({ history: [{ ts: 1, answers: ['B'] }], log: [{ ts: 1, code: 'parse' }] })
    useAnswer.getState().clearHistory()
    expect(useAnswer.getState().history).toEqual([])
    expect(localStorage.getItem('cue-history')).toBeNull()
    useAnswer.getState().clearErrors()
    expect(useAnswer.getState().log).toEqual([])
    expect(localStorage.getItem('cue-errors')).toBeNull()
  })

  it('keeps the twenty newest errors', async () => {
    for (let i = 0; i < 21; i++) await useAnswer.getState().logError(`e${i}`)
    const log = useAnswer.getState().log
    expect(log).toHaveLength(20)
    expect(log[0].code).toBe('e20')
    expect(log[19].code).toBe('e1')
  })

  it('free mode sends the free instruction and shows a text panel', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'text', text: 'Explanation' })
    useSettings.setState({
      display: { ...defaults.display, overlay: true },
      provider: { ...defaults.provider, consensus: true, verifyModel: 'verify' },
      free: { enabled: true, button: 'right', instruction: 'Explain this code' },
    })

    await useAnswer.getState().run(false, 'free')

    expect(setTrayLoading).toHaveBeenCalled()
    expect(captureAndAnswer).toHaveBeenCalledWith(
      defaults.provider.preset,
      defaults.provider.baseUrl,
      defaults.provider.model,
      '',
      'choice',
      false,
      false,
      'auto',
      'normal',
      'free',
      'Explain this code',
      true,
      'verify',
      '',
      '',
      '',
      '',
      false,
      true,
      true,
      'bottom-right',
      false,
      false,
      'both',
      null,
    )
    expect(showOverlay).toHaveBeenCalledWith('Explanation', 'text', 12000, undefined, 'bottom-right')
    expect(useAnswer.getState().history[0]).toMatchObject({ answers: [], text: 'Explanation' })
  })

  it('treats an empty answer as a neutral no-answer state', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'none', reason: 'empty' })

    await useAnswer.getState().run(false)

    expect(useAnswer.getState().mode).toEqual({ kind: 'none', reason: 'empty' })
    expect(setTrayError).not.toHaveBeenCalled()
    expect(publishCueAir).toHaveBeenCalledWith('')
    expect(useAnswer.getState().log).toEqual([])
    expect(useAnswer.getState().history).toEqual([])
  })

  it('shows and records a cross-check mismatch', async () => {
    const verification = { matched: false, candidatesMatched: false, secondary: ['C'] }
    vi.mocked(captureAndAnswer).mockResolvedValue({
      kind: 'choice',
      answers: ['B'],
      verification,
    })
    useSettings.setState({
      display: { ...defaults.display, overlay: true },
      provider: { ...defaults.provider, consensus: true, verifyModel: 'verify' },
    })

    await useAnswer.getState().run(false)

    expect(showOverlay).toHaveBeenCalledWith('B', 'badge', 8000, verification)
    expect(useAnswer.getState().history[0].verification).toEqual(verification)
  })

  it('passes the cursor position to the text overlay', async () => {
    useSettings.setState({
      display: { ...defaults.display, textPosition: 'cursor' },
      provider: { ...defaults.provider, answerType: 'text' },
    })
    vi.mocked(captureAndAnswer).mockResolvedValue({
      kind: 'text',
      text: '설명',
    })

    await useAnswer.getState().run(false)

    expect(showOverlay).toHaveBeenCalledWith('설명', 'text', 12000, undefined, 'cursor')
  })

  it('passes the highlight box to the choice overlay', async () => {
    const highlight = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }
    useSettings.setState({
      experimental: { ...defaults.experimental, enabled: true, highlight: true },
    })
    vi.mocked(captureAndAnswer).mockResolvedValue({
      kind: 'choice',
      answers: ['B'],
      highlight,
    })

    await useAnswer.getState().run(false)

    const args = vi.mocked(captureAndAnswer).mock.calls.at(-1)
    expect(args).toHaveLength(25)
    expect(args?.slice(-4, -1)).toEqual([true, false, 'both'])
    expect(showOverlay).toHaveBeenCalledWith(
      'B',
      'badge',
      8000,
      undefined,
      undefined,
      false,
      highlight,
    )
  })
})

describe('practical history tools', () => {
  it('keeps pinned entries when unpinned history rotates', () => {
    const pinned = { ts: 1, answers: ['A'], pinned: true }
    const many = Array.from({ length: 10 }, (_, i) => ({ ts: 10 + i, answers: [String(i)] }))
    const result = historyAfterAdd(many, pinned)
    expect(result).toHaveLength(10)
    expect(result).toContainEqual(pinned)
  })

  it('keeps the newest answer when all ten rows are pinned', () => {
    const pinned = Array.from({ length: 10 }, (_, i) => ({
      ts: 10 + i,
      answers: [String(i)],
      pinned: true,
    }))
    const fresh = { ts: 99, answers: ['new'] }
    const result = historyAfterAdd(pinned, fresh)
    expect(result).toHaveLength(10)
    expect(result[0]).toEqual(fresh)
    expect(result.filter((h) => h.pinned)).toHaveLength(9)
  })

  it('copies, removes, and toggles a history row', async () => {
    useAnswer.setState({
      history: [
        { ts: 2, answers: ['A', 'C'] },
        { ts: 1, answers: [], text: '설명' },
      ],
    })
    await useAnswer.getState().copyHistory(0)
    expect(copyText).toHaveBeenCalledWith('A, C')
    useAnswer.getState().toggleHistoryPin(1)
    expect(useAnswer.getState().history.find((h) => h.ts === 1)?.pinned).toBe(true)
    useAnswer.getState().removeHistory(0)
    expect(useAnswer.getState().history).toHaveLength(1)
    expect(useAnswer.getState().history[0].ts).toBe(1)
  })

  it('clears selected data for quit without changing settings', async () => {
    useAnswer.setState({ history: [{ ts: 1, answers: ['B'] }], log: [{ ts: 1, code: 'parse' }] })
    useSettings.setState({
      storage: {
        history: true,
        errors: true,
        clearOnQuit: { history: true, errors: true, clipboard: true },
      },
    })
    await useAnswer.getState().clearForQuit()
    expect(useAnswer.getState().history).toEqual([])
    expect(useAnswer.getState().log).toEqual([])
    expect(clearClipboard).toHaveBeenCalled()
    expect(useSettings.getState().storage.clearOnQuit.clipboard).toBe(true)
  })

  it('records last request metadata for a real answer', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    await useAnswer.getState().run(false)
    expect(useAnswer.getState().lastRequest).toMatchObject({
      kind: 'choice',
      provider: defaults.provider.preset,
      model: defaults.provider.model,
    })
    expect(useAnswer.getState().lastRequest?.ms).toBeGreaterThanOrEqual(0)
  })

  it('records request timings and fallback without marking the primary model as vision-capable', async () => {
    const timings = { captureMs: 12, requestMs: 345, firstTokenMs: 80, totalMs: 360 }
    vi.mocked(captureAndAnswer).mockResolvedValue({
      kind: 'choice',
      answers: ['B'],
      fallback: true,
      timings,
    })
    await useAnswer.getState().run(false)
    expect(useAnswer.getState().lastRequest).toMatchObject({ fallback: true, timings })
    expect(useAnswer.getState().history[0].timings).toEqual(timings)
    expect(
      getCapability(defaults.provider.preset, defaults.provider.baseUrl, defaults.provider.model),
    ).toBeNull()
  })

  it('marks the primary model as vision-capable only when it answered without fallback', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    await useAnswer.getState().run(false)
    expect(
      getCapability(defaults.provider.preset, defaults.provider.baseUrl, defaults.provider.model)
        ?.vision,
    ).toBe(true)
  })

  it('stores provider provenance on history entries', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    await useAnswer.getState().run(false)
    expect(useAnswer.getState().history[0]).toMatchObject({
      provider: defaults.provider.preset,
      model: defaults.provider.model,
    })
    expect(typeof useAnswer.getState().history[0].ms).toBe('number')
  })

  it('records timings for a no-answer result', async () => {
    const timings = { captureMs: 10, requestMs: 100, totalMs: 110 }
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'none', reason: 'empty', timings })
    await useAnswer.getState().run(false)
    expect(useAnswer.getState().lastRequest).toMatchObject({
      kind: 'none',
      error: 'empty',
      timings,
    })
  })

  it('copies choice answers without showing them in clipboard-only mode', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B', 'C'] })
    useSettings.setState({
      experimental: { ...defaults.experimental, enabled: true, clipboardOnly: true },
    })
    await useAnswer.getState().run(false)
    expect(copyText).toHaveBeenCalledWith('B, C')
    expect(showOverlay).not.toHaveBeenCalled()
    expect(setTrayAnswer).not.toHaveBeenCalled()
    expect(blinkAnswer).not.toHaveBeenCalled()
    expect(publishCueAir).toHaveBeenCalledWith('')
    expect(useAnswer.getState().mode).toEqual({ kind: 'idle' })
  })

  it('copies descriptive answers without showing them in clipboard-only mode', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'text', text: '설명' })
    useSettings.setState({
      provider: { ...defaults.provider, answerType: 'text' },
      experimental: { ...defaults.experimental, enabled: true, clipboardOnly: true },
    })
    await useAnswer.getState().run(false)
    expect(copyText).toHaveBeenCalledWith('설명')
    expect(showOverlay).not.toHaveBeenCalled()
    expect(publishCueAir).toHaveBeenCalledWith('')
    expect(useAnswer.getState().mode).toEqual({ kind: 'idle' })
  })

  it('passes provider provenance to the overlay when enabled', async () => {
    vi.mocked(captureAndAnswer).mockResolvedValue({ kind: 'choice', answers: ['B'] })
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true, flash: false },
      experimental: { ...defaults.experimental, enabled: true, provenance: true },
    })
    await useAnswer.getState().run(false)
    const call = vi.mocked(showOverlay).mock.calls.at(-1)
    expect(call?.[7]).toMatchObject({
      provider: defaults.provider.preset,
      model: defaults.provider.model,
    })
  })

  it('uses the history entry provenance when showing the last answer again', async () => {
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true, flash: false },
      experimental: { ...defaults.experimental, enabled: true, provenance: true },
    })
    useAnswer.setState({
      lastRequest: {
        at: 200,
        ms: 999,
        kind: 'choice',
        provider: 'openai',
        model: 'other',
      },
      history: [
        {
          ts: 100,
          answers: ['B'],
          provider: 'custom',
          model: 'history-model',
          ms: 123,
          usage: { total: 9 },
        },
      ],
    })
    await useAnswer.getState().showLast()
    const call = vi.mocked(showOverlay).mock.calls.at(-1)
    expect(call?.[7]).toEqual({
      provider: 'custom',
      model: 'history-model',
      ms: 123,
      usage: { total: 9 },
    })
  })

  it('does not attach the current request provenance to an old history entry', async () => {
    useSettings.setState({
      display: { ...defaults.display, tray: true, overlay: true, flash: false },
      experimental: { ...defaults.experimental, enabled: true, provenance: true },
    })
    useAnswer.setState({
      lastRequest: {
        at: 200,
        ms: 999,
        kind: 'choice',
        provider: 'openai',
        model: 'other',
      },
      history: [{ ts: 100, answers: ['B'] }],
    })
    await useAnswer.getState().showLast()
    expect(showOverlay).toHaveBeenCalledWith('B', 'badge', 8000)
  })
})
