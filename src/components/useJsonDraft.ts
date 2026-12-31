import { useEffect, useMemo, useReducer, useRef } from 'react'
import {
  checkJson,
  diffJsonPaths,
  formatJson,
  lineGutter,
  type JsonDiffResult,
} from '../lib/jsonDraft'

export type ApplyOutcome =
  | { ok: true }
  | { ok: false; cancelled?: boolean; error?: string }

export interface JsonDraftMessages {
  applied: string
  reset: string
  applyFailed: string
  parseError: (line?: number, column?: number) => string
}

export interface JsonDraftState {
  baseline: string
  text: string
  stale: boolean
  applying: boolean
  applyError: string | null
  status: string
  showDiff: boolean
}

export type JsonDraftAction =
  | { type: 'edit'; text: string }
  | { type: 'format'; text: string }
  | { type: 'reset'; status: string }
  | { type: 'toggleDiff' }
  | { type: 'applyStart' }
  | { type: 'applySuccess'; canonical: string; status: string }
  | { type: 'applyFailed'; error: string | null }
  | { type: 'external'; value: string }

export function initialJsonDraftState(value: string): JsonDraftState {
  return {
    baseline: value,
    text: value,
    stale: false,
    applying: false,
    applyError: null,
    status: '',
    showDiff: false,
  }
}

export function jsonDraftReducer(state: JsonDraftState, action: JsonDraftAction): JsonDraftState {
  switch (action.type) {
    case 'edit': {
      const stale = state.stale && action.text !== state.baseline
      return { ...state, text: action.text, stale, applyError: null, status: '' }
    }
    case 'format':
      return { ...state, text: action.text, applyError: null, status: '' }
    case 'reset':
      return {
        ...state,
        text: state.baseline,
        stale: false,
        applyError: null,
        status: action.status,
      }
    case 'toggleDiff':
      return { ...state, showDiff: !state.showDiff }
    case 'applyStart':
      return { ...state, applying: true, applyError: null, status: '' }
    case 'applySuccess':
      return {
        ...state,
        baseline: action.canonical,
        text: action.canonical,
        stale: false,
        applying: false,
        applyError: null,
        status: action.status,
        showDiff: false,
      }
    case 'applyFailed':
      return {
        ...state,
        applying: false,
        applyError: action.error,
        status: '',
      }
    case 'external': {
      if (action.value === state.baseline) return state
      if (state.text !== state.baseline) {
        return { ...state, baseline: action.value, stale: true, applyError: null, status: '' }
      }
      return {
        ...state,
        baseline: action.value,
        text: action.value,
        stale: false,
        applyError: null,
      }
    }
  }
}

export interface UseJsonDraftOptions {
  value: string
  validate: (parsed: unknown) => string | null
  onApply: (parsed: unknown) => Promise<ApplyOutcome> | ApplyOutcome
  messages: JsonDraftMessages
}

export interface UseJsonDraftResult {
  text: string
  baseline: string
  gutter: number[]
  dirty: boolean
  stale: boolean
  error: string | null
  status: string
  applying: boolean
  showDiff: boolean
  diff: JsonDiffResult
  onTextChange: (text: string) => void
  onFormat: () => void
  onReset: () => void
  onToggleDiff: () => void
  onApply: () => void
  inputDisabled: boolean
  formatDisabled: boolean
  resetDisabled: boolean
  reviewDisabled: boolean
  applyDisabled: boolean
}

const EMPTY_DIFF: JsonDiffResult = { changes: [], truncated: false }

export function useJsonDraft({
  value,
  validate,
  onApply: apply,
  messages,
}: UseJsonDraftOptions): UseJsonDraftResult {
  const [state, dispatch] = useReducer(jsonDraftReducer, value, initialJsonDraftState)
  const valueRef = useRef(value)
  const applyingRef = useRef(false)
  valueRef.current = value

  useEffect(() => {
    dispatch({ type: 'external', value })
  }, [value])

  const checked = useMemo(() => checkJson(state.text), [state.text])
  const parseError = useMemo(
    () => (checked.ok ? null : messages.parseError(checked.line, checked.column)),
    [checked, messages],
  )
  const validationError = useMemo(
    () => (checked.ok ? validate(checked.value) : null),
    [checked, validate],
  )
  const error = parseError ?? validationError ?? state.applyError

  const diff = useMemo(() => {
    if (!checked.ok) return EMPTY_DIFF
    const base = checkJson(state.baseline)
    if (!base.ok) return EMPTY_DIFF
    return diffJsonPaths(base.value, checked.value)
  }, [checked, state.baseline])

  const dirty = state.text !== state.baseline
  const valid = checked.ok && !validationError

  const onTextChange = (text: string) => {
    dispatch({ type: 'edit', text })
  }

  const onFormat = () => {
    if (state.applying || state.stale || !checked.ok) return
    dispatch({ type: 'format', text: formatJson(checked.value) })
  }

  const onReset = () => {
    if (state.applying) return
    dispatch({ type: 'reset', status: messages.reset })
  }

  const onToggleDiff = () => {
    if (state.applying || state.stale || !valid) return
    dispatch({ type: 'toggleDiff' })
  }

  const onApply = () => {
    if (state.applying || state.stale || !dirty || !valid || applyingRef.current) return
    if (!checked.ok) return
    applyingRef.current = true
    dispatch({ type: 'applyStart' })
    void Promise.resolve()
      .then(() => apply(checked.value))
      .then((outcome) => {
        applyingRef.current = false
        if (outcome.ok) {
          dispatch({
            type: 'applySuccess',
            canonical: valueRef.current,
            status: messages.applied,
          })
        } else {
          dispatch({
            type: 'applyFailed',
            error: outcome.cancelled ? null : (outcome.error ?? null),
          })
        }
      })
      .catch(() => {
        applyingRef.current = false
        dispatch({ type: 'applyFailed', error: messages.applyFailed })
      })
  }

  return {
    text: state.text,
    baseline: state.baseline,
    gutter: lineGutter(state.text),
    dirty,
    stale: state.stale,
    error,
    status: state.status,
    applying: state.applying,
    showDiff: state.showDiff,
    diff,
    onTextChange,
    onFormat,
    onReset,
    onToggleDiff,
    onApply,
    inputDisabled: state.applying,
    formatDisabled: state.applying || state.stale || !checked.ok,
    resetDisabled: state.applying || (!dirty && !state.stale),
    reviewDisabled: state.applying || state.stale || !valid,
    applyDisabled: state.applying || state.stale || !dirty || !valid,
  }
}
