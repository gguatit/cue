import { describe, expect, it } from 'vitest'
import { defaults, mergeSettings, useSettings, type Settings } from '../stores/settings'
import {
  applyPromptsObject,
  applyRawSettingsObject,
  applyRequestSettingsSubset,
  buildDevOverrides,
  buildPreviewArgs,
  containsSecretLikeKeys,
  requestSettingsSnapshot,
  resetPromptSettingsToDefaults,
  resetRequestSettingsToDefaults,
  resetSettingsToDefaults,
  serializePromptSettings,
  serializeRequestSettings,
  serializeSettings,
  type PreviewRequestArgs,
} from './developerSettings'

const customSettings = (patch: Record<string, unknown> = {}): Settings =>
  mergeSettings({
    provider: {
      preset: 'custom',
      baseUrl: 'http://127.0.0.1:11434/v1',
      model: 'local-model',
      extraJson: '{"temperature":0.2}',
      fallbackProfile: {
        preset: 'custom',
        baseUrl: 'http://127.0.0.1:8080/v1',
        model: 'fallback-model',
      },
      streaming: false,
    },
    answer: { language: 'en', level: 'detailed' },
    free: { instruction: 'be brief' },
    privacy: { localOnly: true },
    language: 'ja',
    developer: { enabled: true },
    ...patch,
  })

describe('buildDevOverrides', () => {
  it('returns null when developer mode is disabled', () => {
    expect(buildDevOverrides(mergeSettings({}))).toBeNull()
    const disabled = customSettings({
      developer: {
        enabled: false,
        protocolOverride: 'chat',
        fallbackProtocolOverride: 'anthropic',
        promptOverrides: { choice: 'custom' },
        extraInstruction: 'extra',
      },
    })
    expect(buildDevOverrides(disabled)).toBeNull()
  })

  it('keeps protocol overrides only for custom primary and fallback profiles', () => {
    const custom = customSettings({
      developer: {
        enabled: true,
        protocolOverride: 'responses',
        fallbackProtocolOverride: 'anthropic',
      },
    })
    expect(buildDevOverrides(custom)).toEqual({
      protocolOverride: 'responses',
      fallbackProfileProtocol: 'anthropic',
      promptOverrides: null,
    })

    const builtIn = mergeSettings({
      provider: {
        preset: 'openai',
        fallbackProfile: { preset: 'google', model: 'gemini-2.5-flash' },
      },
      developer: {
        enabled: true,
        protocolOverride: 'responses',
        fallbackProtocolOverride: 'anthropic',
      },
    })
    expect(buildDevOverrides(builtIn)).toEqual({
      protocolOverride: 'auto',
      fallbackProfileProtocol: 'auto',
      promptOverrides: null,
    })

    const onlyFallbackCustom = customSettings({
      provider: {
        preset: 'openai',
        fallbackProfile: {
          preset: 'custom',
          baseUrl: 'http://127.0.0.1:8080/v1',
          model: 'fallback-model',
        },
      },
      developer: {
        enabled: true,
        protocolOverride: 'responses',
        fallbackProtocolOverride: 'google',
      },
    })
    expect(buildDevOverrides(onlyFallbackCustom)).toEqual({
      protocolOverride: 'auto',
      fallbackProfileProtocol: 'google',
      promptOverrides: null,
    })
  })

  it('omits empty and whitespace prompt overrides and maps extraInstruction', () => {
    const s = mergeSettings({
      developer: {
        enabled: true,
        promptOverrides: {
          choice: 'choice prompt',
          choiceHighlight: '   ',
          text: '',
          free: '\n\t',
          paraphrase: 'para prompt',
          repair: 'repair prompt',
        },
        extraInstruction: 'extra instruction',
      },
    })
    expect(buildDevOverrides(s)?.promptOverrides).toEqual({
      choice: 'choice prompt',
      paraphrase: 'para prompt',
      repair: 'repair prompt',
      extraInstruction: 'extra instruction',
    })

    const onlyExtra = mergeSettings({
      developer: { enabled: true, extraInstruction: 'extra instruction' },
    })
    expect(buildDevOverrides(onlyExtra)?.promptOverrides).toEqual({
      extraInstruction: 'extra instruction',
    })

    const onlyWhitespace = mergeSettings({
      developer: {
        enabled: true,
        promptOverrides: { choice: '  ', text: '\n' },
        extraInstruction: '\t  ',
      },
    })
    expect(buildDevOverrides(onlyWhitespace)?.promptOverrides).toBeNull()
  })
})

