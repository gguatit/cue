import type { Settings } from '../stores/settings'
import { checkJson, type JsonCheckResult } from './jsonDraft'
import type { DeveloperEditorKind } from './tauri'

type Translate = (en: string, ko: string) => string

export type EditorValidation =
  | { ok: true; next: Settings }
  | { ok: false; error: string }

export type ExternalEditResult =
  | { ok: true; next: Settings; before: string; canonical: string; changed: boolean }
  | { ok: false; error: string }

export function jsonFileError(
  check: Extract<JsonCheckResult, { ok: false }>,
  t: Translate,
): string {
  if (check.line !== undefined && check.column !== undefined) {
    return t('Invalid JSON at line {line}, column {column}', 'JSON 오류: {line}행 {column}열')
      .replace('{line}', String(check.line))
      .replace('{column}', String(check.column))
  }
  return t('Invalid JSON', '올바른 JSON이 아닙니다')
}

const MAX_UNDO = 10
const history: Partial<Record<DeveloperEditorKind, string[]>> = {}
const undoListeners = new Set<() => void>()
let applyTail: Promise<void> = Promise.resolve()

export function subscribeUndo(listener: () => void): () => void {
  undoListeners.add(listener)
  return () => undoListeners.delete(listener)
}

function notifyUndo(): void {
  for (const listener of [...undoListeners]) listener()
}

export function withExternalApplyLock<T>(task: () => Promise<T>): Promise<T> {
  let release!: () => void
  const previous = applyTail
  applyTail = new Promise<void>((resolve) => {
    release = resolve
  })
  return previous.then(task).finally(release)
}

export function shouldInvalidateOpenFile(
  opened: boolean,
  busy: boolean,
  currentSnapshot: string,
  lastSeen: string | null,
): boolean {
  return opened && !busy && lastSeen !== null && currentSnapshot !== lastSeen
}

export function resolveExternalEditorEdit(
  text: string,
  current: Settings,
  serialize: (s: Settings) => string,
  validate: (parsed: unknown, current: Settings, t: Translate) => EditorValidation,
  t: Translate,
): ExternalEditResult {
  const checked = checkJson(text)
  if (!checked.ok) return { ok: false, error: jsonFileError(checked, t) }
  const validation = validate(checked.value, current, t)
  if (!validation.ok) return validation
  const before = serialize(current)
  const canonical = serialize(validation.next)
  return { ok: true, next: validation.next, before, canonical, changed: canonical !== before }
}

export function pushUndo(kind: DeveloperEditorKind, snapshot: string): void {
  const stack = history[kind] ?? []
  stack.push(snapshot)
  if (stack.length > MAX_UNDO) stack.splice(0, stack.length - MAX_UNDO)
  history[kind] = stack
}

export function undoCount(kind: DeveloperEditorKind): number {
  return history[kind]?.length ?? 0
}

export function peekUndo(kind: DeveloperEditorKind): string | null {
  const stack = history[kind]
  return stack && stack.length > 0 ? stack[stack.length - 1] : null
}

export function popUndo(kind: DeveloperEditorKind): string | null {
  const stack = history[kind]
  if (!stack || stack.length === 0) return null
  const value = stack.pop() ?? null
  if (stack.length === 0) delete history[kind]
  else history[kind] = stack
  return value
}

export function clearUndo(kind?: DeveloperEditorKind): void {
  if (kind) delete history[kind]
  else {
    for (const key of Object.keys(history) as DeveloperEditorKind[]) delete history[key]
  }
  notifyUndo()
}
