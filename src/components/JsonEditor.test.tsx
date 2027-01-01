import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import JsonEditor, { type JsonEditorLabels } from './JsonEditor'
import { JsonEditorView, type JsonEditorViewProps } from './JsonEditorView'
import { initialJsonDraftState, jsonDraftReducer } from './useJsonDraft'
import { WarningCallout } from './WarningCallout'

const labels: JsonEditorLabels = {
  format: 'Format',
  reset: 'Reset',
  review: 'Review changes',
  apply: 'Apply',
  stale: 'Value changed elsewhere. Reset to the current value to continue.',
  noChanges: 'No changes',
  truncated: 'The change list is truncated.',
  added: 'Added',
  removed: 'Removed',
  changed: 'Changed',
  before: 'Before',
  after: 'After',
}

const emptyDiff = { changes: [], truncated: false }

function viewProps(overrides: Partial<JsonEditorViewProps> = {}): JsonEditorViewProps {
  return {
    label: 'Settings JSON',
    text: '{\n  "a": 1\n}',
    gutter: [1, 2, 3],
    error: null,
    status: '',
    stale: false,
    dirty: false,
    diff: emptyDiff,
    showDiff: false,
    labels,
    hint: 'Edit carefully.',
    minRows: 6,
    onTextChange: vi.fn(),
    onFormat: vi.fn(),
    onReset: vi.fn(),
    onToggleDiff: vi.fn(),
    onApply: vi.fn(),
    ...overrides,
  }
}

function textareaTag(html: string): string {
  const tag = /<textarea[^>]*>/.exec(html)?.[0]
  expect(tag).toBeTruthy()
  return tag!
}

function attr(tag: string, name: string): string | undefined {
  return new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1]
}

function buttonTag(html: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const tag = new RegExp(`<button[^>]*>[^<]*${escaped}[^<]*</button>`).exec(html)?.[0]
  expect(tag).toBeTruthy()
  return tag!
}

function isDisabled(html: string, label: string): boolean {
  return /\sdisabled=""/.test(buttonTag(html, label))
}

describe('JsonEditorView', () => {
  it('renders an accessible labelled editor with gutter and attributes', () => {
    const html = renderToStaticMarkup(<JsonEditorView {...viewProps()} />)
    const tag = textareaTag(html)
    const labelFor = /<label[^>]*for="([^"]+)"[^>]*>/.exec(html)?.[1]
    const id = attr(tag, 'id')
    expect(id).toBeTruthy()
    expect(labelFor).toBe(id)
    expect(html).toContain('Settings JSON')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('>1</div>')
    expect(html).toContain('>3</div>')
    expect(tag).toContain('wrap="off"')
    expect(tag.toLowerCase()).toContain('spellcheck="false"')
    expect(tag.toLowerCase()).toContain('autocapitalize="off"')
    expect(tag.toLowerCase()).toContain('autocorrect="off"')
    expect(tag).toMatch(/class="[^"]*select-text/)
    expect(tag).toContain('rows="6"')
    expect(tag).toContain('aria-invalid="false"')
    expect(attr(tag, 'aria-describedby')).toBe(`${id}-hint`)
    expect(html).toContain('Edit carefully.')
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('Format')
    expect(html).toContain('Reset')
    expect(html).toContain('Review changes')
    expect(html).toContain('Apply')
    expect(html).toMatch(/"a": 1|&quot;a&quot;: 1/)
  })

  it('shows the hint and error ids together and marks the textarea invalid', () => {
    const html = renderToStaticMarkup(
      <JsonEditorView
        {...viewProps({
          error: 'Invalid JSON at line 2, column 3',
          status: 'Applied',
        })}
      />,
    )
    const tag = textareaTag(html)
    const id = attr(tag, 'id')!
    expect(tag).toContain('aria-invalid="true"')
    expect(attr(tag, 'aria-describedby')).toBe(`${id}-hint ${id}-error`)
    expect(html).toContain('Invalid JSON at line 2, column 3')
    expect(html).toContain('Applied')
    expect(html).toMatch(new RegExp(`id="${id}-hint"`))
    expect(html).toMatch(new RegExp(`id="${id}-error"`))
  })

  it('shows stale notice and disabled flags', () => {
    const html = renderToStaticMarkup(
      <JsonEditorView
        {...viewProps({
          stale: true,
          dirty: true,
          formatDisabled: true,
          reviewDisabled: true,
          applyDisabled: true,
        })}
      />,
    )
    expect(html).toContain('Value changed elsewhere. Reset to the current value to continue.')
    const tag = textareaTag(html)
    const id = attr(tag, 'id')!
    expect(attr(tag, 'aria-describedby')).toBe(`${id}-hint ${id}-stale`)
    const staleBlock = new RegExp(`<div[^>]*id="${id}-stale"[^>]*>`).exec(html)?.[0]
    expect(staleBlock).toBeTruthy()
    expect(staleBlock).toContain('aria-live="polite"')
    expect(isDisabled(html, 'Format')).toBe(true)
    expect(isDisabled(html, 'Review changes')).toBe(true)
    expect(isDisabled(html, 'Apply')).toBe(true)
    expect(isDisabled(html, 'Reset')).toBe(false)
  })

  it('renders diff rows, kinds, previews, and the truncated notice', () => {
    const html = renderToStaticMarkup(
      <JsonEditorView
        {...viewProps({
          showDiff: true,
          diff: {
            changes: [
              { path: '$.provider.model', kind: 'changed', before: 'old', after: 'new' },
              { path: '$.newKey', kind: 'added', after: '1' },
              { path: '$.oldKey', kind: 'removed', before: '2' },
            ],
            truncated: true,
          },
        })}
      />,
    )
    expect(html).toContain('$.provider.model')
    expect(html).toContain('$.newKey')
    expect(html).toContain('$.oldKey')
    expect(html).toContain('Changed')
    expect(html).toContain('Added')
    expect(html).toContain('Removed')
    expect(html).toContain('Before')
    expect(html).toContain('After')
    expect(html).toContain('old')
    expect(html).toContain('new')
    expect(html).toContain('The change list is truncated.')
    expect(html).toContain('aria-pressed="true"')
  })

  it('renders a no-changes message when the diff is empty', () => {
    const html = renderToStaticMarkup(
      <JsonEditorView {...viewProps({ showDiff: true, diff: emptyDiff })} />,
    )
    expect(html).toContain('No changes')
    expect(html).not.toContain('The change list is truncated.')
  })
})

