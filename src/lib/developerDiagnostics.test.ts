import { describe, expect, it } from 'vitest'
import {
  buildDeveloperDiagnostics,
  cueAirPort,
  cueAirSummary,
  diagnosticsToText,
  lastRequestMetadata,
  sanitizeBaseUrl,
  summarizeStorage,
  type DiagnosticsInput,
} from './developerDiagnostics'

const FIXED_NOW = Date.UTC(2027, 0, 1, 12, 0, 0)

describe('sanitizeBaseUrl', () => {
  it('keeps only protocol, host, and path', () => {
    expect(
      sanitizeBaseUrl('https://user:pass@api.example.com:8443/v1/chat?key=QUERY#HASH'),
    ).toBe('https://api.example.com:8443/v1/chat')
    expect(sanitizeBaseUrl('http://127.0.0.1:11434/v1/')).toBe('http://127.0.0.1:11434/v1/')
    expect(sanitizeBaseUrl('https://example.com')).toBe('https://example.com/')
    expect(sanitizeBaseUrl('http://[::1]:11434/v1?token=x')).toBe('http://[::1]:11434/v1')
  })

  it('returns an empty string for invalid or non-http urls', () => {
    expect(sanitizeBaseUrl('')).toBe('')
    expect(sanitizeBaseUrl('   ')).toBe('')
    expect(sanitizeBaseUrl('not a url')).toBe('')
    expect(sanitizeBaseUrl('https://')).toBe('')
    expect(sanitizeBaseUrl('javascript:alert(1)')).toBe('')
    expect(sanitizeBaseUrl('ftp://example.com/file')).toBe('')
  })
})

describe('cueAirPort and cueAirSummary', () => {
  it('parses the port locally from the Cue Air URL', () => {
    expect(cueAirPort('http://192.168.0.5:8123/air?token=SECRET')).toBe('8123')
    expect(cueAirPort('http://192.168.0.5/air')).toBe('')
    expect(cueAirPort('not a url')).toBe('')
    expect(cueAirPort('')).toBe('')
  })

  it('keeps only enabled, lan, and port', () => {
    const raw = {
      enabled: true,
      lan: true,
      url: 'http://192.168.0.5:8123/air?token=TOKEN_SENTINEL',
      qrSvg: '<svg>SVG_SENTINEL</svg>',
      error: 'ERROR_SENTINEL',
      token: 'TOKEN_SENTINEL',
    }
    const summary = cueAirSummary(raw)
    expect(summary).toEqual({ enabled: true, lan: true, port: '8123' })
    expect(JSON.stringify(summary)).not.toContain('SENTINEL')
    expect(cueAirSummary(null)).toEqual({ enabled: false, lan: false, port: '' })
  })
})

describe('summarizeStorage', () => {
  it('returns only counts, sizes, and the latest capability date', () => {
    const history = [
      { ts: 1, answers: ['ANSWER_SENTINEL'], text: 'TEXT_SENTINEL' },
      { ts: 2, answers: ['OTHER'] },
    ]
    const errors = [{ ts: 1, code: 'config' }]
    const capabilities = {
      'custom|https://api.example.com/v1?key=CAP_QUERY_SENTINEL|model': {
        vision: true,
        checkedAt: 100,
      },
      'custom|https://api.example.com/v1?key=OTHER|model2': {
        vision: false,
        checkedAt: 250,
      },
    }
    const summary = summarizeStorage({ history, errors, capabilities })
    expect(summary.history).toEqual({
      count: 2,
      bytes: new TextEncoder().encode(JSON.stringify(history)).length,
    })
    expect(summary.errors).toEqual({
      count: 1,
      bytes: new TextEncoder().encode(JSON.stringify(errors)).length,
    })
    expect(summary.capabilities).toEqual({ count: 2, latestCheckedAt: 250 })
    const json = JSON.stringify(summary)
    expect(json).not.toContain('SENTINEL')
    expect(json).not.toContain('CAP_QUERY')
    expect(json).not.toContain('ANSWER')
  })

  it('handles empty storage', () => {
    expect(summarizeStorage({ history: [], errors: [], capabilities: {} })).toEqual({
      history: { count: 0, bytes: 0 },
      errors: { count: 0, bytes: 0 },
      capabilities: { count: 0, latestCheckedAt: null },
    })
  })
})

