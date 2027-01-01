import {
  defaults,
  mergeSettings,
  type ProtocolOverride,
  type Settings,
} from '../stores/settings'

export interface DevPromptOverrides {
  choice?: string
  choiceHighlight?: string
  text?: string
  free?: string
  paraphrase?: string
  repair?: string
  extraInstruction?: string
}

export interface DevOverrides {
  protocolOverride: ProtocolOverride
  fallbackProfileProtocol: ProtocolOverride
  promptOverrides: DevPromptOverrides | null
}

export interface PreviewRequestArgs {
  preset: string
  baseUrl: string
  model: string
  extraJson: string
  answerType: 'choice' | 'text'
  mode: 'exam' | 'free'
  stream: boolean
  paraphrase: boolean
  highlight: boolean
  language: string
  level: string
  freeInstruction: string
  protocolOverride: ProtocolOverride
  promptOverrides: DevPromptOverrides | null
  localOnly: boolean
}

const PROMPT_KEYS = [
  'choice',
  'choiceHighlight',
  'text',
  'free',
  'paraphrase',
  'repair',
] as const
const REQUEST_KEYS = ['provider', 'answer', 'free', 'privacy'] as const
const SECRET_KEY_PARTS = [
  'apikey',
  'authorization',
  'headers',
  'cookie',
  'password',
  'secret',
  'token',
] as const

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function orderLike(value: unknown, template: unknown): unknown {
  if (!isPlainObject(value) || !isPlainObject(template)) return value
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(template)) {
    if (key in value) out[key] = orderLike(value[key], template[key])
  }
  for (const key of Object.keys(value)) {
    if (!(key in out)) out[key] = value[key]
  }
  return out
}

function plainSettings(s: Settings): Settings {
  const source = s as unknown as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(defaults) as (keyof Settings)[]) {
    if (key in source) out[key] = orderLike(source[key], defaults[key])
  }
  return out as unknown as Settings
}

export function requestSettingsSnapshot(
  s: Settings,
): Pick<Settings, 'provider' | 'answer' | 'free' | 'privacy'> {
  return {
    provider: orderLike(s.provider, defaults.provider) as Settings['provider'],
    answer: orderLike(s.answer, defaults.answer) as Settings['answer'],
    free: orderLike(s.free, defaults.free) as Settings['free'],
    privacy: orderLike(s.privacy, defaults.privacy) as Settings['privacy'],
  }
}

export function serializeSettings(s: Settings): string {
  return JSON.stringify(plainSettings(s), null, 2)
}

export function serializeRequestSettings(s: Settings): string {
  return JSON.stringify(requestSettingsSnapshot(s), null, 2)
}

export function serializePromptSettings(s: Settings): string {
  return JSON.stringify(
    {
      ...s.developer.promptOverrides,
      extraInstruction: s.developer.extraInstruction,
    },
    null,
    2,
  )
}

export function containsSecretLikeKeys(value: unknown): boolean {
  if (Array.isArray(value)) return value.some((item) => containsSecretLikeKeys(item))
  if (!isPlainObject(value)) return false
  return Object.entries(value).some(([key, child]) => {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '')
    return (
      SECRET_KEY_PARTS.some((part) => normalized.includes(part)) ||
      containsSecretLikeKeys(child)
    )
  })
}

export function applyRawSettingsObject(
  parsed: unknown,
  current: Settings,
): { ok: true; next: Settings } | { ok: false; error: 'object' | 'secret' | 'admin' } {
  if (!isPlainObject(parsed)) return { ok: false, error: 'object' }
  if (containsSecretLikeKeys(parsed)) return { ok: false, error: 'secret' }
  const next = mergeSettings({
    ...parsed,
    onboarded: parsed.onboarded ?? current.onboarded,
  })
  return { ok: true, next }
}

export function applyRequestSettingsSubset(
  current: Settings,
  parsed: unknown,
): { ok: true; next: Settings } | { ok: false; error: 'object' | 'unknown' | 'secret' } {
  if (!isPlainObject(parsed)) return { ok: false, error: 'object' }
  if (containsSecretLikeKeys(parsed)) return { ok: false, error: 'secret' }
  for (const key of Object.keys(parsed)) {
    if (!(REQUEST_KEYS as readonly string[]).includes(key)) {
      return { ok: false, error: 'unknown' }
    }
  }
  const baseline = plainSettings(current)
  let provider: Record<string, unknown> = { ...baseline.provider }
  let answer: Record<string, unknown> = { ...baseline.answer }
  let free: Record<string, unknown> = { ...baseline.free }
  let privacy: Record<string, unknown> = { ...baseline.privacy }

  if ('provider' in parsed) {
    if (!isPlainObject(parsed.provider)) return { ok: false, error: 'object' }
    provider = { ...provider, ...parsed.provider }
    if ('fallbackProfile' in parsed.provider) {
      const fallback = parsed.provider.fallbackProfile
      if (!isPlainObject(fallback)) return { ok: false, error: 'object' }
      provider.fallbackProfile = { ...baseline.provider.fallbackProfile, ...fallback }
    }
  }
  if ('answer' in parsed) {
    if (!isPlainObject(parsed.answer)) return { ok: false, error: 'object' }
    answer = { ...answer, ...parsed.answer }
  }
  if ('free' in parsed) {
    if (!isPlainObject(parsed.free)) return { ok: false, error: 'object' }
    free = { ...free, ...parsed.free }
  }
  if ('privacy' in parsed) {
    if (!isPlainObject(parsed.privacy)) return { ok: false, error: 'object' }
    privacy = { ...privacy, ...parsed.privacy }
  }

  return {
    ok: true,
    next: mergeSettings({ ...baseline, provider, answer, free, privacy }),
  }
}

