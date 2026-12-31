import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  isModifierOnly,
  lastShortcutConflicts,
  shortcutConflicts,
  type MouseButton,
} from '../lib/shortcutKeys'
import { MAX_ANSWER_SLOTS } from '../lib/answer'

export const MIN_TRAY_ANSWERS = 2
export const MAX_TRAY_ANSWERS = MAX_ANSWER_SLOTS

export const CAMOUFLAGE_ICONS = [
  'alyac', 'cue', 'battery-medium', 'battery-charging', 'volume-2', 'wifi',
  'bluetooth', 'monitor', 'printer', 'mic', 'usb', 'clock', 'shield',
  'download', 'cloud', 'lock', 'refresh-cw', 'bell',
]
const TRAY_GLYPHS = ['char', ...CAMOUFLAGE_ICONS]

export const PRESETS: Record<string, { label: string; baseUrl: string; placeholder: string }> = {
  opencode: { label: 'OpenCode Zen', baseUrl: 'https://opencode.ai/inference/openai/v1', placeholder: 'qwen3.8-max' },
  'opencode-go': { label: 'OpenCode Go', baseUrl: 'https://opencode.ai/inference/go/openai/v1', placeholder: 'qwen3.8-max' },
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', placeholder: 'gpt-4o' },
  google: { label: 'Google', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', placeholder: 'gemini-2.5-flash' },
  anthropic: { label: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', placeholder: 'claude-sonnet-4-5' },
  custom: { label: 'Custom', baseUrl: '', placeholder: '' },
}

export const UI_LANGUAGES = ['ko', 'en', 'ja', 'zh-CN', 'ru'] as const
export type Language = (typeof UI_LANGUAGES)[number]

export type DisplayMode = 'tray' | 'overlay' | 'flash' | 'led' | 'brightness'
export type TextPosition =
  | 'center'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'camera'
  | 'cursor'
export type LedKey = 'scroll' | 'caps' | 'num'
export type AnswerLanguage = 'auto' | 'ko' | 'en' | 'ja' | 'zh-CN' | 'ru'
export type AnswerLevel = 'concise' | 'normal' | 'detailed'
export type MeetingPolicy = 'both' | 'window' | 'process'
export type AccentChoice = 'system' | 'amber' | 'blue' | 'violet'
export type ThemeChoice = 'dark' | 'light' | 'system'
export type MouseTriggerMode = 'off' | 'hold' | 'shake'
export const PROTOCOL_OVERRIDES = ['auto', 'chat', 'anthropic', 'google', 'responses'] as const
export type ProtocolOverride = (typeof PROTOCOL_OVERRIDES)[number]
export interface DeveloperSettings {
  enabled: boolean
  showWarnings: boolean
  protocolOverride: ProtocolOverride
  fallbackProtocolOverride: ProtocolOverride
  rawLog: {
    enabled: boolean
    includeScreenshots: boolean
    maxEntries: number
  }
  promptOverrides: {
    choice: string
    choiceHighlight: string
    text: string
    free: string
    paraphrase: string
    repair: string
  }
  extraInstruction: string
}
export type MouseTrigger = {
  mode: MouseTriggerMode
  holdMs: number
  moveTolerance: number
  shakeReversals: number
  shakeWindowMs: number
  shakeMinDelta: number
  shakeCooldownMs: number
  holdCooldownMs: number
}

export interface ClearOnQuit {
  history: boolean
  errors: boolean
  clipboard: boolean
}

export interface Settings {
  shortcut: { accelerator: string; display: string; click: boolean; button: MouseButton }
  free: { enabled: boolean; button: MouseButton; instruction: string }
  mouse: MouseTrigger
  panic: { accelerator: string; display: string }
  last: {
    show: { accelerator: string; display: string }
    copy: { accelerator: string; display: string }
  }
  language: Language
  appearance: { accent: AccentChoice; theme: ThemeChoice }
  display: {
    tray: boolean
    overlay: boolean
    flash: boolean
    led: boolean
    brightness: boolean
    flashMs: number
    badgeMs: number
    textMs: number
    textPosition: TextPosition
  }
  led: { key: LedKey }
  trayIcons: { idle: string; count: number; byAnswer: Record<string, string> }
  provider: {
    preset: string
    baseUrl: string
    model: string
    extraJson: string
    answerType: 'choice' | 'text'
    paraphrase: boolean
    consensus: boolean
    verifyModel: string
    fallbackModel: string
    fallbackProfile: { preset: string; baseUrl: string; model: string }
    streaming: boolean
  }
  answer: { language: AnswerLanguage; level: AnswerLevel; showUsage: boolean }
  privacy: { crop: boolean; localOnly: boolean }
  stealth: {
    contentProtection: boolean
    skipTaskbar: boolean
    hideOnBlur: boolean
    guard: boolean
    meetingSafe: boolean
    meetingPolicy: MeetingPolicy
    admin: boolean
  }
  storage: { history: boolean; errors: boolean; clearOnQuit: ClearOnQuit }
  updates: { autoCheck: boolean }
  experimental: {
    enabled: boolean
    predictive: boolean
    highlight: boolean
    cueAir: boolean
    clipboardOnly: boolean
    provenance: boolean
    showWarnings: boolean
  }
  developer: DeveloperSettings
  onboarded: boolean
}

interface Actions {
  setShortcut: (accelerator: string, display: string) => void
  setShortcutClick: (click: boolean) => void
  setShortcutButton: (button: MouseButton) => void
  setFree: (patch: Partial<Settings['free']>) => void
  setMouse: (patch: Partial<MouseTrigger>) => void
  setPanicShortcut: (accelerator: string, display: string) => void
  setLastShortcut: (slot: 'show' | 'copy', accelerator: string, display: string) => void
  setLanguage: (language: Language) => void
  setAppearance: (patch: Partial<Settings['appearance']>) => void
  setDisplayMode: (mode: DisplayMode, on: boolean) => boolean
  setFlashMs: (ms: number) => void
  setBadgeMs: (ms: number) => void
  setTextMs: (ms: number) => void
  setTextPosition: (position: TextPosition) => void
  setLedKey: (key: LedKey) => void
  setTrayIcon: (slot: string, value: string) => void
  setTrayAnswerCount: (count: number) => void
  resetTrayIcons: () => void
  setProvider: (patch: Partial<Settings['provider']>) => void
  setAnswer: (patch: Partial<Settings['answer']>) => void
  setPrivacy: (patch: Partial<Settings['privacy']>) => void
  setStealth: (patch: Partial<Settings['stealth']>) => void
  setStorage: (patch: Partial<Settings['storage']>) => void
  setUpdates: (patch: Partial<Settings['updates']>) => void
  setExperimental: (patch: Partial<Settings['experimental']>) => void
  setDeveloper: (patch: Partial<DeveloperSettings>) => void
  setDeveloperRawLog: (patch: Partial<DeveloperSettings['rawLog']>) => void
  setDeveloperPromptOverrides: (patch: Partial<DeveloperSettings['promptOverrides']>) => void
  setOnboarded: (v: boolean) => void
}

export const defaults: Settings = {
  shortcut: {
    accelerator: 'Control+Alt+Super',
    display: 'Ctrl + Alt + Win',
    click: true,
    button: 'left',
  },
  free: { enabled: false, button: 'right', instruction: '' },
  mouse: {
    mode: 'off',
    holdMs: 800,
    moveTolerance: 8,
    shakeReversals: 4,
    shakeWindowMs: 900,
    shakeMinDelta: 12,
    shakeCooldownMs: 600,
    holdCooldownMs: 800,
  },
  panic: { accelerator: 'Control+Alt+Shift+X', display: 'Ctrl + Alt + Shift + X' },
  last: {
    show: { accelerator: '', display: '' },
    copy: { accelerator: '', display: '' },
  },
  language: 'ko',
  appearance: { accent: 'system', theme: 'dark' },
  display: {
    tray: true,
    overlay: false,
    flash: false,
    led: false,
    brightness: false,
    flashMs: 800,
    badgeMs: 8000,
    textMs: 12000,
    textPosition: 'bottom-right',
  },
  led: { key: 'caps' },
  trayIcons: { idle: 'battery-medium', count: 5, byAnswer: { '1': 'char', '2': 'char', '3': 'char', '4': 'char', '5': 'char' } },
  provider: {
    preset: 'opencode',
    baseUrl: PRESETS.opencode.baseUrl,
    model: PRESETS.opencode.placeholder,
    extraJson: '',
    answerType: 'choice',
    paraphrase: false,
    consensus: false,
    verifyModel: '',
    fallbackModel: '',
    fallbackProfile: { preset: '', baseUrl: '', model: '' },
    streaming: true,
  },
  answer: { language: 'auto', level: 'normal', showUsage: true },
  privacy: { crop: false, localOnly: false },
  stealth: { contentProtection: true, skipTaskbar: true, hideOnBlur: true, guard: false, meetingSafe: true, meetingPolicy: 'both', admin: false },
  storage: {
    history: true,
    errors: true,
    clearOnQuit: { history: false, errors: false, clipboard: false },
  },
  updates: { autoCheck: true },
  experimental: {
    enabled: false,
    predictive: false,
    highlight: false,
    cueAir: false,
    clipboardOnly: false,
    provenance: false,
    showWarnings: true,
  },
  developer: {
    enabled: false,
    showWarnings: true,
    protocolOverride: 'auto',
    fallbackProtocolOverride: 'auto',
    rawLog: { enabled: false, includeScreenshots: false, maxEntries: 30 },
    promptOverrides: {
      choice: '',
      choiceHighlight: '',
      text: '',
      free: '',
      paraphrase: '',
      repair: '',
    },
    extraInstruction: '',
  },
  onboarded: false,
}

const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback)
const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
const int = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(max, Math.max(min, Math.round(v)))
    : fallback
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback
const record = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {}
const capped = (v: unknown, max: number) => str(v, '').slice(0, max)

const DEVELOPER_PROMPT_MAX = 32000
const DEVELOPER_EXTRA_INSTRUCTION_MAX = 4000
const DEVELOPER_LOG_MIN = 5
const DEVELOPER_LOG_MAX = 100

export function mergeSettings(persisted: unknown): Settings {
  const p = (persisted && typeof persisted === 'object' ? persisted : {}) as Partial<Settings>
  const legacyExperimental = (p.experimental ?? {}) as {
    enabled?: unknown
    cursorAnswer?: unknown
  }
  const legacyCursorAnswer =
    bool(legacyExperimental.enabled, false) && bool(legacyExperimental.cursorAnswer, false)
  const providerRaw = (p.provider ?? {}) as Partial<Settings['provider']>
  const preset = oneOf(providerRaw.preset, Object.keys(PRESETS), 'opencode')
  const fallbackRaw = (providerRaw.fallbackProfile ?? {}) as {
    preset?: unknown
    baseUrl?: unknown
    model?: unknown
  }
  const fallbackPresetRaw = str(fallbackRaw.preset, '')
  const fallbackPreset =
    fallbackPresetRaw === '' || fallbackPresetRaw in PRESETS ? fallbackPresetRaw : ''
  const fallbackProfile = {
    preset: fallbackPreset,
    baseUrl:
      fallbackPreset === 'custom'
        ? str(fallbackRaw.baseUrl, '')
        : fallbackPreset
          ? PRESETS[fallbackPreset].baseUrl
          : '',
    model: fallbackPreset ? str(fallbackRaw.model, '') : '',
  }
  const provider = {
    preset,
    baseUrl: preset === 'custom' ? str(providerRaw.baseUrl, '') : PRESETS[preset].baseUrl,
    model: str(providerRaw.model, PRESETS[preset].placeholder),
    extraJson: str(providerRaw.extraJson, ''),
    answerType: oneOf(providerRaw.answerType, ['choice', 'text'] as const, 'choice'),
    paraphrase: bool(providerRaw.paraphrase, false),
    consensus: bool(providerRaw.consensus, false),
    verifyModel: str(providerRaw.verifyModel, ''),
    fallbackModel: str(providerRaw.fallbackModel, ''),
    fallbackProfile,
    streaming: bool(providerRaw.streaming, true),
  }
  const lastBinding = (
    raw: { accelerator?: unknown; display?: unknown } | undefined,
    fallback: { accelerator: string; display: string },
  ) => ({
    accelerator: str(raw?.accelerator, fallback.accelerator),
    display: str(raw?.display, fallback.display),
  })
  const last = {
    show: lastBinding(p.last?.show, defaults.last.show),
    copy: lastBinding(p.last?.copy, defaults.last.copy),
  }
  const shortcutAccel = str(p.shortcut?.accelerator, defaults.shortcut.accelerator)
  const shortcut = {
    accelerator: shortcutAccel,
    display: str(p.shortcut?.display, defaults.shortcut.display),
    click:
      bool(p.shortcut?.click, defaults.shortcut.click) && isModifierOnly(shortcutAccel),
    button: oneOf(p.shortcut?.button, ['left', 'right', 'middle'] as const, 'left'),
  }
  const free = {
    enabled: bool(p.free?.enabled, defaults.free.enabled),
    button: oneOf(p.free?.button, ['left', 'right', 'middle'] as const, defaults.free.button),
    instruction: str(p.free?.instruction, defaults.free.instruction),
  }
  const mouse: MouseTrigger = {
    mode: oneOf(p.mouse?.mode, ['off', 'hold', 'shake'] as const, defaults.mouse.mode),
    holdMs: int(p.mouse?.holdMs, 200, 3000, defaults.mouse.holdMs),
    moveTolerance: int(p.mouse?.moveTolerance, 1, 50, defaults.mouse.moveTolerance),
    shakeReversals: int(p.mouse?.shakeReversals, 2, 10, defaults.mouse.shakeReversals),
    shakeWindowMs: int(p.mouse?.shakeWindowMs, 200, 3000, defaults.mouse.shakeWindowMs),
    shakeMinDelta: int(p.mouse?.shakeMinDelta, 2, 50, defaults.mouse.shakeMinDelta),
    shakeCooldownMs: int(p.mouse?.shakeCooldownMs, 0, 5000, defaults.mouse.shakeCooldownMs),
    holdCooldownMs: int(p.mouse?.holdCooldownMs, 0, 5000, defaults.mouse.holdCooldownMs),
  }
  const developerRaw = record(p.developer)
  const rawLogRaw = record(developerRaw.rawLog)
  const promptOverridesRaw = record(developerRaw.promptOverrides)
  const developer: DeveloperSettings = {
    enabled: bool(developerRaw.enabled, defaults.developer.enabled),
    showWarnings: bool(developerRaw.showWarnings, defaults.developer.showWarnings),
    protocolOverride: oneOf(
      developerRaw.protocolOverride,
      PROTOCOL_OVERRIDES,
      defaults.developer.protocolOverride,
    ),
    fallbackProtocolOverride: oneOf(
      developerRaw.fallbackProtocolOverride,
      PROTOCOL_OVERRIDES,
      defaults.developer.fallbackProtocolOverride,
    ),
    rawLog: {
      enabled: bool(rawLogRaw.enabled, defaults.developer.rawLog.enabled),
      includeScreenshots: bool(
        rawLogRaw.includeScreenshots,
        defaults.developer.rawLog.includeScreenshots,
      ),
      maxEntries: int(
        rawLogRaw.maxEntries,
        DEVELOPER_LOG_MIN,
        DEVELOPER_LOG_MAX,
        defaults.developer.rawLog.maxEntries,
      ),
    },
    promptOverrides: {
      choice: capped(promptOverridesRaw.choice, DEVELOPER_PROMPT_MAX),
      choiceHighlight: capped(promptOverridesRaw.choiceHighlight, DEVELOPER_PROMPT_MAX),
      text: capped(promptOverridesRaw.text, DEVELOPER_PROMPT_MAX),
      free: capped(promptOverridesRaw.free, DEVELOPER_PROMPT_MAX),
      paraphrase: capped(promptOverridesRaw.paraphrase, DEVELOPER_PROMPT_MAX),
      repair: capped(promptOverridesRaw.repair, DEVELOPER_PROMPT_MAX),
    },
    extraInstruction: capped(developerRaw.extraInstruction, DEVELOPER_EXTRA_INSTRUCTION_MAX),
  }
  const merged: Settings = {
    shortcut,
    free,
    mouse,
    panic: {
      accelerator: str(p.panic?.accelerator, defaults.panic.accelerator),
      display: str(p.panic?.display, defaults.panic.display),
    },
    last,
    language: oneOf(p.language, UI_LANGUAGES, 'ko'),
    appearance: {
      accent: oneOf(
        p.appearance?.accent,
        ['system', 'amber', 'blue', 'violet'] as const,
        defaults.appearance.accent,
      ),
      theme: oneOf(
        p.appearance?.theme,
        ['dark', 'light', 'system'] as const,
        defaults.appearance.theme,
      ),
    },
    display: {
      tray: bool(p.display?.tray, defaults.display.tray),
      overlay: bool(p.display?.overlay, defaults.display.overlay),
      flash: bool(p.display?.flash, defaults.display.flash),
      led: bool(p.display?.led, defaults.display.led),
      brightness: bool(p.display?.brightness, defaults.display.brightness),
      flashMs: num(p.display?.flashMs, 300, 3000, defaults.display.flashMs),
      badgeMs: num(p.display?.badgeMs, 1000, 15000, defaults.display.badgeMs),
      textMs: num(p.display?.textMs, 2000, 30000, defaults.display.textMs),
      textPosition: oneOf(
        p.display?.textPosition,
        ['center', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'camera', 'cursor'] as const,
        defaults.display.textPosition,
      ),
    },
    led: { key: oneOf(p.led?.key, ['scroll', 'caps', 'num'] as const, 'caps') },
    trayIcons: {
      idle: oneOf(p.trayIcons?.idle, TRAY_GLYPHS, defaults.trayIcons.idle),
      count: int(p.trayIcons?.count, MIN_TRAY_ANSWERS, MAX_TRAY_ANSWERS, defaults.trayIcons.count),
      byAnswer: Object.fromEntries(
        Object.entries({ ...defaults.trayIcons.byAnswer, ...(p.trayIcons?.byAnswer ?? {}) })
          .filter(([k, v]) => /^[1-9]$/.test(k) && Number(k) <= MAX_ANSWER_SLOTS && TRAY_GLYPHS.includes(v))
          .slice(0, MAX_ANSWER_SLOTS),
      ) as Record<string, string>,
    },
    provider,
    answer: {
      language: oneOf(p.answer?.language, ['auto', 'ko', 'en', 'ja', 'zh-CN', 'ru'] as const, 'auto'),
      level: oneOf(p.answer?.level, ['concise', 'normal', 'detailed'] as const, 'normal'),
      showUsage: bool(p.answer?.showUsage, true),
    },
    privacy: {
      crop: bool(p.privacy?.crop, defaults.privacy.crop),
      localOnly: bool(p.privacy?.localOnly, defaults.privacy.localOnly),
    },
    stealth: {
      contentProtection: bool(p.stealth?.contentProtection, defaults.stealth.contentProtection),
      skipTaskbar: bool(p.stealth?.skipTaskbar, defaults.stealth.skipTaskbar),
      hideOnBlur: bool(p.stealth?.hideOnBlur, defaults.stealth.hideOnBlur),
      guard: bool(p.stealth?.guard, defaults.stealth.guard),
      meetingSafe: bool(p.stealth?.meetingSafe, defaults.stealth.meetingSafe),
      meetingPolicy: oneOf(
        p.stealth?.meetingPolicy,
        ['both', 'window', 'process'] as const,
        defaults.stealth.meetingPolicy,
      ),
      admin: bool(p.stealth?.admin, defaults.stealth.admin),
    },
    storage: {
      history: bool(p.storage?.history, defaults.storage.history),
      errors: bool(p.storage?.errors, defaults.storage.errors),
      clearOnQuit: {
        history: bool(p.storage?.clearOnQuit?.history, defaults.storage.clearOnQuit.history),
        errors: bool(p.storage?.clearOnQuit?.errors, defaults.storage.clearOnQuit.errors),
        clipboard: bool(p.storage?.clearOnQuit?.clipboard, defaults.storage.clearOnQuit.clipboard),
      },
    },
    updates: { autoCheck: bool(p.updates?.autoCheck, defaults.updates.autoCheck) },
    experimental: {
      enabled: bool(p.experimental?.enabled, defaults.experimental.enabled),
      predictive: bool(p.experimental?.predictive, defaults.experimental.predictive),
      highlight: bool(p.experimental?.highlight, defaults.experimental.highlight),
      cueAir: bool(p.experimental?.cueAir, defaults.experimental.cueAir),
      clipboardOnly: bool(p.experimental?.clipboardOnly, defaults.experimental.clipboardOnly),
      provenance: bool(p.experimental?.provenance, defaults.experimental.provenance),
      showWarnings: bool(p.experimental?.showWarnings, defaults.experimental.showWarnings),
    },
    developer,
    onboarded: bool(p.onboarded, defaults.onboarded),
  }
  if (legacyCursorAnswer) merged.display = { ...merged.display, textPosition: 'cursor' }
  const anyDisplay = (['tray', 'overlay', 'flash', 'led', 'brightness'] as const).some(
    (mode) => merged.display[mode],
  )
  if (!anyDisplay) merged.display = { ...merged.display, tray: true }
  if (
    !merged.free.enabled ||
    !merged.shortcut.click ||
    !isModifierOnly(merged.shortcut.accelerator) ||
    merged.free.button === merged.shortcut.button
  ) {
    merged.free = { ...merged.free, enabled: false }
  }
  if (
    !merged.provider.verifyModel.trim() ||
    merged.provider.verifyModel.trim() === merged.provider.model
  ) {
    merged.provider = { ...merged.provider, consensus: false }
  }
  if (shortcutConflicts(merged.shortcut, merged.panic)) {
    if (isModifierOnly(merged.shortcut.accelerator) && !merged.shortcut.click) {
      merged.shortcut = { ...merged.shortcut, click: true }
    }
    if (shortcutConflicts(merged.shortcut, merged.panic)) {
      merged.panic = { ...defaults.panic }
      if (shortcutConflicts(merged.shortcut, merged.panic)) {
        merged.shortcut = { ...defaults.shortcut }
      }
    }
  }
  if (
    merged.last.show.accelerator &&
    lastShortcutConflicts(merged.last.show.accelerator, merged.shortcut, merged.panic, merged.last.copy)
  ) {
    merged.last = { ...merged.last, show: { ...defaults.last.show } }
  }
  if (
    merged.last.copy.accelerator &&
    lastShortcutConflicts(merged.last.copy.accelerator, merged.shortcut, merged.panic, merged.last.show)
  ) {
    merged.last = { ...merged.last, copy: { ...defaults.last.copy } }
  }
  return merged
}

export function mergePersisted(
  persisted: unknown,
  current: Settings & Actions,
): Settings & Actions {
  return { ...current, ...mergeSettings(persisted) }
}

export const useSettings = create<Settings & Actions>()(
  persist(
    (set, get) => ({
      ...defaults,
      setShortcut: (accelerator, display) =>
        set((s) => ({
          shortcut: {
            ...s.shortcut,
            accelerator,
            display,
            click: isModifierOnly(accelerator) ? s.shortcut.click : false,
          },
        })),
      setShortcutClick: (click) =>
        set((s) => ({
          shortcut: { ...s.shortcut, click: click && isModifierOnly(s.shortcut.accelerator) },
        })),
      setShortcutButton: (button) => set((s) => ({ shortcut: { ...s.shortcut, button } })),
      setFree: (patch) => set((s) => ({ free: { ...s.free, ...patch } })),
      setMouse: (patch) => set((s) => ({ mouse: { ...s.mouse, ...patch } })),
      setPanicShortcut: (accelerator, display) => set({ panic: { accelerator, display } }),
      setLastShortcut: (slot, accelerator, display) =>
        set((s) => ({ last: { ...s.last, [slot]: { accelerator, display } } })),
      setLanguage: (language) => set({ language }),
      setAppearance: (patch) => set((s) => ({ appearance: { ...s.appearance, ...patch } })),
      setDisplayMode: (mode, on) => {
        if (!on) {
          const othersOn = (['tray', 'overlay', 'flash', 'led', 'brightness'] as const).some(
            (k) => k !== mode && get().display[k],
          )
          if (!othersOn) return false
        }
        set((s) => ({ display: { ...s.display, [mode]: on } }))
        return true
      },
      setFlashMs: (ms) => set((s) => ({ display: { ...s.display, flashMs: ms } })),
      setBadgeMs: (ms) => set((s) => ({ display: { ...s.display, badgeMs: ms } })),
      setTextMs: (ms) => set((s) => ({ display: { ...s.display, textMs: ms } })),
      setTextPosition: (textPosition) =>
        set((s) => ({ display: { ...s.display, textPosition } })),
      setLedKey: (key) => set({ led: { key } }),
      setTrayIcon: (slot, value) =>
        set((s) => ({
          trayIcons:
            slot === 'idle'
              ? { ...s.trayIcons, idle: value }
              : { ...s.trayIcons, byAnswer: { ...s.trayIcons.byAnswer, [slot]: value } },
        })),
      setTrayAnswerCount: (count) =>
        set((s) => ({
          trayIcons: {
            ...s.trayIcons,
            count: Math.min(
              MAX_TRAY_ANSWERS,
              Math.max(MIN_TRAY_ANSWERS, Number.isFinite(count) ? Math.trunc(count) : s.trayIcons.count),
            ),
          },
        })),
      resetTrayIcons: () => set({ trayIcons: structuredClone(defaults.trayIcons) }),
      setProvider: (patch) =>
        set((s) => {
          const provider = { ...s.provider, ...patch }
          const preset = PRESETS[provider.preset]
          if (provider.preset !== 'custom' && preset) provider.baseUrl = preset.baseUrl
          return { provider }
        }),
      setAnswer: (patch) => set((s) => ({ answer: { ...s.answer, ...patch } })),
      setPrivacy: (patch) => set((s) => ({ privacy: { ...s.privacy, ...patch } })),
      setStealth: (patch) => set((s) => ({ stealth: { ...s.stealth, ...patch } })),
      setStorage: (patch) => set((s) => ({ storage: { ...s.storage, ...patch } })),
      setUpdates: (patch) => set((s) => ({ updates: { ...s.updates, ...patch } })),
      setExperimental: (patch) => set((s) => ({ experimental: { ...s.experimental, ...patch } })),
      setDeveloper: (patch) =>
        set((s) => ({
          developer: mergeSettings({ ...s, developer: { ...s.developer, ...patch } }).developer,
        })),
      setDeveloperRawLog: (patch) =>
        set((s) => ({
          developer: mergeSettings({
            ...s,
            developer: { ...s.developer, rawLog: { ...s.developer.rawLog, ...patch } },
          }).developer,
        })),
      setDeveloperPromptOverrides: (patch) =>
        set((s) => ({
          developer: mergeSettings({
            ...s,
            developer: { ...s.developer, promptOverrides: { ...s.developer.promptOverrides, ...patch } },
          }).developer,
        })),
      setOnboarded: (v) => set({ onboarded: v }),
    }),
    {
      name: 'cue-settings',
      version: 33,
      migrate: (persisted) => mergeSettings(persisted),
      merge: mergePersisted,
    },
  ),
)
