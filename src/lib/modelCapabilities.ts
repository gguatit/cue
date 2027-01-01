export interface ModelCapability {
  vision: boolean
  checkedAt: number
}

export const CAPABILITIES_KEY = 'cue-model-capabilities'
export const MAX_CAPABILITIES = 80
export const CAPABILITY_TTL_MS = 30 * 24 * 60 * 60 * 1000

export function capabilityKey(preset: string, baseUrl: string, model: string): string {
  const url = baseUrl.trim().replace(/\/+$/, '')
  return `${preset.trim().toLowerCase()}|${url}|${model.trim().toLowerCase()}`
}

function isCapability(value: unknown): value is ModelCapability {
  const v = value as ModelCapability
  return (
    !!v &&
    typeof v === 'object' &&
    typeof v.vision === 'boolean' &&
    typeof v.checkedAt === 'number' &&
    Number.isFinite(v.checkedAt)
  )
}

export function loadCapabilities(): Record<string, ModelCapability> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(CAPABILITIES_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, ModelCapability> = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (isCapability(value)) out[key] = value
    }
    return out
  } catch {
    return {}
  }
}

export function getCapability(
  preset: string,
  baseUrl: string,
  model: string,
): ModelCapability | null {
  if (!model.trim()) return null
  return loadCapabilities()[capabilityKey(preset, baseUrl, model)] ?? null
}

export function setVisionCapability(
  preset: string,
  baseUrl: string,
  model: string,
  vision: boolean,
  now: number = Date.now(),
): void {
  if (!model.trim() || typeof localStorage === 'undefined') return
  try {
    const all = loadCapabilities()
    all[capabilityKey(preset, baseUrl, model)] = { vision, checkedAt: now }
    const kept = Object.entries(all)
      .sort((a, b) => b[1].checkedAt - a[1].checkedAt)
      .slice(0, MAX_CAPABILITIES)
    localStorage.setItem(CAPABILITIES_KEY, JSON.stringify(Object.fromEntries(kept)))
  } catch {
    // Capability hints are optional; ignore quota or privacy-mode failures.
  }
}

export function capabilityStale(
  capability: ModelCapability,
  now: number = Date.now(),
  ttl: number = CAPABILITY_TTL_MS,
): boolean {
  return now - capability.checkedAt > ttl
}

export function clearCapabilities(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(CAPABILITIES_KEY)
  } catch {
    // Capability hints are optional; ignore storage failures.
  }
}
