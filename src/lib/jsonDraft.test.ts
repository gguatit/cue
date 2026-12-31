import { describe, expect, it, vi } from 'vitest'
import {
  checkJson,
  diffJsonPaths,
  formatJson,
  isPlainObject,
  lineGutter,
} from './jsonDraft'

describe('checkJson', () => {
  it('parses valid JSON and returns its value', () => {
    expect(checkJson('{"a":[1,true,null]}')).toEqual({ ok: true, value: { a: [1, true, null] } })
  })

  it('parses V8 line and column errors', () => {
    const result = checkJson('{\n  "a": 1,\n}')
    expect(result).toEqual({ ok: false, line: 3, column: 1 })
    expect(JSON.stringify(result)).not.toContain('Expected')
    expect('message' in result).toBe(false)
  })

  it('parses position-only errors and converts them to line and column', () => {
    const spy = vi.spyOn(JSON, 'parse').mockImplementationOnce(() => {
      throw new SyntaxError('Unexpected token d in JSON at position 5')
    })
    const result = checkJson('{\n  bad\n}')
    spy.mockRestore()
    expect(result).toEqual({ ok: false, line: 2, column: 4 })
    expect(JSON.stringify(result)).not.toContain('Unexpected')
  })

  it('handles positionless end-of-input errors without leaking the engine message', () => {
    const spy = vi.spyOn(JSON, 'parse').mockImplementationOnce(() => {
      throw new SyntaxError('Unexpected end of JSON input')
    })
    const result = checkJson('')
    spy.mockRestore()
    expect(result).toEqual({ ok: false })
    expect('line' in result).toBe(false)
    expect('column' in result).toBe(false)
    expect(JSON.stringify(result)).not.toContain('Unexpected')
  })

  it('handles real positionless parse failures', () => {
    expect(checkJson('')).toEqual({ ok: false })
  })
})

describe('isPlainObject', () => {
  it('accepts plain objects and rejects other values', () => {
    expect(isPlainObject({})).toBe(true)
    expect(isPlainObject({ a: 1 })).toBe(true)
    expect(isPlainObject(Object.create(null))).toBe(true)
    expect(isPlainObject(null)).toBe(false)
    expect(isPlainObject([])).toBe(false)
    expect(isPlainObject('x')).toBe(false)
    expect(isPlainObject(1)).toBe(false)
    expect(isPlainObject(true)).toBe(false)
    expect(isPlainObject(undefined)).toBe(false)
    expect(isPlainObject(new Date())).toBe(false)
  })
})

describe('formatJson', () => {
  it('formats with two spaces and no trailing newline', () => {
    expect(formatJson({ a: 1, b: [1, 2] })).toBe(
      '{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}',
    )
    expect(formatJson({ a: 1 })).toBe(JSON.stringify({ a: 1 }, null, 2))
  })
})

describe('lineGutter', () => {
  it('returns at least one line number and counts trailing newlines', () => {
    expect(lineGutter('')).toEqual([1])
    expect(lineGutter('a')).toEqual([1])
    expect(lineGutter('a\nb')).toEqual([1, 2])
    expect(lineGutter('a\n')).toEqual([1, 2])
    expect(lineGutter('\n\n')).toEqual([1, 2, 3])
  })
})

