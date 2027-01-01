import { create } from 'zustand'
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
  type CaptureResult,
  type HighlightBox,
  type OverlayMeta,
  type RequestTimings,
  type TokenUsage,
  type Verification,
} from '../lib/tauri'
import {
  setTrayAnswer,
  setTrayError,
  setTrayIdle,
  setTrayLoading,
  setTrayVisible,
} from '../lib/trayDisplay'
import { t } from '../i18n'
import { setVisionCapability } from '../lib/modelCapabilities'
import { buildDevOverrides } from '../lib/developerSettings'
import { clearUndo } from '../lib/externalEditor'
import { useSettings } from './settings'

export type AnswerMode =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'answer'; answers: string[]; verification?: Verification }
  | { kind: 'text'; text: string }
  | { kind: 'none'; reason: string }
  | { kind: 'error'; code: string }

export interface LogEntry {
  ts: number
  code: string
}

export interface LastRequest {
  at: number
  ms: number
  kind: 'choice' | 'text' | 'none' | 'error'
  provider: string
  model: string
  fallback?: boolean
  verification?: Verification
  usage?: TokenUsage
  error?: string
  timings?: RequestTimings
}

export interface AnswerHistoryEntry {
  ts: number
  answers: string[]
  text?: string
  verification?: Verification
  usage?: TokenUsage
  pinned?: boolean
  timings?: RequestTimings
  provider?: string
  model?: string
  ms?: number
}

export const HISTORY_KEY = 'cue-history'
export const ERRORS_KEY = 'cue-errors'
export const MAX_HISTORY = 10
export const MAX_ERRORS = 20

interface AnswerState {
  mode: AnswerMode
  running: boolean
  meetingHidden: boolean
  panicHidden: boolean
  traceRevision: number
  log: LogEntry[]
  history: AnswerHistoryEntry[]
  lastRequest: LastRequest | null
  run: (sample: boolean, mode?: 'exam' | 'free') => Promise<void>
  showLast: () => Promise<void>
  copyLast: () => Promise<void>
  panicClear: () => void
  clearTray: () => void
  clearAnswer: () => void
  clearHistory: () => void
  clearErrors: () => void
  copyHistory: (index: number) => Promise<void>
  removeHistory: (index: number) => void
  toggleHistoryPin: (index: number) => void
  clearForQuit: () => Promise<void>
  logError: (code: string) => Promise<void>
}

function isLogEntry(v: unknown): v is LogEntry {
  const e = v as LogEntry
  return !!e && typeof e === 'object' && typeof e.ts === 'number' && typeof e.code === 'string'
}

function isVerification(v: unknown): v is Verification {
  const e = v as Verification
  return (
    !!e &&
    typeof e === 'object' &&
    typeof e.matched === 'boolean' &&
    (e.candidatesMatched === undefined || typeof e.candidatesMatched === 'boolean') &&
    Array.isArray(e.secondary) &&
    e.secondary.every((a) => typeof a === 'string') &&
    (e.error === undefined || typeof e.error === 'string')
  )
}

function isUsage(v: unknown): v is TokenUsage {
  const u = v as TokenUsage
  return (
    !!u &&
    typeof u === 'object' &&
    (u.input === undefined || typeof u.input === 'number') &&
    (u.output === undefined || typeof u.output === 'number') &&
    (u.total === undefined || typeof u.total === 'number')
  )
}

function isTimings(v: unknown): v is RequestTimings {
  const t = v as RequestTimings
  return (
    !!t &&
    typeof t === 'object' &&
    typeof t.captureMs === 'number' &&
    typeof t.requestMs === 'number' &&
    typeof t.totalMs === 'number' &&
    (t.firstTokenMs === undefined || typeof t.firstTokenMs === 'number')
  )
}

function isHistoryEntry(v: unknown): v is AnswerHistoryEntry {
  const e = v as AnswerHistoryEntry
  return (
    !!e &&
    typeof e === 'object' &&
    typeof e.ts === 'number' &&
    Array.isArray(e.answers) &&
    e.answers.every((a) => typeof a === 'string') &&
    (e.text === undefined || typeof e.text === 'string') &&
    (e.verification === undefined || isVerification(e.verification)) &&
    (e.usage === undefined || isUsage(e.usage)) &&
    (e.pinned === undefined || typeof e.pinned === 'boolean') &&
    (e.timings === undefined || isTimings(e.timings)) &&
    (e.provider === undefined || typeof e.provider === 'string') &&
    (e.model === undefined || typeof e.model === 'string') &&
    (e.ms === undefined || typeof e.ms === 'number')
  )
}

