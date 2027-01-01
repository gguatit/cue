import { invoke as tauriInvoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type {
  AnswerLanguage,
  AnswerLevel,
  MouseTrigger,
  TextPosition,
} from '../stores/settings'
import type { DevOverrides, DevPromptOverrides, PreviewRequestArgs } from './developerSettings'

export type OverlayPosition = TextPosition | 'cursor'
import type { MouseButton } from './shortcutKeys'

export type { DevOverrides, DevPromptOverrides, PreviewRequestArgs }

export interface PromptDefaults {
  choice: string
  choiceHighlight: string
  text: string
  free: string
  paraphrase: string
  repair: string
}

export interface PreviewHeader {
  name: string
  value: string
}

export interface RequestPreview {
  api: string
  protocol: string
  candidates: string[]
  method: string
  url: string
  headers: PreviewHeader[]
  prompt: string
  body: unknown
  stream: boolean
  keyAvailable: boolean
  notes: string[]
}

export interface RuntimeDiagnostics {
  overlayCreated: boolean
  overlayReady: boolean
  captureInFlight: boolean
  preCaptureCached: boolean
  contentProtection: boolean
  cueAirEnabled: boolean
}

export interface DevTraceHeader {
  name: string
  value: string
}

export interface DevTraceEntry {
  seq: number
  timestampMs: number
  kind: 'generate' | 'stream' | 'models'
  preset: string
  model: string
  api: string
  method: string
  url: string
  requestHeaders: DevTraceHeader[]
  requestBody: string | null
  requestTruncated: boolean
  status: number | null
  responseBody: string | null
  responseTruncated: boolean
  error: string | null
  durationMs: number
  imageIncluded: boolean
}

export interface DevTraceSnapshot {
  enabled: boolean
  includeScreenshots: boolean
  maxEntries: number
  totalBytes: number
  entries: DevTraceEntry[]
}

export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) return Promise.reject('network')
  return tauriInvoke<T>(cmd, args)
}

export const listenEvent = listen

export interface TrayIconPayload {
  rgba: number[]
  width: number
  height: number
  tooltip: string
}

export const setTrayIcons = (icons: TrayIconPayload[]) => invoke<void>('set_tray_icons', { icons })
export const setTrayVisible = (visible: boolean) => invoke<void>('set_tray_visible', { visible })
export const setTrayMenuLabels = (
  openText: string,
  helpText: string,
  lastText: string,
  copyText: string,
  clearText: string,
  quitText: string,
) =>
  invoke<void>('set_tray_menu_labels', {
    openText,
    helpText,
    lastText,
    copyText,
    clearText,
    quitText,
  })
export const copyText = (text: string) => invoke<void>('copy_text', { text })
export const cancelAnswer = () => invoke<void>('cancel_answer')
export const clearClipboard = () => invoke<void>('clear_clipboard')
export const quitApp = () => invoke<void>('quit_app')
export const setShortcut = (accelerator: string, click: boolean, button: MouseButton) =>
  invoke<void>('set_shortcut', { accelerator, click, button })
export const setFreeShortcut = (enabled: boolean, button: MouseButton) =>
  invoke<void>('set_free_shortcut', { enabled, button })
export const setMouseTrigger = (mouse: MouseTrigger) =>
  invoke<void>('set_mouse_trigger', {
    mode: mouse.mode,
    holdMs: mouse.holdMs,
    moveTolerance: mouse.moveTolerance,
    shakeReversals: mouse.shakeReversals,
    shakeWindowMs: mouse.shakeWindowMs,
    shakeMinDelta: mouse.shakeMinDelta,
    shakeCooldownMs: mouse.shakeCooldownMs,
    holdCooldownMs: mouse.holdCooldownMs,
  })
export const setGestureTest = (enabled: boolean) =>
  invoke<void>('set_gesture_test', { enabled })
export interface GestureTestEvent {
  kind: 'hold' | 'shake'
  phase: 'down' | 'cancel' | 'trigger' | 'reversal'
  elapsedMs?: number
  reversals?: number
  required?: number
}
export const onGestureTest = (handler: (event: GestureTestEvent) => void) =>
  listenEvent<GestureTestEvent>('gesture-test', (event) => handler(event.payload))
export const setOverlayPrewarm = (enabled: boolean) =>
  invoke<void>('set_overlay_prewarm', { enabled })
export const setPredictive = (enabled: boolean, crop = false) =>
  invoke<void>('set_predictive', { enabled, crop })
export interface CueAirInfo {
  enabled: boolean
  url: string
  qrSvg: string
  lan: boolean
  error: string
}
export const setCueAir = (enabled: boolean) =>
  invoke<CueAirInfo>('set_cue_air', { enabled })
export const cueAirStatus = () => invoke<CueAirInfo>('cue_air_status')
export const regenerateCueAir = () => invoke<CueAirInfo>('regenerate_cue_air')
export const publishCueAir = (answer: string) => invoke<void>('publish_cue_air', { answer })
export const setPanicShortcut = (accelerator: string) =>
  invoke<void>('set_panic_shortcut', { accelerator })
