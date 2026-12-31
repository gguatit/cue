import { useT } from '../i18n'
import { JsonEditorView, type JsonEditorLabels } from './JsonEditorView'
import { useJsonDraft, type ApplyOutcome, type JsonDraftMessages } from './useJsonDraft'

export type { ApplyOutcome, JsonEditorLabels }

export interface JsonEditorProps {
  label: string
  value: string
  validate: (parsed: unknown) => string | null
  onApply: (parsed: unknown) => Promise<ApplyOutcome> | ApplyOutcome
  hint?: string
  minRows?: number
}

export function JsonEditor({ label, value, validate, onApply, hint, minRows }: JsonEditorProps) {
  const t = useT()
  const messages: JsonDraftMessages = {
    applied: t('Applied', '적용되었습니다'),
    reset: t('Reset to the current value', '현재 값으로 되돌렸습니다'),
    applyFailed: t('Could not apply changes', '변경 사항을 적용하지 못했습니다'),
    parseError: (line, column) =>
      line !== undefined && column !== undefined
        ? t('Invalid JSON at line {line}, column {column}', 'JSON 오류: {line}행 {column}열')
            .replace('{line}', String(line))
            .replace('{column}', String(column))
        : t('Invalid JSON', 'JSON 형식이 올바르지 않습니다'),
  }
  const labels: JsonEditorLabels = {
    format: t('Format', '포맷'),
    reset: t('Reset', '되돌리기'),
    review: t('Review changes', '변경 사항 비교'),
    apply: t('Apply', '적용'),
    stale: t('The value changed elsewhere. Your draft was kept. Reset to the current value to continue.', '값이 다른 곳에서 변경되었습니다. 편집 중인 내용은 유지됩니다. 계속하려면 현재 값으로 되돌리세요.'),
    noChanges: t('No changes', '변경 사항이 없습니다'),
    truncated: t('The change list is truncated.', '변경 목록이 일부만 표시됩니다.'),
    added: t('Added', '추가'),
    removed: t('Removed', '삭제'),
    changed: t('Changed', '변경'),
    before: t('Before', '이전'),
    after: t('After', '이후'),
  }
  const draft = useJsonDraft({ value, validate, onApply, messages })

  return (
    <JsonEditorView
      label={label}
      text={draft.text}
      gutter={draft.gutter}
      error={draft.error}
      status={draft.status}
      stale={draft.stale}
      dirty={draft.dirty}
      diff={draft.diff}
      showDiff={draft.showDiff}
      hint={hint}
      minRows={minRows}
      labels={labels}
      inputDisabled={draft.inputDisabled}
      formatDisabled={draft.formatDisabled}
      resetDisabled={draft.resetDisabled}
      reviewDisabled={draft.reviewDisabled}
      applyDisabled={draft.applyDisabled}
      onTextChange={draft.onTextChange}
      onFormat={draft.onFormat}
      onReset={draft.onReset}
      onToggleDiff={draft.onToggleDiff}
      onApply={draft.onApply}
    />
  )
}

export default JsonEditor