export function historyAfterAdd(
  history: AnswerHistoryEntry[],
  entry: AnswerHistoryEntry,
): AnswerHistoryEntry[] {
  const sorted = [entry, ...history].sort((a, b) => b.ts - a.ts)
  const pinned = sorted.filter((h) => h.pinned)
  const unpinned = sorted.filter((h) => !h.pinned)
  // Keep room for the newest row: ten pinned rows must not drop a new answer.
  const keptPinned = pinned.slice(0, unpinned.length ? MAX_HISTORY - 1 : MAX_HISTORY)
  const keptUnpinned = unpinned.slice(0, Math.max(0, MAX_HISTORY - keptPinned.length))
  return [...keptPinned, ...keptUnpinned].sort((a, b) => b.ts - a.ts)
}

function loadStored<T>(key: string, valid: (v: unknown) => v is T): T[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(valid) : []
  } catch {
    return []
  }
}

function removeStored(key: string): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(key)
  } catch {
    // Storage can be unavailable in private mode.
  }
}

function saveStored(key: string, value: unknown[], enabled: boolean): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (!enabled || value.length === 0) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, JSON.stringify(value))
    }
  } catch {
    // Ignore quota or privacy-mode write failures.
  }
}

let seq = 0
let runSeq = 0
let traySeq = 0

async function hiddenByMeeting(): Promise<boolean> {
  if (!useSettings.getState().stealth.meetingSafe) return false
  if (useAnswer.getState().meetingHidden) return true
  try {
    if (await meetingActive(useSettings.getState().stealth.meetingPolicy)) {
      useAnswer.setState({ meetingHidden: true })
      return true
    }
  } catch {
    // Detection is best effort.
  }
  return false
}

const MEETING_POLL_MS = 1500
let meetingTimer: ReturnType<typeof setInterval> | null = null
let meetingPolling = false

function hideForMeeting(): void {
  useAnswer.setState({ meetingHidden: true })
  void hideOverlay().catch(() => {})
  void setTrayVisible(false).catch(() => {})
  void publishCueAir('').catch(() => {})
}

function meetingBlocked(): boolean {
  return useSettings.getState().stealth.meetingSafe && useAnswer.getState().meetingHidden
}

async function restoreMeetingDisplay(): Promise<void> {
  if (useAnswer.getState().panicHidden) {
    useAnswer.setState({ meetingHidden: false })
    return
  }
  await setTrayIdle().catch(() => {})
  try {
    await setTrayVisible(true)
  } catch {
    return
  }
  useAnswer.setState({ meetingHidden: false })
}

async function pollMeeting(): Promise<void> {
  if (meetingPolling) return
  if (!useSettings.getState().stealth.meetingSafe) {
    if (useAnswer.getState().meetingHidden) await restoreMeetingDisplay()
    return
  }
  meetingPolling = true
  try {
    const active = await meetingActive(useSettings.getState().stealth.meetingPolicy)
    if (!useSettings.getState().stealth.meetingSafe) {
      if (useAnswer.getState().meetingHidden) await restoreMeetingDisplay()
      return
    }
    if (active) {
      if (useAnswer.getState().meetingHidden) {
        void hideOverlay().catch(() => {})
        void setTrayVisible(false).catch(() => {})
      } else {
        hideForMeeting()
      }
    } else if (useAnswer.getState().meetingHidden) {
      await restoreMeetingDisplay()
    }
  } catch {
    // Detection is best effort; keep the current display state.
  } finally {
    meetingPolling = false
  }
}

export function startMeetingWatch(): () => void {
  const stop = () => {
    if (meetingTimer) {
      clearInterval(meetingTimer)
      meetingTimer = null
    }
    meetingPolling = false
  }
  if (meetingTimer) return stop
  // The first check enumerates processes/windows; let the window paint first.
  meetingTimer = setInterval(() => { void pollMeeting() }, MEETING_POLL_MS)
  return stop
}

const initialStorage = useSettings.getState().storage
const initialHistory = initialStorage.history
  ? loadStored(HISTORY_KEY, isHistoryEntry).slice(0, MAX_HISTORY)
  : []
const initialLog = initialStorage.errors ? loadStored(ERRORS_KEY, isLogEntry).slice(0, MAX_ERRORS) : []
if (!initialStorage.history) removeStored(HISTORY_KEY)
if (!initialStorage.errors) removeStored(ERRORS_KEY)

