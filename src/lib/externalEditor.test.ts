import { beforeEach, describe, expect, it } from 'vitest'
import { defaults, mergeSettings } from '../stores/settings'
import {
  clearUndo,
  jsonFileError,
  peekUndo,
  popUndo,
  pushUndo,
  resolveExternalEditorEdit,
  shouldInvalidateOpenFile,
  subscribeUndo,
  undoCount,
  withExternalApplyLock,
} from './externalEditor'

beforeEach(() => {
  clearUndo()
})

describe('external editor undo history', () => {
  it('keeps the last ten snapshots per file kind and pops newest first', () => {
    for (let i = 0; i < 12; i++) pushUndo('settings', 's' + i)
    expect(undoCount('settings')).toBe(10)
    expect(peekUndo('settings')).toBe('s11')
    expect(popUndo('settings')).toBe('s11')
    expect(popUndo('settings')).toBe('s10')
    expect(undoCount('settings')).toBe(8)
    expect(peekUndo('settings')).toBe('s9')
    expect(undoCount('prompts')).toBe(0)
  })

  it('keeps kinds separate and clears all or one kind', () => {
    pushUndo('settings', 'a')
    pushUndo('prompts', 'b')
    expect(peekUndo('settings')).toBe('a')
    expect(peekUndo('prompts')).toBe('b')
    clearUndo('settings')
    expect(peekUndo('settings')).toBeNull()
    expect(peekUndo('prompts')).toBe('b')
    clearUndo()
    expect(peekUndo('prompts')).toBeNull()
    expect(popUndo('prompts')).toBeNull()
  })

  it('formats JSON parse errors with line and column when available', () => {
    const t = (_en: string, ko: string) => ko
    expect(jsonFileError({ ok: false, line: 3, column: 4 }, t)).toBe('JSON 오류: 3행 4열')
    expect(jsonFileError({ ok: false }, t)).toBe('올바른 JSON이 아닙니다')
  })

  it('resolves external edits into changed or unchanged Settings candidates', () => {
    const t = (en: string, _ko: string) => en
    const serialize = (s: typeof defaults) => JSON.stringify({ language: s.language })
    const validate = (parsed: unknown, current: typeof defaults) => {
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false as const, error: 'object' }
      }
      const language = (parsed as { language?: string }).language
      if (language !== undefined && typeof language !== 'string') {
        return { ok: false as const, error: 'type' }
      }
      return {
        ok: true as const,
        next: mergeSettings({ ...current, language: language ?? current.language }),
      }
    }
    const current = mergeSettings({ ...defaults })
    expect(resolveExternalEditorEdit('{bad', current, serialize, validate, t)).toEqual({
      ok: false,
      error: 'Invalid JSON at line 1, column 2',
    })
    expect(resolveExternalEditorEdit('[]', current, serialize, validate, t)).toEqual({
      ok: false,
      error: 'object',
    })
    expect(resolveExternalEditorEdit('{"language":1}', current, serialize, validate, t)).toEqual({
      ok: false,
      error: 'type',
    })
    expect(resolveExternalEditorEdit('{"language":"ko"}', current, serialize, validate, t)).toMatchObject({
      ok: true,
      changed: false,
    })
    const changed = resolveExternalEditorEdit('{"language":"en"}', current, serialize, validate, t)
    expect(changed).toMatchObject({ ok: true, changed: true })
    if (changed.ok) {
      expect(changed.next.language).toBe('en')
      expect(changed.before).toBe('{"language":"ko"}')
      expect(changed.canonical).toBe('{"language":"en"}')
    }
  })

  it('serializes cross-card applies in request order', async () => {
    const events: string[] = []
    const first = withExternalApplyLock(async () => {
      events.push('first-start')
      await Promise.resolve()
      events.push('first-end')
      return 1
    })
    const second = withExternalApplyLock(async () => {
      events.push('second-start')
      events.push('second-end')
      return 2
    })
    await expect(Promise.all([first, second])).resolves.toEqual([1, 2])
    expect(events).toEqual(['first-start', 'first-end', 'second-start', 'second-end'])
  })

  it('detects an open external file whose baseline changed elsewhere', () => {
    expect(shouldInvalidateOpenFile(true, false, 'b', 'a')).toBe(true)
    expect(shouldInvalidateOpenFile(true, true, 'b', 'a')).toBe(false)
    expect(shouldInvalidateOpenFile(false, false, 'b', 'a')).toBe(false)
    expect(shouldInvalidateOpenFile(true, false, 'a', 'a')).toBe(false)
    expect(shouldInvalidateOpenFile(true, false, 'b', null)).toBe(false)
  })

  it('notifies subscribers when undo history is cleared', () => {
    let calls = 0
    const unsubscribe = subscribeUndo(() => {
      calls += 1
    })
    pushUndo('settings', 'a')
    clearUndo()
    expect(calls).toBe(1)
    unsubscribe()
    clearUndo()
    expect(calls).toBe(1)
  })
})