export const setLastShortcuts = (showAccel: string, copyAccel: string) =>
  invoke<void>('set_last_shortcuts', { showAccel, copyAccel })
export const setShortcutRecording = (recording: boolean) => invoke<void>('set_shortcut_recording', { recording })
export const shortcutInstalled = () => invoke<void>('shortcut_installed')
export const trayIconShown = () => invoke<boolean>('tray_icon_shown')
export const setHideFromTaskbar = (hidden: boolean) => invoke<void>('set_hide_from_taskbar', { hidden })
export const setContentProtection = (enabled: boolean) => invoke<void>('set_content_protection', { enabled })
export interface CaptureProtectionStatus {
  main: number
  overlay: number | null
}
export const captureProtectionStatus = () =>
  invoke<CaptureProtectionStatus>('capture_protection_status')
export interface RuntimeStatus {
  keyboardHook: boolean
  mouseHook: boolean
  trayVisible: boolean
}
export const runtimeStatus = () => invoke<RuntimeStatus>('runtime_status')
export const refreshInput = () => invoke<void>('refresh_input')
export const openTaskbarSettings = () => invoke<void>('open_taskbar_settings')
export const openExternal = (url: string) => invoke<void>('open_external', { url })
export const systemAccent = () => invoke<string>('system_accent')
export const setTitlebarTheme = (dark: boolean) =>
  invoke<void>('set_titlebar_theme', { dark })
export const setApiKey = (preset: string, key: string) => invoke<void>('set_api_key', { preset, key })
export const hasApiKey = (preset: string) => invoke<boolean>('has_api_key', { preset })
export const clearApiKey = (preset: string) => invoke<void>('clear_api_key', { preset })
export const checkExtra = (preset: string, model: string, extraJson: string) =>
  invoke<string[]>('check_extra', { preset, model, extraJson })
export const testConnection = (
  preset: string,
  baseUrl: string,
  model: string,
  extraJson: string,
  localOnly = false,
  protocolOverride = 'auto',
) =>
  invoke<boolean>('test_connection', {
    preset,
    baseUrl,
    model,
    extraJson,
    localOnly,
    protocolOverride,
  })
export const devPromptDefaults = () => invoke<PromptDefaults>('dev_prompt_defaults')
export type DeveloperEditorKind = 'settings' | 'requestSettings' | 'prompts'
export interface DeveloperEditorFiles {
  settings: string | null
  requestSettings: string | null
  prompts: string | null
}
export const devEditorWrite = (kind: DeveloperEditorKind, content: string) =>
  invoke<string>('dev_editor_write', { kind, content })
export const devEditorOpen = (
  kind: DeveloperEditorKind,
  content: string,
  openWith = false,
) => invoke<string>('dev_editor_open', { kind, content, openWith })
export const devEditorReadFiles = () => invoke<DeveloperEditorFiles>('dev_editor_read_files')
export const devEditorRemove = () => invoke<void>('dev_editor_remove')
export const devPreviewRequest = (input: PreviewRequestArgs) =>
  invoke<RequestPreview>('dev_preview_request', { input })
export const runtimeDiagnostics = () =>
  invoke<RuntimeDiagnostics>('runtime_diagnostics')
export const devTraceSetOptions = (
  enabled: boolean,
  includeScreenshots: boolean,
  maxEntries: number,
) =>
  invoke<void>('dev_trace_set_options', {
    enabled,
    includeScreenshots,
    maxEntries,
  })
export const devTraceList = () => invoke<DevTraceSnapshot>('dev_trace_list')
export const devTraceClear = () => invoke<void>('dev_trace_clear')
export const listModels = (preset: string, baseUrl: string, localOnly = false) =>
  invoke<string[]>('list_models', { preset, baseUrl, localOnly })
export interface Verification {
  matched: boolean
  candidatesMatched?: boolean
  secondary: string[]
  error?: string
}

export interface TokenUsage {
  input?: number
  output?: number
  total?: number
}

export interface OverlayMeta {
  provider: string
  model: string
  ms?: number
  usage?: TokenUsage
}

export interface HighlightBox {
  x: number
  y: number
  w: number
  h: number
}

export interface RequestTimings {
  captureMs: number
  requestMs: number
  firstTokenMs?: number
  totalMs: number
}

export type CaptureResult =
  | {
      kind: 'choice'
      answers: string[]
      verification?: Verification
      usage?: TokenUsage
      fallback?: boolean
      highlight?: HighlightBox
      timings?: RequestTimings
    }
  | {
      kind: 'text'
      text: string
      usage?: TokenUsage
      streamed?: boolean
      fallback?: boolean
      timings?: RequestTimings
    }
  | { kind: 'none'; reason: string; timings?: RequestTimings }

