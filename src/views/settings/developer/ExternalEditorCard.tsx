import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import { Presence } from '../../../components/Presence'
import { Button, Group, GroupHeader } from '../../../components/ui'
import { errorMessage, useT } from '../../../i18n'
import {
  peekUndo,
  popUndo,
  pushUndo,
  resolveExternalEditorEdit,
  shouldInvalidateOpenFile,
  subscribeUndo,
  undoCount,
  withExternalApplyLock,
  type EditorValidation,
} from '../../../lib/externalEditor'
import {
  devEditorOpen,
  devEditorReadFiles,
  devEditorWrite,
  isTauri,
  type DeveloperEditorKind,
} from '../../../lib/tauri'
import { useSettings, type Settings } from '../../../stores/settings'
import { useSettingsApply, type ApplyOutcome } from './useSettingsApply'

type Translate = (en: string, ko: string) => string

export type { EditorValidation } from '../../../lib/externalEditor'

export interface ExternalEditorViewProps {
  title: string
  description: string
  hint: string
  opened: boolean
  busy: boolean
  status: string
  error: string | null
  canUndo: boolean
  canReset: boolean
  onOpen: () => void
  onOpenWith: () => void
  onUndo: () => void
  onReset: () => void
  confirmDialog?: ReactNode
}

export function ExternalEditorView({
  title,
  description,
  hint,
  opened,
  busy,
  status,
  error,
  canUndo,
  canReset,
  onOpen,
  onOpenWith,
  onUndo,
  onReset,
  confirmDialog,
}: ExternalEditorViewProps) {
  const t = useT()
  return (
    <Group>
      <GroupHeader>{title}</GroupHeader>
      <div className="space-y-3 px-4 pb-4">
        <p className="text-xs leading-relaxed text-ink-3">
          {description}
        </p>
        <p className="text-xs leading-relaxed text-ink-3">{hint}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="primary" disabled={busy} onClick={onOpen}>
            {t('Edit', '편집하기')}
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={onOpenWith}>
            {t('Open with another app', '다른 앱으로 열기')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy || !canUndo}
            onClick={onUndo}
          >
            {t('Revert to previous', '이전으로 되돌리기')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy || !canReset}
            onClick={onReset}
          >
            {t('Reset to original', '원래대로 되돌리기')}
          </Button>
        </div>
        <p className="text-xs leading-relaxed text-ink-3">
          {opened
            ? t(
                'Save the file in the external editor to apply changes automatically.',
                '외부 편집기에서 파일을 저장하면 자동으로 적용됩니다.',
              )
            : t(
                'Edit opens a JSON file in your default app; Open with lets you pick another app.',
                '편집하기는 기본 연결 앱으로 JSON 파일을 열고, 다른 앱으로 열기는 앱을 선택할 수 있습니다.',
              )}
        </p>
        <Presence show={Boolean(error)} role="alert" live="assertive">
          {error && <p className="text-xs text-danger">{error}</p>}
        </Presence>
        <Presence show={Boolean(status)} role="status" live="polite">
          {status && <p className="text-xs text-ink-2">{status}</p>}
        </Presence>
        {confirmDialog}
      </div>
    </Group>
  )
}

export interface ExternalEditorCardProps {
  kind: DeveloperEditorKind
  title: string
  description: string
  hint: string
  serialize: (s: Settings) => string
  validate: (parsed: unknown, current: Settings, t: Translate) => EditorValidation
  reset: (s: Settings) => Settings
}

function errorCode(error: unknown, fallback: string): string {
  return typeof error === 'string' && error ? error : fallback
}