describe('lastRequestMetadata', () => {
  it('keeps only allowlisted request metadata', () => {
    const raw = {
      at: 1234,
      ms: 567,
      kind: 'choice',
      provider: 'custom',
      model: 'vision-model',
      fallback: true,
      timings: { captureMs: 10, requestMs: 500, firstTokenMs: 100, totalMs: 520 },
      usage: { input: 10, output: 5, total: 15 },
      error: 'timeout',
      verification: { matched: true, secondary: ['SECONDARY_SENTINEL'] },
      answers: ['ANSWER_SENTINEL'],
      text: 'ANSWER_SENTINEL',
      secondary: ['SECONDARY_SENTINEL'],
    }
    const safe = lastRequestMetadata(raw)
    expect(safe).toEqual({
      at: 1234,
      ms: 567,
      kind: 'choice',
      provider: 'custom',
      model: 'vision-model',
      fallback: true,
      timings: { captureMs: 10, requestMs: 500, firstTokenMs: 100, totalMs: 520 },
      usage: { input: 10, output: 5, total: 15 },
      error: 'timeout',
    })
    expect(JSON.stringify(safe)).not.toContain('SENTINEL')
    expect(lastRequestMetadata(null)).toBeNull()
  })
})

const baseInput = (): DiagnosticsInput => ({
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
    baseUrl: 'https://user:pass@api.example.com:8443/v1?key=QUERY_SENTINEL#HASH_SENTINEL',
    model: 'vision-model',
    answerType: 'text',
    streaming: true,
    paraphrase: false,
    consensus: true,
    verifyModel: 'verify-model',
    fallbackModel: 'fallback-model',
    fallbackProfile: {
      preset: 'custom',
      baseUrl: 'https://user:pass@fallback.example.com/v2?token=FB_QUERY#HASH',
      model: 'fallback-profile-model',
    },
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
    history: { count: 2, bytes: 120 },
    errors: { count: 1, bytes: 30 },
    capabilities: { count: 3, latestCheckedAt: 500 },
  },
  updates: { autoCheck: true },
})

