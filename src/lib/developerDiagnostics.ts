export interface DiagnosticsRuntimeStatus {
  keyboardHook: boolean
  mouseHook: boolean
  trayVisible: boolean
}

export interface DiagnosticsCaptureProtection {
  main: number
  overlay: number | null
}

export interface DiagnosticsProtectionStatus {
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

export interface DiagnosticsDefenderStatus {
  available: boolean
  complete: boolean
  pathsPresent: number
  pathsTotal: number
  processesPresent: number
  processesTotal: number
}

export interface DiagnosticsMeetingSignals {
  process: boolean
  share: boolean
  window: boolean
}

export interface DiagnosticsRuntimeFlags {
  overlayCreated: boolean
  overlayReady: boolean
  captureInFlight: boolean
  preCaptureCached: boolean
  contentProtection: boolean
  cueAirEnabled: boolean
}

export interface DiagnosticsTimings {
  captureMs: number
  requestMs: number
  firstTokenMs?: number
  totalMs: number
}

export interface DiagnosticsUsage {
  input?: number
  output?: number
  total?: number
}

export interface DiagnosticsCueAir {
  enabled: boolean
  lan: boolean
  port: string
}

export interface DiagnosticsLastRequest {
  at: number
  ms: number
  kind: 'choice' | 'text' | 'none' | 'error'
  provider: string
  model: string
  fallback: boolean
  timings?: DiagnosticsTimings
  usage?: DiagnosticsUsage
  error?: string
}

export interface DiagnosticsStorage {
  history: { count: number; bytes: number }
  errors: { count: number; bytes: number }
  capabilities: { count: number; latestCheckedAt: number | null }
}

export interface LastRequestMetadataSource {
  at: number
  ms: number
  kind: string
  provider: string
  model: string
  fallback?: boolean
  timings?: DiagnosticsTimings
  usage?: DiagnosticsUsage
  error?: string
}

export interface DiagnosticsInput {
  app: {
    version: string
    uiLanguage: string
    theme: string
    accent: string
    tauri: boolean
    userAgent: string
  }
  runtime: {
    status: DiagnosticsRuntimeStatus | null
    shortcutInstalled: boolean | null
    captureProtection: DiagnosticsCaptureProtection | null
    guardEnabled: boolean | null
    protection: DiagnosticsProtectionStatus | null
    defender: DiagnosticsDefenderStatus | null
    meeting: DiagnosticsMeetingSignals | null
    autostart: boolean | null
    diagnostics: DiagnosticsRuntimeFlags | null
  }
  provider: {
    preset: string
    baseUrl: string
    model: string
    answerType: 'choice' | 'text'
    streaming: boolean
    paraphrase: boolean
    consensus: boolean
    verifyModel: string
    fallbackModel: string
    fallbackProfile: { preset: string; baseUrl: string; model: string }
    localOnly: boolean
    keySaved: boolean
  }
  cueAir: DiagnosticsCueAir
  lastRequest: DiagnosticsLastRequest | null
  storage: DiagnosticsStorage
  updates: { autoCheck: boolean }
}

export interface DeveloperDiagnostics extends DiagnosticsInput {
  generatedAt: string
}

type Obj = Record<string, unknown>

function obj(value: unknown): Obj {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Obj)
    : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function count(value: unknown): number {
  const n = finite(value)
  return n === null ? 0 : Math.max(0, Math.trunc(n))
}

function boolOrNull(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

export function sanitizeBaseUrl(raw: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return ''
  try {
    const url = new URL(raw.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
    if (!url.host) return ''
    return `${url.protocol}//${url.host}${url.pathname}`
  } catch {
    return ''
  }
}

export function cueAirPort(url: string): string {
  if (typeof url !== 'string' || !url.trim()) return ''
  try {
    return new URL(url).port
  } catch {
    return ''
  }
}

export function cueAirSummary(
  info: { enabled: boolean; lan: boolean; url: string } | null | undefined,
): DiagnosticsCueAir {
  if (!info || typeof info !== 'object') return { enabled: false, lan: false, port: '' }
  return {
    enabled: info.enabled === true,
    lan: info.lan === true,
    port: cueAirPort(typeof info.url === 'string' ? info.url : ''),
  }
}

function cleanTimings(value: unknown): DiagnosticsTimings | null {
  const timings = obj(value)
  const captureMs = finite(timings.captureMs)
  const requestMs = finite(timings.requestMs)
  const totalMs = finite(timings.totalMs)
  if (captureMs === null || requestMs === null || totalMs === null) return null
  const out: DiagnosticsTimings = { captureMs, requestMs, totalMs }
  const firstTokenMs = finite(timings.firstTokenMs)
  if (firstTokenMs !== null) out.firstTokenMs = firstTokenMs
  return out
}

function cleanUsage(value: unknown): DiagnosticsUsage | null {
  const usage = obj(value)
  const out: DiagnosticsUsage = {}
  const input = finite(usage.input)
  const output = finite(usage.output)
  const total = finite(usage.total)
  if (input !== null) out.input = input
  if (output !== null) out.output = output
  if (total !== null) out.total = total
  return Object.keys(out).length > 0 ? out : null
}

export function lastRequestMetadata(
  value: LastRequestMetadataSource | null | undefined,
): DiagnosticsLastRequest | null {
  if (!value || typeof value !== 'object') return null
  const record = value as unknown as Obj
  const kind =
    record.kind === 'choice' ||
    record.kind === 'text' ||
    record.kind === 'none' ||
    record.kind === 'error'
      ? record.kind
      : 'error'
  const out: DiagnosticsLastRequest = {
    at: finite(record.at) ?? 0,
    ms: finite(record.ms) ?? 0,
    kind,
    provider: text(record.provider),
    model: text(record.model),
    fallback: record.fallback === true,
  }
  const timings = cleanTimings(record.timings)
  if (timings) out.timings = timings
  const usage = cleanUsage(record.usage)
  if (usage) out.usage = usage
  if (typeof record.error === 'string' && record.error) out.error = record.error
  return out
}

function jsonByteLength(value: unknown): number {
  let serialized: string
  try {
    serialized = JSON.stringify(value) ?? ''
  } catch {
    return 0
  }
  if (!serialized) return 0
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(serialized).length
  return serialized.length
}

export function summarizeStorage(input: {
  history: readonly unknown[]
  errors: readonly unknown[]
  capabilities: Record<string, { checkedAt: number }>
}): DiagnosticsStorage {
  const history = Array.isArray(input.history) ? input.history : []
  const errors = Array.isArray(input.errors) ? input.errors : []
  const capabilities = obj(input.capabilities)
  let capabilityCount = 0
  let latestCheckedAt: number | null = null
  for (const item of Object.values(capabilities)) {
    if (!item || typeof item !== 'object') continue
    capabilityCount++
    const checkedAt = finite(obj(item).checkedAt)
    if (checkedAt !== null) {
      latestCheckedAt =
        latestCheckedAt === null ? checkedAt : Math.max(latestCheckedAt, checkedAt)
    }
  }
  return {
    history: {
      count: history.length,
      bytes: history.length ? jsonByteLength(history) : 0,
    },
    errors: {
      count: errors.length,
      bytes: errors.length ? jsonByteLength(errors) : 0,
    },
    capabilities: { count: capabilityCount, latestCheckedAt },
  }
}

function cleanRuntimeStatus(value: unknown): DiagnosticsRuntimeStatus | null {
  if (!value || typeof value !== 'object') return null
  const record = obj(value)
  return {
    keyboardHook: record.keyboardHook === true,
    mouseHook: record.mouseHook === true,
    trayVisible: record.trayVisible === true,
  }
}

function cleanCaptureProtection(value: unknown): DiagnosticsCaptureProtection | null {
  if (!value || typeof value !== 'object') return null
  const record = obj(value)
  return {
    main: finite(record.main) ?? 0,
    overlay: finite(record.overlay),
  }
}

function cleanProtection(value: unknown): DiagnosticsProtectionStatus | null {
  if (!value || typeof value !== 'object') return null
  const record = obj(value)
  return {
    elevated: record.elevated === true,
    adminPath: record.adminPath === true,
    adminCopy: record.adminCopy === true,
    programDirLocked: boolOrNull(record.programDirLocked),
    guardRunning: record.guardRunning === true,
    adminTasks: record.adminTasks === true,
    guardTasks: record.guardTasks === true,
    programMarker: record.programMarker === true,
    adminPrepareFailed: record.adminPrepareFailed === true,
    serviceInstalled: record.serviceInstalled === true,
    serviceRunning: record.serviceRunning === true,
  }
}

function cleanDefender(value: unknown): DiagnosticsDefenderStatus | null {
  if (!value || typeof value !== 'object') return null
  const record = obj(value)
  return {
    available: record.available === true,
    complete: record.complete === true,
    pathsPresent: count(record.pathsPresent),
    pathsTotal: count(record.pathsTotal),
    processesPresent: count(record.processesPresent),
    processesTotal: count(record.processesTotal),
  }
}

function cleanMeeting(value: unknown): DiagnosticsMeetingSignals | null {
  if (!value || typeof value !== 'object') return null
  const record = obj(value)
  return {
    process: record.process === true,
    share: record.share === true,
    window: record.window === true,
  }
}

function cleanRuntimeFlags(value: unknown): DiagnosticsRuntimeFlags | null {
  if (!value || typeof value !== 'object') return null
  const record = obj(value)
  return {
    overlayCreated: record.overlayCreated === true,
    overlayReady: record.overlayReady === true,
    captureInFlight: record.captureInFlight === true,
    preCaptureCached: record.preCaptureCached === true,
    contentProtection: record.contentProtection === true,
    cueAirEnabled: record.cueAirEnabled === true,
  }
}

function cleanStorage(value: unknown): DiagnosticsStorage {
  const storage = obj(value)
  const history = obj(storage.history)
  const errors = obj(storage.errors)
  const capabilities = obj(storage.capabilities)
  return {
    history: { count: count(history.count), bytes: count(history.bytes) },
    errors: { count: count(errors.count), bytes: count(errors.bytes) },
    capabilities: {
      count: count(capabilities.count),
      latestCheckedAt: finite(capabilities.latestCheckedAt),
    },
  }
}

function isoTimestamp(ms: number): string {
  if (!Number.isFinite(ms)) return ''
  const date = new Date(ms)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

export function buildDeveloperDiagnostics(
  input: DiagnosticsInput,
  now: number = Date.now(),
): DeveloperDiagnostics {
  const app = obj(input.app)
  const runtime = obj(input.runtime)
  const provider = obj(input.provider)
  const fallback = obj(provider.fallbackProfile)
  const cueAir = obj(input.cueAir)
  const storage = obj(input.storage)
  const updates = obj(input.updates)
  return {
    generatedAt: isoTimestamp(now),
    app: {
      version: text(app.version),
      uiLanguage: text(app.uiLanguage),
      theme: text(app.theme),
      accent: text(app.accent),
      tauri: app.tauri === true,
      userAgent: text(app.userAgent),
    },
    runtime: {
      status: cleanRuntimeStatus(runtime.status),
      shortcutInstalled: boolOrNull(runtime.shortcutInstalled),
      captureProtection: cleanCaptureProtection(runtime.captureProtection),
      guardEnabled: boolOrNull(runtime.guardEnabled),
      protection: cleanProtection(runtime.protection),
      defender: cleanDefender(runtime.defender),
      meeting: cleanMeeting(runtime.meeting),
      autostart: boolOrNull(runtime.autostart),
      diagnostics: cleanRuntimeFlags(runtime.diagnostics),
    },
    provider: {
      preset: text(provider.preset),
      baseUrl: sanitizeBaseUrl(text(provider.baseUrl)),
      model: text(provider.model),
      answerType: provider.answerType === 'text' ? 'text' : 'choice',
      streaming: provider.streaming === true,
      paraphrase: provider.paraphrase === true,
      consensus: provider.consensus === true,
      verifyModel: text(provider.verifyModel),
      fallbackModel: text(provider.fallbackModel),
      fallbackProfile: {
        preset: text(fallback.preset),
        baseUrl: sanitizeBaseUrl(text(fallback.baseUrl)),
        model: text(fallback.model),
      },
      localOnly: provider.localOnly === true,
      keySaved: provider.keySaved === true,
    },
    cueAir: {
      enabled: cueAir.enabled === true,
      lan: cueAir.lan === true,
      port: text(cueAir.port),
    },
    lastRequest: lastRequestMetadata(input.lastRequest),
    storage: cleanStorage(storage),
    updates: { autoCheck: updates.autoCheck === true },
  }
}

export function diagnosticsToText(snapshot: DeveloperDiagnostics): string {
  return JSON.stringify(snapshot, null, 2)
}
