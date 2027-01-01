import { useCallback, useEffect, useRef, useState } from 'react'
import { Presence } from '../../../components/Presence'
import { WarningCallout } from '../../../components/WarningCallout'
import { Button, Group, GroupHeader, SegmentedControl } from '../../../components/ui'
import { formatJson } from '../../../lib/jsonDraft'
import { errorMessage, useT } from '../../../i18n'
import { buildPreviewArgs } from '../../../lib/developerSettings'
import { copyText, devPreviewRequest, isTauri, type RequestPreview } from '../../../lib/tauri'
import { useSettings } from '../../../stores/settings'

type Translate = (en: string, ko: string) => string
export type PreviewMode = 'choice' | 'text' | 'free'
export const PREVIEW_MODES = ['choice', 'text', 'free'] as const

function previewModeLabel(mode: PreviewMode, t: Translate): string {
  switch (mode) {
    case 'choice':
      return t('Multiple choice', '객관식')
    case 'text':
      return t('Descriptive', '서술형')
    default:
      return t('Free mode', '자유 모드')
  }
}

export function localizePreviewNote(note: string, t: Translate): string {
  switch (note) {
    case 'Sample cursor/size used':
      return t('Sample cursor/size used', '샘플 커서/크기 사용')
    case 'Image omitted':
      return t('Image omitted', '이미지 생략됨')
    case 'Paraphrase adds an extra request':
      return t('Paraphrase adds an extra request', '패러프레이즈는 요청을 한 번 더 보냅니다')
    case 'No API key needed for loopback endpoint':
      return t(
        'No API key needed for loopback endpoint',
        '루프백 엔드포인트에는 API 키가 필요하지 않습니다',
      )
    case 'No API key stored; request will fail':
      return t(
        'No API key stored; request will fail',
        '저장된 API 키가 없어 실제 요청은 실패합니다',
      )
    default:
      return note
  }
}

function errorCode(error: unknown, fallback: string): string {
  return typeof error === 'string' && error ? error : fallback
}

const preClass =
  'select-text whitespace-pre-wrap break-all rounded-[8px] border border-separator/60 bg-surface-2 p-2.5 font-mono text-[11px] leading-relaxed text-ink-2'

export interface LoadedPreview {
  preview: RequestPreview
  mode: PreviewMode
}

export function RequestPreviewContent({
  loading,
  loaded,
}: {
  loading: boolean
  loaded: LoadedPreview | null
}) {
  const t = useT()
  if (loading) {
    return <p className="text-xs text-ink-3">{t('Building preview…', '미리보기를 만드는 중…')}</p>
  }
  if (!loaded) return null
  return <RequestPreviewView preview={loaded.preview} mode={loaded.mode} />
}