describe('WarningCallout', () => {
  it('renders a warning callout with title, children, actions, and role', () => {
    const html = renderToStaticMarkup(
      <WarningCallout title="Careful" actions={<button type="button">Fix</button>}>
        <p>Something to know.</p>
      </WarningCallout>,
    )
    expect(html).toContain('role="note"')
    expect(html).toContain('border-warning/20')
    expect(html).toContain('bg-warning/10')
    expect(html).toContain('text-warning')
    expect(html).toContain('Careful')
    expect(html).toContain('Something to know.')
    expect(html).toContain('Fix')
    expect(html).toContain('<svg')
  })

  it('supports danger and info tones', () => {
    const danger = renderToStaticMarkup(
      <WarningCallout tone="danger" title="Danger">
        Body
      </WarningCallout>,
    )
    expect(danger).toContain('role="note"')
    expect(danger).toContain('border-danger/20')
    expect(danger).toContain('bg-danger/10')
    expect(danger).toContain('text-danger')
    expect(danger).toContain('Danger')

    const info = renderToStaticMarkup(
      <WarningCallout tone="info" title="Info" className="extra">
        Body
      </WarningCallout>,
    )
    expect(info).toContain('role="note"')
    expect(info).toContain('Info')
    expect(info).toContain('extra')
  })
})

describe('JsonEditor', () => {
  it('renders the initial draft with localized controls', () => {
    const html = renderToStaticMarkup(
      <JsonEditor
        label="설정 JSON"
        value={'{\n  "preset": "custom"\n}'}
        validate={() => null}
        onApply={() => ({ ok: true })}
        hint="직접 편집합니다."
        minRows={8}
      />,
    )
    expect(html).toContain('설정 JSON')
    expect(html).toContain('직접 편집합니다.')
    expect(html).toContain('rows="8"')
    expect(html).toContain('포맷')
    expect(html).toContain('되돌리기')
    expect(html).toContain('변경 사항 비교')
    expect(html).toContain('적용')
    expect(isDisabled(html, '적용')).toBe(true)
    expect(isDisabled(html, '되돌리기')).toBe(true)
    expect(html).toMatch(/preset/)
  })

  it('shows localized parse errors without leaking raw engine messages', () => {
    const withPosition = renderToStaticMarkup(
      <JsonEditor
        label="JSON"
        value={'{\n  "a": 1,\n}'}
        validate={() => null}
        onApply={() => ({ ok: true })}
      />,
    )
    expect(withPosition).toContain('JSON 오류: 3행 1열')
    expect(withPosition).toContain('aria-invalid="true"')
    expect(withPosition).not.toContain('Expected')

    const endOfInput = renderToStaticMarkup(
      <JsonEditor
        label="JSON"
        value=""
        validate={() => null}
        onApply={() => ({ ok: true })}
      />,
    )
    expect(endOfInput).toContain('JSON 형식이 올바르지 않습니다')
    expect(endOfInput).toContain('aria-invalid="true"')
    expect(endOfInput).not.toContain('Unexpected')
  })
})

