import { Button } from '../../../components/ui'
import { errorMessage, useT } from '../../../i18n'
import {
  extractTraceImages,
  formatDuration,
  prettyJson,
  stripTraceImagesFromEntry,
  type TraceEntry,
} from '../../../lib/developerTrace'

export interface TraceDetailProps {
  entry: TraceEntry
  onCopy?: () => void
}

function formatTimestamp(ms: number): string | null {
  if (!Number.isFinite(ms)) return null
  try {
    return new Date(ms).toISOString()
  } catch {
    return null
  }
}

function preClass(): string {
  return 'select-text whitespace-pre-wrap break-all rounded-[8px] border border-separator/60 bg-surface-2 p-2.5 font-mono text-[11px] leading-relaxed text-ink-2'
}

export function TraceDetail({ entry, onCopy }: TraceDetailProps) {
  const t = useT()
  const none = t('None', '없음')
  const images = entry.imageIncluded ? extractTraceImages(entry) : []
  const display = stripTraceImagesFromEntry(entry)
  const headers = display.requestHeaders
    .map((header) => `${header.name}: ${header.value}`)
    .join('\n')
  const requestBody = display.requestBody === null ? null : prettyJson(display.requestBody)
  const responseBody = display.responseBody === null ? null : prettyJson(display.responseBody)
  const timestamp = formatTimestamp(display.timestampMs)

  const rows: Array<{ label: string; value: string }> = [
    { label: t('Kind', '종류'), value: display.kind },
    { label: t('Preset', '프리셋'), value: display.preset || none },
    { label: t('Model', '모델'), value: display.model || none },
    { label: t('API', 'API'), value: display.api || none },
    { label: t('Method', '메서드'), value: display.method || none },
    { label: t('URL', 'URL'), value: display.url || none },
    {
      label: t('Status', '상태'),
      value: display.status === null ? none : String(display.status),
    },
    { label: t('Duration', '소요 시간'), value: formatDuration(display.durationMs) },
    { label: t('Time', '시간'), value: timestamp ?? none },
  ]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-ink">
          {t('Trace entry #{seq}', '트레이스 항목 #{seq}').replace('{seq}', String(entry.seq))}
        </h3>
        {onCopy && (
          <Button type="button" variant="secondary" onClick={onCopy}>
            {t('Copy entry', '항목 복사')}
          </Button>
        )}
      </div>

      {display.error !== null && display.error !== '' && (
        <div className="rounded-[8px] border border-danger/20 bg-danger/10 px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-danger">
            {t('Error', '오류')}
          </p>
          <p className="mt-0.5 select-text break-all text-xs text-danger">
            {errorMessage(display.error)}
          </p>
        </div>
      )}

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 select-text text-[12px]">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-ink-3">{row.label}</dt>
            <dd className="break-all text-ink-2">{row.value}</dd>
          </div>
        ))}
      </dl>

      {images.length > 0 && (
        <div className="space-y-1.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
            {t('Captured image', '캡처 이미지')}
          </h4>
          <div className="flex flex-wrap gap-2">
            {images.map((url, index) => (
              <img
                key={index}
                src={url}
                alt={t('Captured image', '캡처 이미지')}
                className="max-h-48 max-w-full rounded-[8px] border border-separator/70 object-contain"
              />
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
          {t('Request headers', '요청 헤더')}
        </h4>
        {headers ? (
          <pre className={preClass()} spellCheck={false}>
            {headers}
          </pre>
        ) : (
          <p className="text-xs text-ink-3">{none}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
            {t('Request body', '요청 본문')}
          </h4>
          {display.requestTruncated && (
            <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">
              {t('Truncated', '잘림')}
            </span>
          )}
        </div>
        {requestBody !== null ? (
          <pre className={preClass()} spellCheck={false}>
            {requestBody}
          </pre>
        ) : (
          <p className="text-xs text-ink-3">{none}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
            {t('Response body', '응답 본문')}
          </h4>
          {display.responseTruncated && (
            <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">
              {t('Truncated', '잘림')}
            </span>
          )}
        </div>
        {responseBody !== null ? (
          <pre className={preClass()} spellCheck={false}>
            {responseBody}
          </pre>
        ) : (
          <p className="text-xs text-ink-3">{none}</p>
        )}
      </div>
    </div>
  )
}

export default TraceDetail