describe('diffJsonPaths', () => {
  it('returns no changes for equal values', () => {
    expect(diffJsonPaths({ a: 1, b: { c: true } }, { b: { c: true }, a: 1 })).toEqual({
      changes: [],
      truncated: false,
    })
  })

  it('recursively compares objects with stable key order', () => {
    const result = diffJsonPaths(
      { provider: { model: 'a', streaming: false, extraJson: '' }, answer: { language: 'ko' } },
      { provider: { model: 'b', streaming: false, extraJson: '{}' }, answer: { language: 'ko' } },
    )
    expect(result).toEqual({
      changes: [
        {
          path: '$.provider.extraJson',
          kind: 'changed',
          before: '""',
          after: '"{}"',
        },
        { path: '$.provider.model', kind: 'changed', before: '"a"', after: '"b"' },
      ],
      truncated: false,
    })
  })

  it('reports added and removed keys with only the relevant preview', () => {
    const result = diffJsonPaths(
      { a: 1, gone: { x: 1 } },
      { a: 1, added: [1, 2] },
    )
    expect(result.changes).toEqual([
      { path: '$.added', kind: 'added', after: '[1,2]' },
      { path: '$.gone', kind: 'removed', before: '{"x":1}' },
    ])
    expect('before' in result.changes[0]).toBe(false)
    expect('after' in result.changes[1]).toBe(false)
    expect(result.truncated).toBe(false)
  })

  it('treats arrays as a single whole change', () => {
    expect(diffJsonPaths({ list: [1, 2] }, { list: [1, 3] })).toEqual({
      changes: [{ path: '$.list', kind: 'changed', before: '[1,2]', after: '[1,3]' }],
      truncated: false,
    })
    expect(
      diffJsonPaths({ list: [{ a: 1 }] }, { list: [{ a: 2 }] }).changes,
    ).toEqual([{ path: '$.list', kind: 'changed', before: '[{"a":1}]', after: '[{"a":2}]' }])
    expect(diffJsonPaths({ list: [1, 2] }, { list: [1, 2] }).changes).toEqual([])
  })

  it('handles root changes and type changes', () => {
    expect(diffJsonPaths(1, 2)).toEqual({
      changes: [{ path: '$', kind: 'changed', before: '1', after: '2' }],
      truncated: false,
    })
    expect(diffJsonPaths({ a: 1 }, { a: 1 }).changes).toEqual([])
    expect(diffJsonPaths(null, { a: 1 })).toEqual({
      changes: [{ path: '$', kind: 'changed', before: 'null', after: '{"a":1}' }],
      truncated: false,
    })
    expect(diffJsonPaths({ a: { b: 1 } }, { a: 1 }).changes).toEqual([
      { path: '$.a', kind: 'changed', before: '{"b":1}', after: '1' },
    ])
  })

  it('caps before/after previews as compact strings', () => {
    const long = 'x'.repeat(400)
    const change = diffJsonPaths({ text: long }, { text: `${long}y` }).changes[0]
    expect(change.before).toMatch(/^"xxx/)
    expect(change.before!.endsWith('…')).toBe(true)
    expect(change.after!.endsWith('…')).toBe(true)
    expect(change.before!.length).toBeLessThanOrEqual(160)
    expect(change.after!.length).toBeLessThanOrEqual(160)
  })

  it('truncates long change lists and reports the truncated flag', () => {
    const before: Record<string, number> = {}
    const after: Record<string, number> = {}
    for (let i = 0; i < 60; i++) {
      const key = `k${String(i).padStart(2, '0')}`
      before[key] = 0
      after[key] = 1
    }
    const all = diffJsonPaths(before, after)
    expect(all.changes).toHaveLength(50)
    expect(all.changes[0].path).toBe('$.k00')
    expect(all.changes[49].path).toBe('$.k49')
    expect(all.truncated).toBe(true)

    const small = diffJsonPaths(before, after, 3)
    expect(small.changes.map((change) => change.path)).toEqual(['$.k00', '$.k01', '$.k02'])
    expect(small.truncated).toBe(true)

    const exact = diffJsonPaths({ a: 1, b: 1 }, { a: 2, b: 2 }, 2)
    expect(exact.changes).toHaveLength(2)
    expect(exact.truncated).toBe(false)

    expect(diffJsonPaths({ a: 1 }, { a: 2 }, 0)).toEqual({ changes: [], truncated: true })
    expect(diffJsonPaths({ a: 1 }, { a: 1 }, 0)).toEqual({ changes: [], truncated: false })
  })

  it('sorts keys regardless of insertion order', () => {
    const result = diffJsonPaths({ b: 1, a: 1 }, { b: 2, a: 2 })
    expect(result.changes.map((change) => change.path)).toEqual(['$.a', '$.b'])
  })
})