describe('containsSecretLikeKeys', () => {
  it('detects normalized secret-like keys', () => {
    expect(containsSecretLikeKeys({ 'api-key': 'x' })).toBe(true)
    expect(containsSecretLikeKeys({ 'x-api-key': 'x' })).toBe(true)
    expect(containsSecretLikeKeys({ accessToken: 'x' })).toBe(true)
    expect(containsSecretLikeKeys({ clientSecret: 'x' })).toBe(true)
    expect(containsSecretLikeKeys({ Authorization: 'x' })).toBe(true)
    expect(containsSecretLikeKeys({ headers: {} })).toBe(true)
    expect(containsSecretLikeKeys({ cookie: 'x' })).toBe(true)
    expect(containsSecretLikeKeys({ password: 'x' })).toBe(true)
  })

  it('recurses into nested objects and arrays', () => {
    expect(containsSecretLikeKeys({ nested: [{ ok: 1 }, { deeper: { x_api_key: 'v' } }] })).toBe(true)
    expect(containsSecretLikeKeys([{ nested: { client_secret: 'x' } }])).toBe(true)
    expect(containsSecretLikeKeys({ provider: { fallbackProfile: { token: 'x' } } })).toBe(true)
  })

  it('ignores non-secret keys and string values', () => {
    expect(
      containsSecretLikeKeys({
        provider: { extraJson: '{"Authorization":"Bearer x","apiKey":"y","token":"z"}' },
      }),
    ).toBe(false)
    expect(containsSecretLikeKeys({ model: 'gpt', free: { enabled: true } })).toBe(false)
    expect(containsSecretLikeKeys(null)).toBe(false)
    expect(containsSecretLikeKeys('apiKey')).toBe(false)
    expect(containsSecretLikeKeys([1, 'token'])).toBe(false)
  })
})

describe('applyRawSettingsObject', () => {
  it('rejects non-object JSON', () => {
    const current = mergeSettings({})
    for (const bad of [null, [], 'x', 1, true]) {
      expect(applyRawSettingsObject(bad, current)).toEqual({ ok: false, error: 'object' })
    }
  })

  it('rejects secret-like keys anywhere in the object', () => {
    const current = mergeSettings({})
    expect(applyRawSettingsObject({ apiKey: 'x' }, current)).toEqual({ ok: false, error: 'secret' })
    expect(applyRawSettingsObject({ provider: { headers: {} } }, current)).toEqual({
      ok: false,
      error: 'secret',
    })
    expect(
      applyRawSettingsObject({ developer: { rawLog: { enabled: true } }, list: [{ token: 'x' }] }, current),
    ).toEqual({ ok: false, error: 'secret' })
  })

  it('normalizes full objects with mergeSettings and preserves current onboarded when omitted', () => {
    const current = mergeSettings({
      onboarded: true,
      language: 'en',
      developer: { enabled: true },
    })
    const applied = applyRawSettingsObject(
      {
        language: 'ja',
        developer: { enabled: true, rawLog: { maxEntries: 200 } },
      },
      current,
    )
    expect(applied.ok).toBe(true)
    if (!applied.ok) return
    expect(applied.next.onboarded).toBe(true)
    expect(applied.next.language).toBe('ja')
    expect(applied.next.developer.enabled).toBe(true)
    expect(applied.next.developer.rawLog.maxEntries).toBe(100)
    expect(applied.next.provider).toEqual(defaults.provider)

    const explicit = applyRawSettingsObject({ onboarded: false }, current)
    expect(explicit.ok).toBe(true)
    if (explicit.ok) expect(explicit.next.onboarded).toBe(false)

    const nullOnboarded = applyRawSettingsObject({ onboarded: null }, current)
    expect(nullOnboarded.ok).toBe(true)
    if (nullOnboarded.ok) expect(nullOnboarded.next.onboarded).toBe(true)
  })

  it('does not inspect string values such as provider.extraJson for secret keys', () => {
    const current = mergeSettings({})
    const extraJson = '{"Authorization":"Bearer secret","apiKey":"x"}'
    const applied = applyRawSettingsObject(
      {
        provider: {
          preset: 'custom',
          baseUrl: 'http://127.0.0.1:11434/v1',
          extraJson,
        },
      },
      current,
    )
    expect(applied).toEqual({
      ok: true,
      next: mergeSettings({
        provider: {
          preset: 'custom',
          baseUrl: 'http://127.0.0.1:11434/v1',
          extraJson,
        },
      }),
    })
  })
})

