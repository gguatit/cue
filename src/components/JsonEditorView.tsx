import { useId, useRef } from 'react'
import type { UIEvent } from 'react'
import type { JsonChange, JsonDiffResult } from '../lib/jsonDraft'
import { Button } from './ui'
import { WarningCallout } from './WarningCallout'

export interface JsonEditorLabels {
  format: string
  reset: string
  review: string
  apply: string
  stale: string
  noChanges: string
  truncated: string
  added: string
  removed: string
  changed: string
  before: string
  after: string
}

export interface JsonEditorViewProps {
  label: string
  text: string
  gutter: number[]
  error: string | null
  status: string
  stale: boolean
  dirty: boolean
  diff: JsonDiffResult
  showDiff: boolean
  hint?: string
  minRows?: number
  labels: JsonEditorLabels
  inputDisabled?: boolean
  formatDisabled?: boolean
  resetDisabled?: boolean
  reviewDisabled?: boolean
  applyDisabled?: boolean
  onTextChange: (text: string) => void
  onFormat: () => void
  onReset: () => void
  onToggleDiff: () => void
  onApply: () => void
}

const KIND_CLASS: Record<JsonChange['kind'], string> = {
  added: 'bg-success/15 text-success',
  removed: 'bg-danger/15 text-danger',
  changed: 'bg-warning/15 text-warning',
}

export function JsonEditorView({
  label,
  text,
  gutter,
  error,
  status,
  stale,
  dirty,
  diff,
  showDiff,
  hint,
  minRows = 12,
  labels,
  inputDisabled = false,
  formatDisabled = false,
  resetDisabled = false,
  reviewDisabled = false,
  applyDisabled = false,
  onTextChange,
  onFormat,
  onReset,
  onToggleDiff,
  onApply,
}: JsonEditorViewProps) {
  const id = useId()
  const gutterRef = useRef<HTMLDivElement>(null)
  const describedBy = [
    hint ? `${id}-hint` : null,
    stale ? `${id}-stale` : null,
    error ? `${id}-error` : null,
  ]
    .filter(Boolean)
    .join(' ')

  const syncGutterScroll = (event: UIEvent<HTMLTextAreaElement>) => {
    if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop
  }

  return (
    <div className="space-y-2" data-dirty={dirty ? 'true' : 'false'} data-stale={stale ? 'true' : 'false'}>
      <label htmlFor={id} className="block text-[12px] font-medium text-ink-2">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-ink-3">
          {hint}
        </p>
      )}
      {stale && (
        <div id={`${id}-stale`} aria-live="polite">
          <WarningCallout tone="warning" title={labels.stale} />
        </div>
      )}
      <div className="flex overflow-hidden rounded-[10px] border border-separator/80 bg-surface-2 focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accent/15">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="shrink-0 select-none overflow-hidden border-r border-separator/70 bg-surface-2/60 px-2 py-2 text-right font-mono text-[12px] leading-5 text-ink-3"
        >
          {gutter.map((line) => (
            <div key={line} className="h-5 leading-5">
              {line}
            </div>
          ))}
        </div>
        <textarea
          id={id}
          value={text}
          rows={minRows}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          disabled={inputDisabled}
          aria-invalid={error ? true : false}
          aria-describedby={describedBy || undefined}
          onChange={(event) => onTextChange(event.target.value)}
          onScroll={syncGutterScroll}
          className="min-w-0 flex-1 resize-y overflow-auto bg-transparent px-3 py-2 font-mono text-[12px] leading-5 text-ink outline-none select-text disabled:cursor-not-allowed disabled:opacity-60"
        />
      </div>
      <div aria-live="polite" className="min-h-4 space-y-1">
        {status && <p className="text-xs text-ink-3">{status}</p>}
        {error && (
          <p id={`${id}-error`} className="text-xs leading-relaxed text-danger">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={onFormat} disabled={formatDisabled}>
          {labels.format}
        </Button>
        <Button type="button" variant="secondary" onClick={onReset} disabled={resetDisabled}>
          {labels.reset}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={onToggleDiff}
          disabled={reviewDisabled}
          aria-pressed={showDiff}
        >
          {labels.review}
        </Button>
        <div className="ml-auto">
          <Button type="button" variant="primary" onClick={onApply} disabled={applyDisabled}>
            {labels.apply}
          </Button>
        </div>
      </div>
      {showDiff && (
        <div className="rounded-[10px] border border-separator/70 bg-surface/60 p-2.5">
          {diff.changes.length === 0 ? (
            <p className="text-xs text-ink-3">{labels.noChanges}</p>
          ) : (
            <ul className="space-y-1.5">
              {diff.changes.map((change, index) => (
                <li
                  key={`${change.kind}:${change.path}:${index}`}
                  className="rounded-[8px] bg-surface-2/70 px-2.5 py-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-medium ${KIND_CLASS[change.kind]}`}
                    >
                      {labels[change.kind]}
                    </span>
                    <code className="select-text break-all font-mono text-[12px] text-ink">
                      {change.path}
                    </code>
                  </div>
                  <div className="mt-1 space-y-0.5 font-mono text-[11.5px] leading-relaxed">
                    {change.before !== undefined && (
                      <p className="select-text break-all text-danger">
                        <span className="mr-1.5 font-sans text-ink-3">{labels.before}</span>
                        {change.before}
                      </p>
                    )}
                    {change.after !== undefined && (
                      <p className="select-text break-all text-success">
                        <span className="mr-1.5 font-sans text-ink-3">{labels.after}</span>
                        {change.after}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {diff.truncated && <p className="mt-2 text-xs text-warning">{labels.truncated}</p>}
        </div>
      )}
    </div>
  )
}
