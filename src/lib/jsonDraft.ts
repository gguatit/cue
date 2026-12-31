export const DEFAULT_DIFF_LIMIT = 50
const PREVIEW_LIMIT = 160

export type JsonCheckResult =
  | { ok: true; value: unknown }
  | { ok: false; line?: number; column?: number }

export type JsonChange = {
  path: string
  kind: 'added' | 'removed' | 'changed'
  before?: string
  after?: string
}

export type JsonDiffResult = {
  changes: JsonChange[]
  truncated: boolean
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function lineColumnAt(text: string, position: number): { line: number; column: number } {
  const index = Math.max(0, Math.min(position, text.length))
  let line = 1
  let lineStart = 0
  for (let i = 0; i < index; i++) {
    if (text[i] === '\n') {
      line++
      lineStart = i + 1
    }
  }
  return { line, column: index - lineStart + 1 }
}

export function checkJson(text: string): JsonCheckResult {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    const lineColumn = /line\s+(\d+)\s+column\s+(\d+)/i.exec(message)
    if (lineColumn) {
      return { ok: false, line: Number(lineColumn[1]), column: Number(lineColumn[2]) }
    }
    const position = /position\s+(\d+)/i.exec(message)
    if (position) {
      const pos = Number(position[1])
      if (Number.isFinite(pos)) return { ok: false, ...lineColumnAt(text, pos) }
    }
    return { ok: false }
  }
}

export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2)
}

export function lineGutter(text: string): number[] {
  const count = Math.max(1, text.split('\n').length)
  return Array.from({ length: count }, (_, index) => index + 1)
}

function preview(value: unknown): string {
  const json = JSON.stringify(value)
  const text = json === undefined ? String(value) : json
  return text.length > PREVIEW_LIMIT ? `${text.slice(0, PREVIEW_LIMIT - 1)}…` : text
}

function samePrimitive(a: unknown, b: unknown): boolean {
  return a === b || (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b))
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (samePrimitive(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => deepEqual(item, b[index]))
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a)
    const keysB = Object.keys(b)
    if (keysA.length !== keysB.length) return false
    return keysA.every(
      (key) => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]),
    )
  }
  return false
}

export function diffJsonPaths(
  before: unknown,
  after: unknown,
  maxEntries = DEFAULT_DIFF_LIMIT,
): JsonDiffResult {
  const limit = Number.isFinite(maxEntries)
    ? Math.max(0, Math.floor(maxEntries))
    : DEFAULT_DIFF_LIMIT
  const changes: JsonChange[] = []
  let overflow = false

  const push = (change: JsonChange) => {
    if (changes.length >= limit) {
      overflow = true
      return
    }
    changes.push(change)
  }

  const walk = (a: unknown, b: unknown, path: string) => {
    if (overflow) return
    if (isPlainObject(a) && isPlainObject(b)) {
      // Sorted keys keep diff output independent of insertion order.
      const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort()
      for (const key of keys) {
        if (overflow) return
        const childPath = `${path}.${key}`
        const inBefore = Object.prototype.hasOwnProperty.call(a, key)
        const inAfter = Object.prototype.hasOwnProperty.call(b, key)
        if (inBefore && !inAfter) {
          push({ path: childPath, kind: 'removed', before: preview(a[key]) })
        } else if (!inBefore && inAfter) {
          push({ path: childPath, kind: 'added', after: preview(b[key]) })
        } else {
          walk(a[key], b[key], childPath)
        }
      }
      return
    }
    if (deepEqual(a, b)) return
    push({ path, kind: 'changed', before: preview(a), after: preview(b) })
  }

  walk(before, after, '$')
  return { changes, truncated: overflow }
}
