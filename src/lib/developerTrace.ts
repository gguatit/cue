import type { DevTraceEntry, DevTraceHeader, DevTraceSnapshot } from './tauri'
import { formatJson } from './jsonDraft'

export type TraceHeader = DevTraceHeader
export type TraceEntry = DevTraceEntry
export type TraceSnapshot = DevTraceSnapshot

export type TraceStatusFilter = 'all' | 'ok' | 'error'

export interface TraceExport {
  format: 'cue-trace'
  version: 1
  exportedAt: string
  enabled: boolean
  includeScreenshots: boolean
  maxEntries: number
  totalBytes: number
  entries: TraceEntry[]
}

export const IMAGE_OMITTED = '<image omitted>'

const DATA_URI_PREFIX = 'data:image/'
const IMAGE_CONTAINER_KEYS = new Set(['source', 'inline_data', 'inlineData'])
const MAX_SCRUB_DEPTH = 64

function matchesTraceEntry(entry: TraceEntry, query: string, status: TraceStatusFilter): boolean {
  const hasError = entry.error !== null && entry.error !== ''
  if (status === 'ok' && hasError) return false
  if (status === 'error' && !hasError) return false
  if (!query) return true
  const haystack = [
    String(entry.seq),
    entry.kind,
    entry.preset,
    entry.model,
    entry.api,
    entry.method,
    entry.url,
    entry.error ?? '',
    entry.status === null ? '' : String(entry.status),
    entry.requestBody ?? '',
    entry.responseBody ?? '',
    ...entry.requestHeaders.flatMap((header) => [header.name, header.value]),
  ]
    .join('\n')
    .toLowerCase()
  return haystack.includes(query)
}

export function filterTraceEntries(
  entries: readonly TraceEntry[],
  query: string,
  status: TraceStatusFilter,
): TraceEntry[] {
  const needle = query.trim().toLowerCase()
  return entries.filter((entry) => matchesTraceEntry(entry, needle, status))
}

function escapeMatchesAscii(text: string, pos: number, expected: string): number | null {
  if (pos >= text.length) return null
  if (text[pos] === '\\') {
    if (expected === '/' && text[pos + 1] === '/') return pos + 2
    if (text[pos + 1] === 'u' || text[pos + 1] === 'U') {
      const hex = text.slice(pos + 2, pos + 6)
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        const code = parseInt(hex, 16)
        if (
          code <= 0x7f &&
          String.fromCharCode(code).toLowerCase() === expected.toLowerCase()
        ) {
          return pos + 6
        }
      }
    }
    return null
  }
  return text[pos].toLowerCase() === expected.toLowerCase() ? pos + 1 : null
}

function dataUriPrefixLen(text: string, index: number): number | null {
  let pos = index
  for (const expected of DATA_URI_PREFIX) {
    const next = escapeMatchesAscii(text, pos, expected)
    if (next === null) return null
    pos = next
  }
  return pos - index
}

function isDataUriEnd(char: string): boolean {
  return (
    /\s/.test(char) ||
    char === '"' ||
    char === "'" ||
    char === ')' ||
    char === ']' ||
    char === '}' ||
    char === '`'
  )
}

function maskDataUris(text: string): string {
  let out: string | null = null
  let last = 0
  let index = 0
  while (index < text.length) {
    const char = text[index]
    if (char !== 'd' && char !== 'D' && char !== '\\') {
      index += 1
      continue
    }
    const prefixLen = dataUriPrefixLen(text, index)
    if (prefixLen === null) {
      index += 1
      continue
    }
    let end = index + prefixLen
    while (end < text.length && !isDataUriEnd(text[end])) end += 1
    out = (out ?? '') + text.slice(last, index) + IMAGE_OMITTED
    last = end
    index = end
  }
  if (out === null) return text
  return out + text.slice(last)
}