export const captureAndAnswer = (
  preset: string,
  baseUrl: string,
  model: string,
  extraJson: string,
  answerType: 'choice' | 'text' = 'choice',
  paraphrase = false,
  crop = false,
  language: AnswerLanguage = 'auto',
  level: AnswerLevel = 'normal',
  mode: 'exam' | 'free' = 'exam',
  freeInstruction = '',
  consensus = false,
  verifyModel = '',
  fallbackModel = '',
  fallbackProfilePreset = '',
  fallbackProfileBaseUrl = '',
  fallbackProfileModel = '',
  localOnly = false,
  prepareOverlay = false,
  stream = false,
  textPosition: OverlayPosition = 'bottom-right',
  highlight = false,
  predictive = false,
  meetingPolicy = '',
  devOverrides: DevOverrides | null = null,
) =>
  invoke<CaptureResult>('capture_and_answer', {
    preset,
    baseUrl,
    model,
    extraJson,
    answerType,
    paraphrase,
    crop,
    language,
    level,
    mode,
    freeInstruction,
    consensus,
    verifyModel,
    fallbackModel,
    fallbackProfilePreset,
    fallbackProfileBaseUrl,
    fallbackProfileModel,
    localOnly,
    prepareOverlay,
    stream,
    textPosition,
    highlight,
    predictive,
    meetingPolicy,
    devOverrides,
  })
export const showOverlay = (
  answer: string,
  style: 'badge' | 'flash' | 'text',
  durationMs: number,
  verification?: Verification,
  position?: OverlayPosition,
  freshCursor = false,
  highlight?: HighlightBox,
  meta?: OverlayMeta,
) =>
  invoke<void>('show_overlay', {
    answer,
    style,
    durationMs,
    verification: verification ?? null,
    position: position ?? null,
    freshCursor,
    highlight: highlight ?? null,
    meta: meta ?? null,
  })
export const overlayReady = () => invoke<void>('overlay_ready')
export const streamDone = (id: number, durationMs: number) =>
  invoke<void>('stream_done', { id, durationMs })
export const hideOverlay = () => invoke<void>('hide_overlay')
export const hideMain = () => invoke<void>('hide_main')
export type MeetingPolicy = 'both' | 'window' | 'process'

export interface MeetingSignals {
  process: boolean
  share: boolean
  window: boolean
}

export const meetingActive = (policy: MeetingPolicy = 'both') =>
  invoke<boolean>('meeting_active', { policy })
export const meetingSignals = () => invoke<MeetingSignals>('meeting_signals')
export const blinkAnswer = (answer: string, key: string) => invoke<void>('blink_answer', { answer, key })
export const blinkBrightness = (answer: string) => invoke<void>('blink_brightness', { answer })
export const setAutostart = (enabled: boolean) => invoke<void>('set_autostart', { enabled })
export const getAutostart = () => invoke<boolean>('get_autostart')
export const setGuard = (enabled: boolean) => invoke<void>('set_guard', { enabled })
export const repairGuard = () => invoke<void>('repair_guard')
export const guardEnabled = () => invoke<boolean>('guard_enabled')

export interface UpdateInfo {
  version: string
  notes: string | null
}

export interface UpdatePreflight {
  available: boolean
  version: string | null
  requiredBytes: number
  freeBytes: number | null
  enough: boolean
}

export interface UpdateProgress {
  downloaded: number
  total: number | null
}

export const checkUpdate = () => invoke<UpdateInfo | null>('check_update')
export const preflightUpdate = () => invoke<UpdatePreflight>('preflight_update')
export const installUpdate = () => invoke<void>('install_update')
export const cleanupUpdateFiles = () =>
  invoke<{ removed: number; bytes: number }>('cleanup_update_files')
export const onUpdateProgress = (handler: (progress: UpdateProgress) => void) =>
  listenEvent<UpdateProgress>('update-progress', (event) => handler(event.payload))

export interface ProtectionStatus {
  elevated: boolean
  adminPath: boolean
  adminCopy: boolean
  programDirLocked: boolean | null
  guardRunning: boolean
  adminTasks: boolean
  guardTasks: boolean
  programMarker: boolean
  adminPrepareFailed: boolean
  serviceInstalled: boolean
  serviceRunning: boolean
}

export const protectionStatus = () => invoke<ProtectionStatus>('protection_status')
export type DefenderAddResult = 'added' | 'alreadyAdded' | 'cancelled'

export interface DefenderExclusionStatus {
  available: boolean
  complete: boolean
  pathsPresent: number
  pathsTotal: number
  processesPresent: number
  processesTotal: number
}

export const addDefenderExclusion = () =>
  invoke<DefenderAddResult>('add_defender_exclusion')
export const defenderExclusionStatus = () =>
  invoke<DefenderExclusionStatus>('defender_exclusion_status')
export const setAdminMode = (enabled: boolean) => invoke<void>('set_admin_mode', { enabled })
export const repairProtection = () => invoke<void>('repair_protection')
export const takeRepairPending = () => invoke<boolean>('take_repair_pending')