const PROMPT_MAX = 32000
const EXTRA_INSTRUCTION_MAX = 4000
const PROMPT_DOCUMENT_KEYS = [...PROMPT_KEYS, 'extraInstruction'] as const

export function applyPromptsObject(
  current: Settings,
  parsed: unknown,
): { ok: true; next: Settings } | { ok: false; error: 'object' | 'unknown' | 'type' | 'length' } {
  if (!isPlainObject(parsed)) return { ok: false, error: 'object' }
  for (const key of Object.keys(parsed)) {
    if (!(PROMPT_DOCUMENT_KEYS as readonly string[]).includes(key)) {
      return { ok: false, error: 'unknown' }
    }
  }
  for (const key of PROMPT_DOCUMENT_KEYS) {
    const value = parsed[key]
    if (value === undefined) continue
    if (typeof value !== 'string') return { ok: false, error: 'type' }
    if (value.length > (key === 'extraInstruction' ? EXTRA_INSTRUCTION_MAX : PROMPT_MAX)) {
      return { ok: false, error: 'length' }
    }
  }
  const baseline = plainSettings(current)
  const promptOverrides = { ...baseline.developer.promptOverrides }
  for (const key of PROMPT_KEYS) {
    promptOverrides[key] = (parsed[key] as string | undefined) ?? ''
  }
  const extraInstruction = (parsed.extraInstruction as string | undefined) ?? ''
  const next = mergeSettings({
    ...baseline,
    developer: {
      ...baseline.developer,
      promptOverrides,
      extraInstruction,
    },
  })
  return { ok: true, next }
}

export function resetRequestSettingsToDefaults(current: Settings): Settings {
  const baseline = plainSettings(current)
  return mergeSettings({
    ...baseline,
    provider: defaults.provider,
    answer: defaults.answer,
    free: defaults.free,
    privacy: defaults.privacy,
  })
}

export function resetPromptSettingsToDefaults(current: Settings): Settings {
  const baseline = plainSettings(current)
  return mergeSettings({
    ...baseline,
    developer: {
      ...baseline.developer,
      promptOverrides: defaults.developer.promptOverrides,
      extraInstruction: '',
    },
  })
}

export function buildDevOverrides(s: Settings): DevOverrides | null {
  if (!s.developer.enabled) return null
  const protocolOverride: ProtocolOverride =
    s.provider.preset === 'custom' ? s.developer.protocolOverride : 'auto'
  const fallbackProfileProtocol: ProtocolOverride =
    s.provider.fallbackProfile.preset === 'custom' ? s.developer.fallbackProtocolOverride : 'auto'
  const prompts = s.developer.promptOverrides
  const promptOverrides: DevPromptOverrides = {}
  for (const key of PROMPT_KEYS) {
    if (prompts[key].trim()) promptOverrides[key] = prompts[key]
  }
  if (s.developer.extraInstruction.trim()) {
    promptOverrides.extraInstruction = s.developer.extraInstruction
  }
  return {
    protocolOverride,
    fallbackProfileProtocol,
    promptOverrides: Object.keys(promptOverrides).length > 0 ? promptOverrides : null,
  }
}

export function buildPreviewArgs(
  s: Settings,
  mode: 'choice' | 'text' | 'free',
): PreviewRequestArgs {
  const dev = buildDevOverrides(s)
  return {
    preset: s.provider.preset,
    baseUrl: s.provider.baseUrl,
    model: s.provider.model,
    extraJson: s.provider.extraJson,
    answerType: mode === 'free' ? s.provider.answerType : mode,
    mode: mode === 'free' ? 'free' : 'exam',
    stream:
      mode !== 'choice' &&
      s.provider.streaming &&
      !s.provider.paraphrase &&
      !(
        s.experimental.enabled &&
        (s.experimental.provenance || s.experimental.clipboardOnly)
      ),
    paraphrase: s.provider.paraphrase,
    highlight: mode === 'choice' && s.experimental.enabled && s.experimental.highlight,
    language: s.answer.language,
    level: s.answer.level,
    freeInstruction: s.free.instruction,
    protocolOverride: dev?.protocolOverride ?? 'auto',
    promptOverrides: dev?.promptOverrides ?? null,
    localOnly: s.privacy.localOnly,
  }
}

export function resetSettingsToDefaults(current: Settings): Settings {
  const next = mergeSettings({})
  return {
    ...next,
    onboarded: true,
    stealth: { ...next.stealth, admin: current.stealth.admin },
  }
}