const IMAGE_KEY_PATTERN =
  /["'](?:source|inline_data|inlineData|image_url|media_type|image)["']\s*:/
const BASE64_MARKER_PATTERN = /["']base64["']/i

function hasNonemptyDataField(text: string): boolean {
  const pattern = /["']data["']\s*:\s*["']([^"']*)/g
  for (const match of text.matchAll(pattern)) {
    const value = match[1]
    if (value !== '' && value !== IMAGE_OMITTED) return true
  }
  return false
}

function variantMayHaveImage(text: string): boolean {
  return (
    IMAGE_KEY_PATTERN.test(text) ||
    BASE64_MARKER_PATTERN.test(text) ||
    hasNonemptyDataField(text)
  )
}

function decodeJsonEscapesOnce(text: string): string {
  return text.replace(
    /\\(u[0-9a-fA-F]{4}|["'\\/bfnrt])/g,
    (match, sequence: string) => {
      if (sequence.length === 5) return String.fromCharCode(parseInt(sequence.slice(1), 16))
      switch (sequence) {
        case 'b':
          return '\b'
        case 'f':
          return '\f'
        case 'n':
          return '\n'
        case 'r':
          return '\r'
        case 't':
          return '\t'
        case '"':
        case "'":
        case '\\':
        case '/':
          return sequence
        default:
          return match
      }
    },
  )
}

function textMayHaveImage(text: string): boolean {
  if (variantMayHaveImage(text)) return true
  if (!text.includes('\\')) return false
  let current = text
  for (let layer = 0; layer < 3; layer += 1) {
    const decoded = decodeJsonEscapesOnce(current)
    if (decoded === current) break
    current = decoded
    if (variantMayHaveImage(current)) return true
    if (!current.includes('\\')) break
  }
  return false
}

function scrubJsonPayload(payload: string): string {
  const trimmed = payload.trim()
  if (!trimmed) return payload
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      const result = scrubJsonValue(parsed, 0)
      return result.changed ? JSON.stringify(result.value) : payload
    } catch {
      return textMayHaveImage(payload) ? IMAGE_OMITTED : payload
    }
  }
  return textMayHaveImage(payload) ? IMAGE_OMITTED : payload
}

function scrubSseLines(text: string): string {
  const parts = text.split(/(\r\n|\n|\r)/)
  let changed = false
  for (let index = 0; index < parts.length; index += 2) {
    const line = parts[index]
    if (!line) continue
    const dataMatch = /^(\s*data:[ \t]?)(.*)$/.exec(line)
    if (dataMatch) {
      const next = scrubJsonPayload(dataMatch[2])
      if (next !== dataMatch[2]) {
        parts[index] = dataMatch[1] + next
        changed = true
      }
    } else if (textMayHaveImage(line)) {
      parts[index] = IMAGE_OMITTED
      changed = true
    }
  }
  return changed ? parts.join('') : text
}

function scrubJsonValue(
  value: unknown,
  depth: number,
): { value: unknown; changed: boolean } {
  if (typeof value === 'string') {
    const masked = maskDataUris(value)
    let current = masked
    let changed = masked !== value
    const trimmed = current.trim()
    if (depth < MAX_SCRUB_DEPTH && (trimmed.startsWith('{') || trimmed.startsWith('['))) {
      try {
        const parsed: unknown = JSON.parse(current)
        const nested = scrubJsonValue(parsed, depth + 1)
        if (nested.changed) {
          current = JSON.stringify(nested.value)
          changed = true
        }
      } catch {
        if (textMayHaveImage(current)) {
          current = IMAGE_OMITTED
          changed = true
        }
      }
    } else if (textMayHaveImage(current)) {
      current = IMAGE_OMITTED
      changed = true
    }
    return { value: current, changed }
  }
  if (Array.isArray(value)) {
    if (depth >= MAX_SCRUB_DEPTH) return { value, changed: false }
    let changed = false
    for (let index = 0; index < value.length; index += 1) {
      const item = scrubJsonValue(value[index], depth + 1)
      if (item.changed) {
        value[index] = item.value
        changed = true
      }
    }
    return { value, changed }
  }
  if (value !== null && typeof value === 'object') {
    if (depth >= MAX_SCRUB_DEPTH) return { value, changed: false }
    const object = value as Record<string, unknown>
    let changed = false
    for (const key of Object.keys(object)) {
      const child = object[key]
      if (
        IMAGE_CONTAINER_KEYS.has(key) &&
        child !== null &&
        typeof child === 'object' &&
        !Array.isArray(child)
      ) {
        const container = child as Record<string, unknown>
        if (
          typeof container.data === 'string' &&
          container.data !== '' &&
          container.data !== IMAGE_OMITTED
        ) {
          container.data = IMAGE_OMITTED
          changed = true
        }
      }
      const result = scrubJsonValue(object[key], depth + 1)
      if (result.changed) {
        object[key] = result.value
        changed = true
      }
    }
    return { value: object, changed }
  }
  return { value, changed: false }
}

function scrubText(text: string): string {
  const masked = maskDataUris(text)
  const trimmed = masked.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(masked)
      const result = scrubJsonValue(parsed, 0)
      return result.changed ? JSON.stringify(result.value) : masked
    } catch {
      // Fall through to the fail-closed non-JSON path below.
    }
  }
  if (/(^|\r?\n)[ \t]*data:/.test(masked)) return scrubSseLines(masked)
  return textMayHaveImage(masked) ? IMAGE_OMITTED : masked
}

export function stripTraceImagesFromEntry(entry: TraceEntry): TraceEntry {
  return {
    ...entry,
    kind: scrubText(entry.kind) as TraceEntry['kind'],
    preset: scrubText(entry.preset),
    model: scrubText(entry.model),
    api: scrubText(entry.api),
    method: scrubText(entry.method),
    url: scrubText(entry.url),
    requestHeaders: entry.requestHeaders.map((header) => ({
      name: scrubText(header.name),
      value: scrubText(header.value),
    })),
    requestBody: entry.requestBody === null ? null : scrubText(entry.requestBody),
    responseBody: entry.responseBody === null ? null : scrubText(entry.responseBody),
    error: entry.error === null ? null : scrubText(entry.error),
    imageIncluded: false,
  }
}

export function stripTraceImages(entries: readonly TraceEntry[]): TraceEntry[] {
  return entries.map(stripTraceImagesFromEntry)
}

export function applyTraceScreenshotSetting(
  snapshot: TraceSnapshot | null,
  includeScreenshots: boolean,
): TraceSnapshot | null {
  if (snapshot === null || includeScreenshots) return snapshot
  return {
    ...snapshot,
    includeScreenshots: false,
    entries: stripTraceImages(snapshot.entries),
  }
}

export function clearTraceSnapshotEntries(snapshot: TraceSnapshot | null): TraceSnapshot | null {
  if (snapshot === null) return null
  return { ...snapshot, entries: [], totalBytes: 0 }
}

export function buildTraceExport(
  snapshot: TraceSnapshot,
  now: Date = new Date(),
): TraceExport {
  return {
    format: 'cue-trace',
    version: 1,
    exportedAt: now.toISOString(),
    enabled: snapshot.enabled,
    includeScreenshots: snapshot.includeScreenshots,
    maxEntries: snapshot.maxEntries,
    totalBytes: snapshot.totalBytes,
    entries: stripTraceImages(snapshot.entries),
  }
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 ms'
  const rounded = Math.round(ms)
  if (rounded < 1000) return `${rounded} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

export function prettyJson(value: unknown): string {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return value
    try {
      const formatted = formatJson(JSON.parse(value))
      return typeof formatted === 'string' ? formatted : value
    } catch {
      return value
    }
  }
  try {
    const formatted = formatJson(value)
    return typeof formatted === 'string' ? formatted : String(value)
  } catch {
    return String(value)
  }
}

const SAFE_TRACE_IMAGE =
  /^data:image\/(?:png|jpe?g|gif|webp|bmp|avif)(?:;[a-z0-9=._+-]+)*,[^\s"'<>`\\]+$/i

export function safeTraceImage(url: string): string | null {
  if (typeof url !== 'string') return null
  const trimmed = url.trim()
  return SAFE_TRACE_IMAGE.test(trimmed) ? trimmed : null
}

export function extractTraceImages(entry: TraceEntry): string[] {
  const found: string[] = []
  const pattern = /data:image(?:\/|\\\/|\\u002[fF])[^\s"'`)\]}]*/gi
  for (const body of [entry.requestBody, entry.responseBody]) {
    if (!body) continue
    for (const match of body.matchAll(pattern)) {
      const unescaped = match[0].replace(/\\\//g, '/').replace(/\\u002[fF]/gi, '/')
      const safe = safeTraceImage(unescaped)
      if (safe && !found.includes(safe)) found.push(safe)
    }
  }
  return found
}