export default function ExternalEditorCard({
  kind,
  title,
  description,
  hint,
  serialize,
  validate,
  reset,
}: ExternalEditorCardProps) {
  const t = useT()
  const currentSnapshot = useSettings((s) => serialize(s))
  const resetSnapshot = useSettings((s) => serialize(reset(s)))
  const { requestApply, confirmDialog } = useSettingsApply()
  const [opened, setOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [, bump] = useReducer((n: number) => n + 1, 0)
  const [, refreshUndo] = useReducer((n: number) => n + 1, 0)
  const busyRef = useRef(false)
  const applyingRef = useRef(false)
  const lastSeenRef = useRef<string | null>(null)
  const baselineRef = useRef<string | null>(null)
  const pollFailuresRef = useRef(0)
  const pollErrorRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const writeCanonical = useCallback(
    async (content: string) => {
      lastSeenRef.current = content
      baselineRef.current = content
      if (!isTauri()) return
      try {
        await devEditorWrite(kind, content)
      } catch {
        // The external file is a convenience copy; the in-memory state is authoritative.
      }
    },
    [kind],
  )

  const importContent = useCallback(
    async (content: string): Promise<ApplyOutcome> =>
      withExternalApplyLock(async () => {
        const edit = resolveExternalEditorEdit(
          content,
          useSettings.getState(),
          serialize,
          validate,
          t,
        )
        if (!edit.ok) {
          if (mountedRef.current) {
            setError(edit.error)
            setStatus('')
          }
          return { ok: false, error: edit.error }
        }
        if (!edit.changed) {
          await writeCanonical(edit.before)
          if (mountedRef.current) {
            setError(null)
            setStatus(t('No changes to apply.', '적용할 변경 사항이 없습니다.'))
          }
          return { ok: true }
        }
        if (mountedRef.current) {
          setError(null)
          setStatus('')
        }
        applyingRef.current = true
        baselineRef.current = edit.canonical
        let outcome: ApplyOutcome
        try {
          outcome = await requestApply(edit.next)
        } finally {
          applyingRef.current = false
        }
        const before = edit.before
        if (!mountedRef.current) return outcome
        if (outcome.ok) {
          pushUndo(kind, before)
          bump()
          const applied = serialize(useSettings.getState())
          await writeCanonical(applied)
          if (mountedRef.current) {
            setStatus(
              t('Applied changes from the external file.', '외부 파일의 변경 사항을 적용했습니다.'),
            )
          }
        } else if (outcome.cancelled) {
          await writeCanonical(before)
          if (mountedRef.current) {
            setStatus(t('Change cancelled.', '변경을 취소했습니다.'))
          }
        } else {
          baselineRef.current = before
          if (mountedRef.current) {
            setError(outcome.error ?? t('Could not apply settings', '설정을 적용할 수 없습니다'))
          }
        }
        return outcome
      }),
    [kind, requestApply, serialize, t, validate, writeCanonical],
  )

  const importRef = useRef(importContent)
  importRef.current = importContent

  useEffect(() => {
    if (!opened || !isTauri()) return
    let cancelled = false
    const poll = async () => {
      if (busyRef.current) return
      busyRef.current = true
      try {
        const files = await devEditorReadFiles()
        if (cancelled) return
        pollFailuresRef.current = 0
        if (pollErrorRef.current) {
          pollErrorRef.current = false
          setError(null)
        }
        const content = files[kind]
        if (content === null || content === lastSeenRef.current) return
        lastSeenRef.current = content
        await importRef.current(content)
      } catch (failure) {
        // A save in progress can briefly lock the file; retry, then surface a persistent failure.
        if (!cancelled) {
          pollFailuresRef.current += 1
          if (pollFailuresRef.current >= 3) {
            pollErrorRef.current = true
            setError(errorMessage(errorCode(failure, 'developer_file')))
          }
        }
      } finally {
        busyRef.current = false
      }
    }
    const timer = setInterval(() => void poll(), 800)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [kind, opened])

  useEffect(() => {
    if (applyingRef.current) return
    if (!shouldInvalidateOpenFile(opened, busy, currentSnapshot, baselineRef.current)) return
    lastSeenRef.current = currentSnapshot
    baselineRef.current = currentSnapshot
    setOpened(false)
    setError(null)
    setStatus(
      t(
        'Settings changed elsewhere. Open the file again to continue.',
        '다른 곳에서 설정이 변경되었습니다. 계속하려면 파일을 다시 여세요.',
      ),
    )
    if (isTauri()) void devEditorWrite(kind, currentSnapshot).catch(() => {})
  }, [busy, currentSnapshot, kind, opened, t])

  useEffect(
    () =>
      subscribeUndo(() => {
        if (!mountedRef.current) return
        lastSeenRef.current = null
        baselineRef.current = null
        pollFailuresRef.current = 0
        pollErrorRef.current = false
        setOpened(false)
        setStatus('')
        setError(null)
        refreshUndo()
      }),
    [],
  )

  const setWorking = (working: boolean) => {
    busyRef.current = working
    if (mountedRef.current) setBusy(working)
  }

  const handleOpen = async (openWith: boolean) => {
    if (busyRef.current) return
    setWorking(true)
    try {
      const content = serialize(useSettings.getState())
      await devEditorOpen(kind, content, openWith)
      if (!mountedRef.current) return
      lastSeenRef.current = content
      baselineRef.current = content
      pollFailuresRef.current = 0
      setOpened(true)
      setError(null)
      setStatus(
        openWith
          ? t('Opened with another app. Save the file to apply changes.', '다른 앱으로 열었습니다. 파일을 저장하면 자동으로 적용됩니다.')
          : t('Opened in the default app. Save the file to apply changes.', '기본 앱으로 열었습니다. 파일을 저장하면 자동으로 적용됩니다.'),
      )
    } catch (failure) {
      if (mountedRef.current) setError(errorMessage(errorCode(failure, 'developer_file')))
    } finally {
      setWorking(false)
    }
  }

  const handleUndo = async () => {
    if (busyRef.current) return
    const target = peekUndo(kind)
    if (target === null) return
    setWorking(true)
    try {
      await withExternalApplyLock(async () => {
        const edit = resolveExternalEditorEdit(
          target,
          useSettings.getState(),
          serialize,
          validate,
          t,
        )
        if (!edit.ok) {
          if (mountedRef.current) setError(edit.error)
          return
        }
        applyingRef.current = true
        let outcome: ApplyOutcome
        try {
          outcome = await requestApply(edit.next)
        } finally {
          applyingRef.current = false
        }
        if (!mountedRef.current) return
        if (outcome.ok) {
          popUndo(kind)
          bump()
          const applied = serialize(useSettings.getState())
          await writeCanonical(applied)
          if (mountedRef.current) {
            setError(null)
            setStatus(t('Reverted to the previous state.', '이전 상태로 되돌렸습니다.'))
          }
        } else if (outcome.cancelled) {
          setStatus(t('Change cancelled.', '변경을 취소했습니다.'))
        } else {
          setError(outcome.error ?? t('Could not apply settings', '설정을 적용할 수 없습니다'))
        }
      })
    } finally {
      setWorking(false)
    }
  }

  const handleReset = async () => {
    if (busyRef.current) return
    setWorking(true)
    try {
      await withExternalApplyLock(async () => {
        const current = useSettings.getState()
        const before = serialize(current)
        const next = reset(current)
        if (serialize(next) === before) return
        applyingRef.current = true
        let outcome: ApplyOutcome
        try {
          outcome = await requestApply(next)
        } finally {
          applyingRef.current = false
        }
        if (!mountedRef.current) return
        if (outcome.ok) {
          pushUndo(kind, before)
          bump()
          const applied = serialize(useSettings.getState())
          await writeCanonical(applied)
          if (mountedRef.current) {
            setError(null)
            setStatus(t('Reset to defaults.', '기본값으로 되돌렸습니다.'))
          }
        } else if (outcome.cancelled) {
          setStatus(t('Change cancelled.', '변경을 취소했습니다.'))
        } else {
          setError(outcome.error ?? t('Could not apply settings', '설정을 적용할 수 없습니다'))
        }
      })
    } finally {
      setWorking(false)
    }
  }

  return (
    <ExternalEditorView
      title={title}
      description={description}
      hint={hint}
      opened={opened}
      busy={busy}
      status={status}
      error={error}
      canUndo={undoCount(kind) > 0}
      canReset={currentSnapshot !== resetSnapshot}
      onOpen={() => void handleOpen(false)}
      onOpenWith={() => void handleOpen(true)}
      onUndo={() => void handleUndo()}
      onReset={() => void handleReset()}
      confirmDialog={confirmDialog}
    />
  )
}