describe('applyRequestSettingsSubset', () => {
  it('rejects non-objects, unknown keys, secret keys, and non-object sections', () => {
    const current = customSettings()
    for (const bad of [null, [], 'x', 1, true]) {
      expect(applyRequestSettingsSubset(current, bad)).toEqual({ ok: false, error: 'object' })
    }
    expect(applyRequestSettingsSubset(current, { language: 'en' })).toEqual({
      ok: false,
      error: 'unknown',
    })
    expect(applyRequestSettingsSubset(current, { developer: { enabled: false } })).toEqual({
      ok: false,
      error: 'unknown',
    })
    expect(applyRequestSettingsSubset(current, { token: 'x' })).toEqual({
      ok: false,
      error: 'secret',
    })
    expect(applyRequestSettingsSubset(current, { provider: { headers: [] } })).toEqual({
      ok: false,
      error: 'secret',
    })
    expect(applyRequestSettingsSubset(current, { provider: 'custom' })).toEqual({
      ok: false,
      error: 'object',
    })
    expect(applyRequestSettingsSubset(current, { answer: [] })).toEqual({
      ok: false,
      error: 'object',
    })
    expect(applyRequestSettingsSubset(current, { free: null })).toEqual({
      ok: false,
      error: 'object',
    })
    expect(applyRequestSettingsSubset(current, { privacy: true })).toEqual({
      ok: false,
      error: 'object',
    })
    expect(
      applyRequestSettingsSubset(current, { provider: { fallbackProfile: 'custom' } }),
    ).toEqual({ ok: false, error: 'object' })
  })

  it('field-merges a partial provider while preserving siblings and other sections', () => {
    const current = customSettings()
    const result = applyRequestSettingsSubset(current, { provider: { model: 'next-model' } })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.next.provider).toEqual({ ...current.provider, model: 'next-model' })
    expect(result.next.provider.preset).toBe('custom')
    expect(result.next.provider.baseUrl).toBe('http://127.0.0.1:11434/v1')
    expect(result.next.provider.extraJson).toBe('{"temperature":0.2}')
    expect(result.next.provider.fallbackProfile).toEqual(current.provider.fallbackProfile)
    expect(result.next.answer).toEqual(current.answer)
    expect(result.next.free).toEqual(current.free)
    expect(result.next.privacy).toEqual(current.privacy)
    expect(result.next.language).toBe('ja')
    expect(result.next.developer).toEqual(current.developer)
  })

  it('field-merges fallbackProfile and each section then normalizes with mergeSettings', () => {
    const current = customSettings()
    const result = applyRequestSettingsSubset(current, {
      provider: { fallbackProfile: { model: 'fallback-2' } },
      answer: { level: 'concise' },
      free: { instruction: 'new instruction' },
      privacy: { crop: true },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.next.provider.fallbackProfile).toEqual({
      preset: 'custom',
      baseUrl: 'http://127.0.0.1:8080/v1',
      model: 'fallback-2',
    })
    expect(result.next.answer).toEqual({ language: 'en', level: 'concise', showUsage: true })
    expect(result.next.free).toEqual({
      enabled: false,
      button: 'right',
      instruction: 'new instruction',
    })
    expect(result.next.privacy).toEqual({ crop: true, localOnly: true })
    expect(result.next.language).toBe('ja')
    expect(result.next.developer.enabled).toBe(true)
  })

  it('normalizes invalid values and pins built-in preset endpoints through mergeSettings', () => {
    const current = customSettings()
    const result = applyRequestSettingsSubset(current, {
      provider: { preset: 'openai', baseUrl: 'https://evil.example/v1' },
      answer: { language: 'fr' },
      privacy: { localOnly: 'yes' },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.next.provider.preset).toBe('openai')
    expect(result.next.provider.baseUrl).toBe('https://api.openai.com/v1')
    expect(result.next.answer.language).toBe('auto')
    expect(result.next.privacy.localOnly).toBe(false)
  })
})

describe('settings serialization', () => {
  it('serializes full settings with a fixed order and round-trips', () => {
    const current = customSettings({
      developer: {
        enabled: true,
        protocolOverride: 'google',
        rawLog: { enabled: true, maxEntries: 60 },
        promptOverrides: { text: 'custom text' },
        extraInstruction: 'extra',
      },
      onboarded: true,
    })
    const text = serializeSettings(current)
    expect(text.endsWith('\n')).toBe(false)
    expect(text).toBe(JSON.stringify(JSON.parse(text), null, 2))
    const parsed = JSON.parse(text)
    expect(Object.keys(parsed)).toEqual(Object.keys(defaults))
    expect(Object.keys(parsed.developer)).toEqual(Object.keys(defaults.developer))
    expect(Object.keys(parsed.developer.rawLog)).toEqual(Object.keys(defaults.developer.rawLog))
    expect(Object.keys(parsed.developer.promptOverrides)).toEqual(
      Object.keys(defaults.developer.promptOverrides),
    )
    expect(Object.keys(parsed.provider)).toEqual(Object.keys(defaults.provider))
    expect(Object.keys(parsed.provider.fallbackProfile)).toEqual(
      Object.keys(defaults.provider.fallbackProfile),
    )
    expect(mergeSettings(JSON.parse(text))).toEqual(mergeSettings(current))
  })

  it('strips store actions when serializing the live state', () => {
    const state = useSettings.getState()
    const parsed = JSON.parse(serializeSettings(state))
    expect('setProvider' in parsed).toBe(false)
    expect('setDeveloper' in parsed).toBe(false)
    expect('setDeveloperRawLog' in parsed).toBe(false)
    expect('setDeveloperPromptOverrides' in parsed).toBe(false)
    expect(Object.keys(parsed)).toEqual(Object.keys(defaults))
  })

  it('serializes only the request subset in a fixed order and round-trips', () => {
    const current = customSettings()
    const snapshot = requestSettingsSnapshot(useSettings.getState())
    expect(Object.keys(snapshot)).toEqual(['provider', 'answer', 'free', 'privacy'])
    expect('setProvider' in snapshot).toBe(false)
    expect(snapshot.provider).toEqual(useSettings.getState().provider)
    expect(snapshot.provider).not.toBe(useSettings.getState().provider)
    expect(snapshot.answer).not.toBe(useSettings.getState().answer)
    expect(snapshot.free).not.toBe(useSettings.getState().free)
    expect(snapshot.privacy).not.toBe(useSettings.getState().privacy)

    const text = serializeRequestSettings(current)
    expect(text.endsWith('\n')).toBe(false)
    const parsed = JSON.parse(text)
    expect(Object.keys(parsed)).toEqual(['provider', 'answer', 'free', 'privacy'])
    expect(Object.keys(parsed.provider)).toEqual(Object.keys(defaults.provider))
    expect(Object.keys(parsed.provider.fallbackProfile)).toEqual(
      Object.keys(defaults.provider.fallbackProfile),
    )
    expect(applyRequestSettingsSubset(current, parsed)).toEqual({
      ok: true,
      next: mergeSettings(current),
    })
  })
})

describe('resetSettingsToDefaults', () => {
  it('resets to defaults but keeps onboarding complete and current admin flag', () => {
    const current = mergeSettings({
      onboarded: false,
      stealth: { admin: true, guard: true, contentProtection: false },
      developer: { enabled: true, rawLog: { enabled: true, maxEntries: 70 } },
      provider: {
        preset: 'custom',
        baseUrl: 'http://127.0.0.1:11434/v1',
        model: 'x',
      },
      privacy: { localOnly: true },
      experimental: { enabled: true, cueAir: true },
    })
    const reset = resetSettingsToDefaults(current)
    expect(reset.onboarded).toBe(true)
    expect(reset.stealth.admin).toBe(true)
    expect(reset.stealth).toEqual({ ...defaults.stealth, admin: true })
    expect(reset.developer).toEqual(defaults.developer)
    expect(reset.provider).toEqual(defaults.provider)
    expect(reset.privacy).toEqual(defaults.privacy)
    expect(reset.experimental).toEqual(defaults.experimental)
    expect(reset.shortcut).toEqual(defaults.shortcut)
    expect(reset.onboarded).toBe(true)
    expect(current.stealth.admin).toBe(true)

    const nonAdmin = resetSettingsToDefaults(mergeSettings({}))
    expect(nonAdmin.onboarded).toBe(true)
    expect(nonAdmin.stealth.admin).toBe(false)
    expect(nonAdmin.developer.enabled).toBe(false)
  })
})

describe('buildPreviewArgs', () => {
  const previewBase = (): Settings =>
    mergeSettings({
      provider: {
        preset: 'custom',
        baseUrl: 'http://127.0.0.1:11434/v1',
        model: 'local-model',
        extraJson: '{"temperature":0.2}',
        answerType: 'text',
        paraphrase: false,
        streaming: true,
      },
      answer: { language: 'ko', level: 'concise' },
      free: { instruction: 'explain' },
      privacy: { localOnly: true },
      experimental: { enabled: true, highlight: true, provenance: false, clipboardOnly: false },
      developer: { enabled: true, protocolOverride: 'chat' },
    })

  it('builds choice preview args with highlight and no streaming', () => {
    const args: PreviewRequestArgs = buildPreviewArgs(previewBase(), 'choice')
    expect(args).toEqual({
      preset: 'custom',
      baseUrl: 'http://127.0.0.1:11434/v1',
      model: 'local-model',
      extraJson: '{"temperature":0.2}',
      answerType: 'choice',
      mode: 'exam',
      stream: false,
      paraphrase: false,
      highlight: true,
      language: 'ko',
      level: 'concise',
      freeInstruction: 'explain',
      protocolOverride: 'chat',
      promptOverrides: null,
      localOnly: true,
    })
  })

  it('builds text preview args with dev overrides and streaming', () => {
    const current = mergeSettings({
      ...previewBase(),
      developer: {
        enabled: true,
        protocolOverride: 'responses',
        promptOverrides: { text: 'custom text' },
      },
    })
    const args = buildPreviewArgs(current, 'text')
    expect(args.answerType).toBe('text')
    expect(args.mode).toBe('exam')
    expect(args.stream).toBe(true)
    expect(args.highlight).toBe(false)
    expect(args.protocolOverride).toBe('responses')
    expect(args.promptOverrides).toEqual({ text: 'custom text' })
  })

  it('builds free preview args with provider answer type and free mode', () => {
    const current = mergeSettings({
      ...previewBase(),
      provider: { answerType: 'choice' },
    })
    const args = buildPreviewArgs(current, 'free')
    expect(args.answerType).toBe('choice')
    expect(args.mode).toBe('free')
    expect(args.stream).toBe(true)
    expect(args.highlight).toBe(false)
    expect(args.freeInstruction).toBe('explain')
  })

  it('disables streaming for choice, paraphrase, disabled streaming, provenance, or clipboard only', () => {
    expect(buildPreviewArgs(previewBase(), 'choice').stream).toBe(false)

    const paraphrase = mergeSettings({
      ...previewBase(),
      provider: { ...previewBase().provider, paraphrase: true },
    })
    expect(buildPreviewArgs(paraphrase, 'text').paraphrase).toBe(true)
    expect(buildPreviewArgs(paraphrase, 'text').stream).toBe(false)

    const noStream = mergeSettings({
      ...previewBase(),
      provider: { ...previewBase().provider, streaming: false },
    })
    expect(buildPreviewArgs(noStream, 'text').stream).toBe(false)

    const provenance = mergeSettings({
      ...previewBase(),
      experimental: { ...previewBase().experimental, provenance: true },
    })
    expect(buildPreviewArgs(provenance, 'text').stream).toBe(false)
    expect(buildPreviewArgs(provenance, 'free').stream).toBe(false)

    const clipboardOnly = mergeSettings({
      ...previewBase(),
      experimental: { ...previewBase().experimental, clipboardOnly: true },
    })
    expect(buildPreviewArgs(clipboardOnly, 'text').stream).toBe(false)

    const experimentalOff = mergeSettings({
      ...previewBase(),
      experimental: {
        enabled: false,
        highlight: true,
        provenance: true,
        clipboardOnly: true,
      },
    })
    const args = buildPreviewArgs(experimentalOff, 'text')
    expect(args.stream).toBe(true)
    expect(args.highlight).toBe(false)
  })

  it('uses auto protocol for built-in presets and when developer mode is disabled', () => {
    const builtIn = mergeSettings({
      ...previewBase(),
      provider: { preset: 'openai' },
      developer: { enabled: true, protocolOverride: 'responses' },
    })
    expect(buildPreviewArgs(builtIn, 'text').protocolOverride).toBe('auto')

    const disabled = mergeSettings({
      ...previewBase(),
      developer: {
        enabled: false,
        protocolOverride: 'responses',
        promptOverrides: { text: 'custom text' },
      },
    })
    const args = buildPreviewArgs(disabled, 'text')
    expect(args.protocolOverride).toBe('auto')
    expect(args.promptOverrides).toBeNull()
  })

  it('serializes prompt overrides and extra instruction as one editable object', () => {
    const s = mergeSettings({
      ...previewBase(),
      developer: {
        enabled: true,
        promptOverrides: {
          choice: 'custom choice',
          text: 'custom text',
          repair: 'custom repair',
        },
        extraInstruction: 'be brief',
      },
    })
    const parsed = JSON.parse(serializePromptSettings(s))
    expect(parsed).toEqual({
      choice: 'custom choice',
      choiceHighlight: '',
      text: 'custom text',
      free: '',
      paraphrase: '',
      repair: 'custom repair',
      extraInstruction: 'be brief',
    })
  })

  it('validates and applies prompt objects with allowed keys, types, and caps', () => {
    const current = mergeSettings({})
    expect(applyPromptsObject(current, null)).toEqual({ ok: false, error: 'object' })
    expect(applyPromptsObject(current, [])).toEqual({ ok: false, error: 'object' })
    expect(applyPromptsObject(current, { secret: 'x' })).toEqual({
      ok: false,
      error: 'unknown',
    })
    expect(applyPromptsObject(current, { choice: 3 })).toEqual({
      ok: false,
      error: 'type',
    })
    expect(applyPromptsObject(current, { choice: 'x'.repeat(32001) })).toEqual({
      ok: false,
      error: 'length',
    })
    expect(applyPromptsObject(current, { extraInstruction: 'x'.repeat(4001) })).toEqual({
      ok: false,
      error: 'length',
    })
    const applied = applyPromptsObject(current, {
      choice: 'new choice',
      extraInstruction: 'extra',
    })
    expect(applied.ok).toBe(true)
    if (applied.ok) {
      expect(applied.next.developer.promptOverrides.choice).toBe('new choice')
      expect(applied.next.developer.promptOverrides.text).toBe('')
      expect(applied.next.developer.extraInstruction).toBe('extra')
    }
  })

  it('resets request and prompt sections to defaults without touching other settings', () => {
    const current = mergeSettings({
      provider: { preset: 'openai', model: 'gpt-test' },
      answer: { language: 'en', level: 'detailed' },
      free: { enabled: true, instruction: 'do it', button: 'right' },
      privacy: { crop: true, localOnly: true },
      developer: {
        enabled: true,
        promptOverrides: { choice: 'custom', repair: 'raw' },
        extraInstruction: 'extra',
      },
      last: { show: { accelerator: 'Control+Alt+L', display: 'Ctrl + Alt + L' } },
    })
    const requestReset = resetRequestSettingsToDefaults(current)
    expect(requestReset.provider.preset).toBe(defaults.provider.preset)
    expect(requestReset.provider.model).toBe(defaults.provider.model)
    expect(requestReset.answer.language).toBe(defaults.answer.language)
    expect(requestReset.free.enabled).toBe(defaults.free.enabled)
    expect(requestReset.privacy.localOnly).toBe(defaults.privacy.localOnly)
    expect(requestReset.developer).toEqual(current.developer)
    expect(requestReset.last).toEqual(current.last)

    const promptReset = resetPromptSettingsToDefaults(current)
    expect(promptReset.developer.promptOverrides).toEqual(defaults.developer.promptOverrides)
    expect(promptReset.developer.extraInstruction).toBe('')
    expect(promptReset.developer.enabled).toBe(true)
    expect(promptReset.provider).toEqual(current.provider)
    expect(promptReset.answer).toEqual(current.answer)
  })
})