function clipboardOnly(): boolean {
  const e = useSettings.getState().experimental
  return e.enabled && e.clipboardOnly
}

function provenanceEnabled(): boolean {
  const e = useSettings.getState().experimental
  return e.enabled && e.provenance
}

function overlayMeta(): OverlayMeta | undefined {
  const e = useSettings.getState().experimental
  if (!e.enabled || !e.provenance) return undefined
  const r = useAnswer.getState().lastRequest
  if (!r) return undefined
  return { provider: r.provider, model: r.model, ms: r.ms, usage: r.usage }
}

function historyMeta(entry: AnswerHistoryEntry): OverlayMeta | undefined {
  if (!provenanceEnabled() || !entry.provider || !entry.model) return undefined
  return { provider: entry.provider, model: entry.model, ms: entry.ms, usage: entry.usage }
}

function showTextOverlay(
  text: string,
  ms: number,
  position: Parameters<typeof showOverlay>[4],
  meta?: OverlayMeta,
): Promise<void> {
  if (meta) return showOverlay(text, 'text', ms, undefined, position, false, undefined, meta)
  return showOverlay(text, 'text', ms, undefined, position)
}

function showAnswerOverlay(
  answer: string,
  style: 'badge' | 'flash',
  ms: number,
  verification?: Verification,
  position?: Parameters<typeof showOverlay>[4],
  box?: HighlightBox,
  meta?: OverlayMeta,
): Promise<void> {
  if (meta) {
    return showOverlay(answer, style, ms, verification, position, false, box, meta)
  }
  if (box) return showOverlay(answer, style, ms, verification, position, false, box)
  if (verification) return showOverlay(answer, style, ms, verification)
  if (position) return showOverlay(answer, style, ms, undefined, position)
  return showOverlay(answer, style, ms)
}