export function RequestPreviewView({
  preview,
  mode,
}: {
  preview: RequestPreview
  mode: PreviewMode
}) {
  const t = useT()
  const none = t('None', '없음')
  const bodyText =
    preview.body === undefined || preview.body === null ? none : formatJson(preview.body)
  const rows: Array<{ label: string; value: string }> = [
    { label: t('Mode', '모드'), value: previewModeLabel(mode, t) },
    { label: t('API', 'API'), value: preview.api || none },
    { label: t('Protocol', '프로토콜'), value: preview.protocol || none },
    {
      label: t('Candidates', '후보'),
      value: preview.candidates.length > 0 ? preview.candidates.join(', ') : none,
    },
    { label: t('Method', '메서드'), value: preview.method || none },
    { label: t('URL', 'URL'), value: preview.url || none },
    { label: t('Stream', '스트림'), value: preview.stream ? t('Yes', '예') : t('No', '아니오') },
    {
      label: t('API key available', 'API 키 사용 가능'),
      value: preview.keyAvailable ? t('Yes', '예') : t('No', '아니오'),
    },
  ]

  return (
    <div className="space-y-3" data-preview-mode={mode}>
      <WarningCallout tone="info" title={t('Safe preview', '안전한 미리보기')}>
        {t(
          'Headers and URLs are redacted, screenshot data is omitted, and no network request is sent.',
          '헤더와 URL은 마스킹되고 이미지 데이터는 생략되며 네트워크 요청을 보내지 않습니다.',
        )}
      </WarningCallout>

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 select-text text-[12px]">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-ink-3">{row.label}</dt>
            <dd className="break-all text-ink-2">{row.value}</dd>
          </div>
        ))}
      </dl>

      <div className="space-y-1.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
          {t('Headers', '헤더')}
        </h4>
        {preview.headers.length === 0 ? (
          <p className="text-xs text-ink-3">{none}</p>
        ) : (
          <ul className="space-y-0.5 select-text font-mono text-[11px] text-ink-2">
            {preview.headers.map((header, index) => (
              <li key={`${header.name}:${index}`} className="break-all">
                <span className="text-ink-3">{header.name}:</span> {header.value}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-1.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
          {t('Prompt', '프롬프트')}
        </h4>
        <pre className={preClass} spellCheck={false}>
          {preview.prompt}
        </pre>
      </div>

      <div className="space-y-1.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
          {t('Request body', '요청 본문')}
        </h4>
        <pre className={preClass} spellCheck={false}>
          {bodyText}
        </pre>
      </div>

      <div className="space-y-1.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
          {t('Notes', '참고')}
        </h4>
        {preview.notes.length === 0 ? (
          <p className="text-xs text-ink-3">{none}</p>
        ) : (
          <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-2">
            {preview.notes.map((note, index) => (
              <li key={`${note}:${index}`}>{localizePreviewNote(note, t)}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function RequestPreviewSectionLive() {
  const t = useT()
  const [mode, setMode] = useState<PreviewMode>('choice')
  const [loaded, setLoaded] = useState<LoadedPreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const mountedRef = useRef(true)
  const requestRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const load = useCallback(async (targetMode: PreviewMode) => {
    if (!isTauri()) return
    const requestId = ++requestRef.current
    setLoading(true)
    setError(null)
    setLoaded(null)
    try {
      const next = await devPreviewRequest(buildPreviewArgs(useSettings.getState(), targetMode))
      if (!mountedRef.current || requestId !== requestRef.current) return
      setLoaded({ preview: next, mode: targetMode })
    } catch (failure) {
      if (!mountedRef.current || requestId !== requestRef.current) return
      setError(errorCode(failure, 'config'))
    } finally {
      if (mountedRef.current && requestId === requestRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(mode)
  }, [mode, load])

  const handleCopy = async () => {
    if (!loaded) return
    setError(null)
    setNotice('')
    try {
      await copyText(formatJson(loaded.preview))
      if (mountedRef.current) {
        setNotice(t('Preview copied.', '미리보기를 복사했습니다.'))
      }
    } catch (failure) {
      if (mountedRef.current) setError(errorCode(failure, 'clipboard'))
    }
  }

  return (
    <Group>
      <GroupHeader>{t('Request preview', '요청 미리보기')}</GroupHeader>
      <div className="space-y-3 px-4 pb-4">
        <p className="text-xs leading-relaxed text-ink-3">
          {t(
            'Builds the request with the real builder. Headers and URLs are redacted, images are omitted, and no network request is sent.',
            '실제 빌더로 요청을 구성합니다. 헤더와 URL은 마스킹되고 이미지는 생략되며 네트워크 요청을 보내지 않습니다.',
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            label={t('Preview mode', '미리보기 모드')}
            value={mode}
            options={PREVIEW_MODES.map((item) => ({
              value: item,
              label: previewModeLabel(item, t),
            }))}
            onChange={(value) => {
              if (value === mode) return
              setNotice('')
              setLoading(true)
              setError(null)
              setLoaded(null)
              setMode(value)
            }}
          />
          <Button
            type="button"
            variant="secondary"
            disabled={loading}
            onClick={() => void load(mode)}
          >
            {loading ? t('Loading…', '불러오는 중…') : t('Refresh preview', '미리보기 새로고침')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!loaded || loading}
            onClick={() => void handleCopy()}
          >
            {t('Copy preview', '미리보기 복사')}
          </Button>
        </div>

        <Presence show={Boolean(error)} role="alert" live="assertive">
          {error && (
            <WarningCallout tone="danger" title={t('Preview error', '미리보기 오류')}>
              {errorMessage(error)}
            </WarningCallout>
          )}
        </Presence>
        <Presence show={Boolean(notice)} role="status" live="polite">
          <p className="text-xs text-ink-2">{notice}</p>
        </Presence>

        <RequestPreviewContent loading={loading} loaded={loaded} />
      </div>
    </Group>
  )
}

export default function RequestPreviewSection() {
  const t = useT()
  if (!isTauri()) {
    return (
      <Group>
        <GroupHeader>{t('Request preview', '요청 미리보기')}</GroupHeader>
        <div className="px-4 pb-4">
          <p className="text-xs leading-relaxed text-ink-3">
            {t(
              'Run this in the Cue app to preview requests.',
              'Cue 앱에서 실행하면 요청 미리보기를 볼 수 있습니다.',
            )}
          </p>
        </div>
      </Group>
    )
  }
  return <RequestPreviewSectionLive />
}