describe('buildDeveloperDiagnostics', () => {
  it('builds a sanitized allowlisted snapshot', () => {
    const input = baseInput() as DiagnosticsInput & Record<string, unknown>
    const app = input.app as typeof input.app & Record<string, unknown>
    app.token = 'APP_TOKEN_SENTINEL'
    const provider = input.provider as typeof input.provider & Record<string, unknown>
    provider.extraJson = '{"apiKey":"EXTRAJSON_SENTINEL"}'
    provider.apiKey = 'KEY_SENTINEL'
    const fallback = provider.fallbackProfile as typeof provider.fallbackProfile &
      Record<string, unknown>
    fallback.headers = 'FALLBACK_HEADER_SENTINEL'
    const cue = input.cueAir as typeof input.cueAir & Record<string, unknown>
    cue.url = 'http://192.168.0.5:8123/air?token=CUE_TOKEN_SENTINEL'
    cue.qrSvg = '<svg>QR_SENTINEL</svg>'
    cue.error = 'CUE_ERROR_SENTINEL'
    const last = input.lastRequest as typeof input.lastRequest & Record<string, unknown>
    last.verification = { matched: true, secondary: ['SECONDARY_SENTINEL'] }
    last.answers = ['ANSWER_SENTINEL']
    last.secondary = ['SECONDARY_SENTINEL']
    const storage = input.storage as typeof input.storage & Record<string, unknown>
    storage.answers = ['ANSWER_SENTINEL']
    storage.capabilityKeys = ['CAP_KEY_SENTINEL']
    const runtime = input.runtime as typeof input.runtime & Record<string, unknown>
    runtime.rawSecret = 'RUNTIME_SENTINEL'

    const snapshot = buildDeveloperDiagnostics(input, FIXED_NOW)

    expect(snapshot.generatedAt).toBe('2027-01-01T12:00:00.000Z')
    expect(snapshot.app).toEqual({
      version: '1.2.3',
      uiLanguage: 'ko',
      theme: 'dark',
      accent: 'blue',
      tauri: true,
      userAgent: 'CueAgent/1.0',
    })
    expect(snapshot.provider).toEqual({
      preset: 'custom',
      baseUrl: 'https://api.example.com:8443/v1',
      model: 'vision-model',
      answerType: 'text',
      streaming: true,
      paraphrase: false,
      consensus: true,
      verifyModel: 'verify-model',
      fallbackModel: 'fallback-model',
      fallbackProfile: {
        preset: 'custom',
        baseUrl: 'https://fallback.example.com/v2',
        model: 'fallback-profile-model',
      },
      localOnly: false,
      keySaved: true,
    })
    expect(snapshot.cueAir).toEqual({ enabled: true, lan: true, port: '8123' })
    expect(snapshot.runtime.status).toEqual({
      keyboardHook: true,
      mouseHook: false,
      trayVisible: true,
    })
    expect(snapshot.runtime.diagnostics).toEqual({
      overlayCreated: false,
      overlayReady: false,
      captureInFlight: true,
      preCaptureCached: false,
      contentProtection: true,
      cueAirEnabled: false,
    })
    expect(snapshot.runtime.protection?.programDirLocked).toBeNull()
    expect(snapshot.lastRequest).toEqual({
      at: 1000,
      ms: 50,
      kind: 'text',
      provider: 'custom',
      model: 'vision-model',
      fallback: false,
      timings: { captureMs: 5, requestMs: 40, totalMs: 45 },
      usage: { input: 2, output: 3, total: 5 },
    })
    expect(snapshot.storage).toEqual({
      history: { count: 2, bytes: 120 },
      errors: { count: 1, bytes: 30 },
      capabilities: { count: 3, latestCheckedAt: 500 },
    })
    expect(snapshot.updates).toEqual({ autoCheck: true })

    const text = diagnosticsToText(snapshot)
    expect(text).toBe(JSON.stringify(snapshot, null, 2))
    for (const sentinel of [
      'QUERY_SENTINEL',
      'HASH_SENTINEL',
      'FB_QUERY',
      'user:pass',
      'EXTRAJSON_SENTINEL',
      'KEY_SENTINEL',
      'FALLBACK_HEADER_SENTINEL',
      'CUE_TOKEN_SENTINEL',
      'QR_SENTINEL',
      'CUE_ERROR_SENTINEL',
      'SECONDARY_SENTINEL',
      'ANSWER_SENTINEL',
      'CAP_KEY_SENTINEL',
      'RUNTIME_SENTINEL',
      'APP_TOKEN_SENTINEL',
      'token',
      'extraJson',
      'verification',
      'secondary',
      'answers',
      'apiKey',
      'headers',
      'qrSvg',
    ]) {
      expect(text).not.toContain(sentinel)
    }
  })

  it('handles missing runtime results and invalid optional values', () => {
    const input = baseInput()
    input.runtime = {
      status: null,
      shortcutInstalled: null,
      captureProtection: null,
      guardEnabled: null,
      protection: null,
      defender: null,
      meeting: null,
      autostart: null,
      diagnostics: null,
    }
    input.lastRequest = null
    input.provider.answerType = 'choice'
    const snapshot = buildDeveloperDiagnostics(input, FIXED_NOW)
    expect(snapshot.runtime).toEqual({
      status: null,
      shortcutInstalled: null,
      captureProtection: null,
      guardEnabled: null,
      protection: null,
      defender: null,
      meeting: null,
      autostart: null,
      diagnostics: null,
    })
    expect(snapshot.lastRequest).toBeNull()
    expect(snapshot.provider.answerType).toBe('choice')
  })
})