export const useAnswer = create<AnswerState>()((set, get) => {
  const display = async (
    answers: string[],
    my: number,
    hidden: boolean,
    verification?: Verification,
    highlight?: HighlightBox,
    metaOverride?: OverlayMeta | null,
  ): Promise<void> => {
    const first = answers[0] ?? ''
    const joined = answers.join(', ')
    const meta = metaOverride === undefined ? overlayMeta() : (metaOverride ?? undefined)
    if (clipboardOnly()) {
      if (hidden || meetingBlocked()) {
        hideForMeeting()
        return
      }
      void publishCueAir('').catch(() => {})
      set({ mode: { kind: 'idle' } })
      await setTrayIdle().catch(() => {})
      try {
        await copyText(joined)
      } catch {
        void get().logError('clipboard')
      }
      return
    }
    const d = useSettings.getState().display
    traySeq++
    set({ mode: { kind: 'answer', answers, verification } })
    if (d.led) void blinkAnswer(first, useSettings.getState().led.key).catch(() => {})
    if (d.brightness) void blinkBrightness(first).catch(() => {})
    if (hidden || meetingBlocked()) {
      hideForMeeting()
      return
    }
    void publishCueAir(joined).catch(() => {})
    if (d.tray) {
      try {
        await setTrayAnswer(first)
      } catch {
        void get().logError('tray')
      }
      if (seq !== my) return
      if (meetingBlocked()) {
        hideForMeeting()
        return
      }
    }
    const exp = useSettings.getState().experimental
    const box = exp.enabled && exp.highlight ? highlight : undefined
    const showGuarded = async (
      style: 'badge' | 'flash',
      ms: number,
      box?: HighlightBox,
    ): Promise<boolean> => {
      if (verification) {
        await showAnswerOverlay(joined, style, ms, verification, undefined, box, meta)
      } else if (box) {
        await showAnswerOverlay(joined, style, ms, undefined, undefined, box, meta)
      } else {
        await showAnswerOverlay(joined, style, ms, undefined, undefined, undefined, meta)
      }
      if (seq !== my) return false
      if (meetingBlocked()) {
        void hideOverlay().catch(() => {})
        return false
      }
      return true
    }
    if (box) {
      if (!(await showGuarded('badge', d.badgeMs, box))) return
      setTimeout(() => {
        if (seq === my) get().clearTray()
      }, d.badgeMs)
    } else if (d.overlay && d.flash) {
      if (!(await showGuarded('flash', d.flashMs))) return
      setTimeout(() => {
        if (seq === my && !meetingBlocked()) {
          void showAnswerOverlay(joined, 'badge', d.badgeMs, verification, undefined, undefined, meta).catch(
            () => {},
          )
        }
      }, d.flashMs)
      setTimeout(() => {
        if (seq === my) get().clearTray()
      }, d.flashMs + d.badgeMs)
    } else if (d.overlay) {
      if (!(await showGuarded('badge', d.badgeMs))) return
      setTimeout(() => {
        if (seq === my) get().clearTray()
      }, d.badgeMs)
    } else if (d.flash) {
      if (!(await showGuarded('flash', d.flashMs))) return
      setTimeout(() => {
        if (seq === my) get().clearTray()
      }, d.flashMs)
    } else {
      setTimeout(() => {
        if (seq === my) get().clearTray()
      }, d.badgeMs)
    }
  }

  const displayStreamedText = async (
    text: string,
    hidden: boolean,
  ): Promise<void> => {
    traySeq++
    set({ mode: { kind: 'text', text } })
    await setTrayIdle().catch(() => {})
    if (hidden || meetingBlocked()) {
      hideForMeeting()
      return
    }
    void publishCueAir(text).catch(() => {})
  }

  const displayText = async (
    text: string,
    my: number,
    hidden: boolean,
    metaOverride?: OverlayMeta | null,
  ): Promise<void> => {
    if (clipboardOnly()) {
      if (hidden || meetingBlocked()) {
        hideForMeeting()
        return
      }
      void publishCueAir('').catch(() => {})
      set({ mode: { kind: 'idle' } })
      await setTrayIdle().catch(() => {})
      try {
        await copyText(text)
      } catch {
        void get().logError('clipboard')
      }
      return
    }
    set({ mode: { kind: 'text', text } })
    traySeq++
    await setTrayIdle().catch(() => {})
    if (hidden || meetingBlocked()) {
      hideForMeeting()
      return
    }
    void publishCueAir(text).catch(() => {})
    const display = useSettings.getState().display
    const meta = metaOverride === undefined ? overlayMeta() : (metaOverride ?? undefined)
    await showTextOverlay(text, display.textMs, display.textPosition, meta)
    if (seq !== my) return
    if (meetingBlocked()) {
      void hideOverlay().catch(() => {})
      return
    }
    setTimeout(() => {
      const m = get().mode
      if (seq === my && m.kind === 'text' && m.text === text) {
        void hideOverlay().catch(() => {})
      }
    }, display.textMs + 500)
  }

  return {
    mode: { kind: 'idle' },
    running: false,
    meetingHidden: false,
    panicHidden: false,
    traceRevision: 0,
    log: initialLog,
    history: initialHistory,
    lastRequest: null,
    panicClear: () => {
      seq++
      runSeq++
      traySeq++
      set({
        mode: { kind: 'idle' },
        running: false,
        history: [],
        log: [],
        panicHidden: true,
        traceRevision: get().traceRevision + 1,
      })
      removeStored(HISTORY_KEY)
      removeStored(ERRORS_KEY)
      clearUndo()
      void cancelAnswer().catch(() => {})
      void clearClipboard().catch(() => {})
      void devEditorRemove().catch(() => {})
      void devTraceClear().catch(() => {})
      void publishCueAir('').catch(() => {})
      void setTrayIdle().catch(() => {})
      void setTrayVisible(false).catch(() => {})
      void hideOverlay().catch(() => {})
    },
    clearHistory: () => {
      set({ history: [] })
      removeStored(HISTORY_KEY)
    },
    clearErrors: () => {
      set({ log: [] })
      removeStored(ERRORS_KEY)
    },
    copyHistory: async (index) => {
      const entry = get().history[index]
      if (!entry) return
      try {
        await copyText(entry.text ?? entry.answers.join(', '))
      } catch {
        void get().logError('clipboard')
      }
    },
    removeHistory: (index) => {
      set((s) => ({ history: s.history.filter((_, i) => i !== index) }))
    },
    toggleHistoryPin: (index) => {
      set((s) => ({
        history: historyAfterAdd(
          s.history.filter((_, i) => i !== index),
          { ...s.history[index], pinned: !s.history[index]?.pinned },
        ),
      }))
    },
    clearForQuit: async () => {
      const clear = useSettings.getState().storage.clearOnQuit
      if (clear.history) get().clearHistory()
      if (clear.errors) get().clearErrors()
      if (clear.clipboard) await clearClipboard().catch(() => {})
    },
    clearTray: () => {
      seq++
        traySeq++
        set({ mode: { kind: 'idle' } })
        void setTrayIdle().catch(() => {})
        void hideOverlay().catch(() => {})
    },
    clearAnswer: () => {
      seq++
      traySeq++
      set({ mode: { kind: 'idle' } })
      void setTrayIdle().catch(() => {})
      void hideOverlay().catch(() => {})
      void publishCueAir('').catch(() => {})
    },
    logError: async (code) => {
      if (useSettings.getState().storage.errors) {
        set((s) => ({ log: [{ ts: Date.now(), code }, ...s.log].slice(0, MAX_ERRORS) }))
      }
      if (get().running || get().mode.kind !== 'idle') return
      if (!useSettings.getState().display.tray) return
      const my = ++traySeq
      try {
        if (await hiddenByMeeting()) return
        if (traySeq !== my) return
        await setTrayError()
      } catch {
        return
      }
      if (traySeq !== my) {
        return
      }
      setTimeout(() => {
        if (traySeq === my && !get().running && get().mode.kind === 'idle') {
          void setTrayIdle().catch(() => {})
        }
      }, 3000)
    },
    showLast: async () => {
      const hidden = await hiddenByMeeting()
      const entry = get().history[0]
      if (!entry) return
      const my = ++seq
      const meta = historyMeta(entry) ?? null
      if (entry.text !== undefined) {
        await displayText(entry.text, my, hidden, meta)
      } else {
        await display(entry.answers, my, hidden, entry.verification, undefined, meta)
      }
    },
    copyLast: async () => {
      const entry = get().history[0]
      if (!entry) return
      try {
        await copyText(entry.text ?? entry.answers.join(', '))
      } catch {
        void get().logError('clipboard')
      }
    },
    run: async (sample, mode = 'exam') => {
      if (get().running) return
      const myRun = ++runSeq
      const my = ++seq
      set({ running: true, mode: { kind: 'loading' } })
      void hideOverlay().catch(() => {})
      const settingsNow = useSettings.getState()
      const { provider, answer, privacy, stealth, display: displaySettings } = settingsNow
      const devOverrides = buildDevOverrides(settingsNow)
      const freeMode = mode === 'free'
      const textMode = freeMode || provider.answerType === 'text'
      const requestProvider = provider.preset
      const requestModel = provider.model
      const started = performance.now()
      const keepUsage = (usage?: TokenUsage) =>
        useSettings.getState().answer.showUsage ? usage : undefined
      const recordRequest = (kind: LastRequest['kind'], extra: Partial<LastRequest> = {}) => {
        if (sample) return
        set({
          lastRequest: {
            at: Date.now(),
            ms: Math.round(performance.now() - started),
            kind,
            provider: requestProvider,
            model: requestModel,
            ...extra,
          },
        })
      }
      try {
        const hiddenAtStart = await hiddenByMeeting()
        if (seq !== my) return
        if (hiddenAtStart) {
          hideForMeeting()
        } else {
          set({ panicHidden: false })
          await setTrayIdle().catch(() => {})
          await setTrayVisible(true).catch(() => {})
          if (seq !== my) return
        }
        if (useSettings.getState().display.tray && !hiddenAtStart && !clipboardOnly()) {
          try {
            await setTrayLoading()
          } catch {
            void get().logError('tray')
          }
          if (seq !== my) return
          if (meetingBlocked()) {
            hideForMeeting()
            return
          }
        }
        let result: CaptureResult
        if (sample) {
          await new Promise((r) => setTimeout(r, 4000))
          result = textMode
            ? {
                kind: 'text',
                text: freeMode
                  ? t(
                      'This is a sample free-mode explanation. The real explanation appears here.',
                      '자유 모드 설명 예시입니다. 실제 설명이 이곳에 표시됩니다.',
                    )
                  : t(
                      'This is a sample descriptive answer. The real answer appears here.',
                      '설명형 답변 예시입니다. 실제 답변이 이곳에 표시됩니다.',
                    ),
              }
            : { kind: 'choice', answers: ['B'] }
        } else {
          const exp = useSettings.getState().experimental
          result = await captureAndAnswer(
            provider.preset,
            provider.baseUrl,
            provider.model,
            provider.extraJson,
            provider.answerType,
            provider.paraphrase,
            privacy.crop,
            answer.language,
            answer.level,
            mode,
            useSettings.getState().free.instruction,
            provider.consensus,
            provider.verifyModel,
            provider.fallbackModel,
            provider.fallbackProfile.preset,
            provider.fallbackProfile.baseUrl,
            provider.fallbackProfile.model,
            privacy.localOnly,
            textMode || displaySettings.overlay || displaySettings.flash,
            provider.streaming &&
              textMode &&
              !provider.paraphrase &&
              !hiddenAtStart &&
              !clipboardOnly() &&
              !provenanceEnabled(),
            displaySettings.textPosition,
            exp.enabled && exp.highlight,
            exp.enabled && exp.predictive,
            stealth.meetingSafe ? stealth.meetingPolicy : '',
            devOverrides,
          )
        }
        if (seq !== my) return
        const hidden = await hiddenByMeeting()
        if (seq !== my) return
        if (result.kind === 'none') {
          recordRequest('none', { error: result.reason, timings: result.timings })
          set({ mode: { kind: 'none', reason: result.reason } })
          void publishCueAir('').catch(() => {})
          await setTrayIdle().catch(() => {})
          return
        }
        if (!sample && !result.fallback) {
          setVisionCapability(requestProvider, provider.baseUrl, requestModel, true)
        }
        if (result.kind === 'text') {
          const text = result.text
          const usage = keepUsage(result.usage)
          recordRequest('text', { fallback: result.fallback, usage, timings: result.timings })
          if (!sample && useSettings.getState().storage.history) {
            set((s) => ({
              history: historyAfterAdd(s.history, {
                ts: Date.now(),
                answers: [],
                text,
                usage,
                timings: result.timings,
                provider: requestProvider,
                model: requestModel,
                ms: Math.round(performance.now() - started),
              }),
            }))
          }
          if (result.streamed) await displayStreamedText(text, hidden)
          else await displayText(text, my, hidden)
        } else {
          const answers = result.answers
          const verification = result.verification
          const usage = keepUsage(result.usage)
          recordRequest('choice', {
            fallback: result.fallback,
            verification,
            usage,
            timings: result.timings,
          })
          if (!sample && useSettings.getState().storage.history) {
            set((s) => ({
              history: historyAfterAdd(s.history, {
                ts: Date.now(),
                answers,
                verification,
                usage,
                timings: result.timings,
                provider: requestProvider,
                model: requestModel,
                ms: Math.round(performance.now() - started),
              }),
            }))
          }
          await display(answers, my, hidden, verification, result.highlight)
        }
      } catch (e) {
        if (seq !== my) return
        const code = typeof e === 'string' && e ? e : 'parse'
        recordRequest('error', { error: code })
        void publishCueAir('').catch(() => {})
        set((s) => ({
          mode: { kind: 'error', code },
          log: useSettings.getState().storage.errors
            ? [{ ts: Date.now(), code }, ...s.log].slice(0, MAX_ERRORS)
            : s.log,
        }))
        const hidden = await hiddenByMeeting()
        if (seq !== my) return
        if (useSettings.getState().display.tray && !hidden) {
          try {
            await setTrayError()
          } catch {
            return
          }
          if (seq !== my) return
          setTimeout(() => {
            if (seq === my) get().clearTray()
          }, 3000)
        }
      } finally {
        if (runSeq === myRun) set({ running: false })
      }
    },
  }
})

useAnswer.subscribe((state, prev) => {
  const storage = useSettings.getState().storage
  if (state.history !== prev.history) saveStored(HISTORY_KEY, state.history, storage.history)
  if (state.log !== prev.log) saveStored(ERRORS_KEY, state.log, storage.errors)
})

useSettings.subscribe((state, prev) => {
  if (prev.stealth.meetingSafe && !state.stealth.meetingSafe && useAnswer.getState().meetingHidden) {
    void restoreMeetingDisplay()
  }
})

useSettings.subscribe((state, prev) => {
  if (state.storage.history === prev.storage.history && state.storage.errors === prev.storage.errors) {
    return
  }
  if (state.storage.history !== prev.storage.history) {
    if (state.storage.history) {
      saveStored(HISTORY_KEY, useAnswer.getState().history, true)
    } else {
      useAnswer.setState({ history: [] })
      removeStored(HISTORY_KEY)
    }
  }
  if (state.storage.errors !== prev.storage.errors) {
    if (state.storage.errors) {
      saveStored(ERRORS_KEY, useAnswer.getState().log, true)
    } else {
      useAnswer.setState({ log: [] })
      removeStored(ERRORS_KEY)
    }
  }
})