describe('jsonDraftReducer', () => {
  it('rebases clean drafts when the external value changes', () => {
    const initial = initialJsonDraftState('{"a":1}')
    expect(initial).toEqual({
      baseline: '{"a":1}',
      text: '{"a":1}',
      stale: false,
      applying: false,
      applyError: null,
      status: '',
      showDiff: false,
    })
    const next = jsonDraftReducer(initial, { type: 'external', value: '{"a":2}' })
    expect(next).toMatchObject({
      baseline: '{"a":2}',
      text: '{"a":2}',
      stale: false,
    })
    expect(jsonDraftReducer(next, { type: 'external', value: '{"a":2}' })).toBe(next)
  })

  it('marks a dirty draft stale without overwriting it when the external value changes', () => {
    const initial = initialJsonDraftState('{"a":1}')
    const edited = jsonDraftReducer(initial, { type: 'edit', text: '{"a":9}' })
    const stale = jsonDraftReducer(edited, { type: 'external', value: '{"a":2}' })
    expect(stale).toMatchObject({
      baseline: '{"a":2}',
      text: '{"a":9}',
      stale: true,
    })
    const stillStale = jsonDraftReducer(stale, { type: 'external', value: '{"a":3}' })
    expect(stillStale).toMatchObject({
      baseline: '{"a":3}',
      text: '{"a":9}',
      stale: true,
    })
    const cleared = jsonDraftReducer(stillStale, { type: 'edit', text: '{"a":3}' })
    expect(cleared.stale).toBe(false)
    const reset = jsonDraftReducer(stale, { type: 'reset', status: 'Reset done' })
    expect(reset).toMatchObject({
      baseline: '{"a":2}',
      text: '{"a":2}',
      stale: false,
      status: 'Reset done',
    })
  })

  it('marking clean on apply success aligns to the canonical value passed by the parent', () => {
    const initial = initialJsonDraftState('{"a":1}')
    const edited = jsonDraftReducer(initial, { type: 'edit', text: '{\n  "a": 99\n}' })
    const starting = jsonDraftReducer(edited, { type: 'applyStart' })
    expect(starting.applying).toBe(true)
    const done = jsonDraftReducer(starting, {
      type: 'applySuccess',
      canonical: '{"a":2}',
      status: 'Applied',
    })
    expect(done).toEqual({
      baseline: '{"a":2}',
      text: '{"a":2}',
      stale: false,
      applying: false,
      applyError: null,
      status: 'Applied',
      showDiff: false,
    })
  })

  it('keeps the draft and reports errors when apply fails or is cancelled', () => {
    const initial = initialJsonDraftState('{"a":1}')
    const edited = jsonDraftReducer(initial, { type: 'edit', text: '{"a":9}' })
    const starting = jsonDraftReducer(edited, { type: 'applyStart' })
    const failed = jsonDraftReducer(starting, { type: 'applyFailed', error: 'Nope' })
    expect(failed).toMatchObject({
      baseline: '{"a":1}',
      text: '{"a":9}',
      applying: false,
      applyError: 'Nope',
      status: '',
    })
    const cancelled = jsonDraftReducer(starting, { type: 'applyFailed', error: null })
    expect(cancelled).toMatchObject({
      baseline: '{"a":1}',
      text: '{"a":9}',
      applying: false,
      applyError: null,
      status: '',
    })
    const retried = jsonDraftReducer(failed, { type: 'edit', text: '{"a":10}' })
    expect(retried.applyError).toBeNull()
  })

  it('formats the draft without applying it and resets to the current baseline', () => {
    const initial = initialJsonDraftState('{\n  "a": 1\n}')
    const formatted = jsonDraftReducer(initial, {
      type: 'format',
      text: '{\n  "a": 2\n}',
    })
    expect(formatted.baseline).toBe('{\n  "a": 1\n}')
    expect(formatted.text).toBe('{\n  "a": 2\n}')
    const toggled = jsonDraftReducer(formatted, { type: 'toggleDiff' })
    expect(toggled.showDiff).toBe(true)
    const reset = jsonDraftReducer(toggled, { type: 'reset', status: 'Reset' })
    expect(reset).toMatchObject({
      baseline: '{\n  "a": 1\n}',
      text: '{\n  "a": 1\n}',
      stale: false,
      status: 'Reset',
    })
  })
})
