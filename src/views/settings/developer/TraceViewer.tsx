import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Presence } from '../../../components/Presence'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { WarningCallout } from '../../../components/WarningCallout'
import {
  Button,
  Field,
  Group,
  GroupHeader,
  Input,
  SegmentedControl,
  Toggle,
} from '../../../components/ui'
import { errorMessage, useT } from '../../../i18n'
import {
  applyTraceScreenshotSetting,
  buildTraceExport,
  clearTraceSnapshotEntries,
  filterTraceEntries,
  formatDuration,
  prettyJson,
  stripTraceImagesFromEntry,
  type TraceEntry,
  type TraceSnapshot,
  type TraceStatusFilter,
} from '../../../lib/developerTrace'
import {
  copyText,
  devTraceClear,
  devTraceList,
  isTauri,
} from '../../../lib/tauri'
import { formatBytes } from '../../../lib/updates'
import { useAnswer } from '../../../stores/answer'
import { useSettings, type DeveloperSettings } from '../../../stores/settings'
import { TraceDetail } from './TraceDetail'

export type TraceNotice = '' | 'copied' | 'exported' | 'cleared'

const POLL_MS = 3000
const SCREENSHOT_POLL_MS = 5000

export interface TraceViewerViewProps {
  rawLog: DeveloperSettings['rawLog']
  snapshot: TraceSnapshot | null
  loading: boolean
  error: string | null
  notice: TraceNotice
  search: string
  statusFilter: TraceStatusFilter
  selectedSeq: number | null
  paused: boolean
  confirmingClear: boolean
  clearBusy: boolean
  onCaptureChange: (enabled: boolean) => void
  onScreenshotsChange: (enabled: boolean) => void
  onPausedChange: (paused: boolean) => void
  onSearchChange: (value: string) => void
  onStatusFilterChange: (value: TraceStatusFilter) => void
  onSelect: (seq: number) => void
  onRefresh: () => void
  onCopy: (entry: TraceEntry) => void
  onExport: (mode: 'visible' | 'all') => void
  onClearRequest: () => void
  onClearCancel: () => void
  onClearConfirm: () => void
}

function errorCode(error: unknown, fallback: string): string {
  return typeof error === 'string' && error ? error : fallback
}

export type ScreenshotTransition = 'none' | 'strip' | 'refresh'

export function screenshotTransition(
  previous: boolean,
  next: boolean,
  enabled: boolean,
  paused: boolean,
  tauri: boolean,
): ScreenshotTransition {
  if (previous === next) return 'none'
  if (!next) return 'strip'
  return enabled && !paused && tauri ? 'refresh' : 'none'
}

export function shouldRefreshAfterTraceInvalidation(enabled: boolean, tauri: boolean): boolean {
  return enabled && tauri
}

export function TraceViewerView({
  rawLog,
  snapshot,
  loading,
  error,
  notice,
  search,
  statusFilter,
  selectedSeq,
  paused,
  confirmingClear,
  clearBusy,
  onCaptureChange,
  onScreenshotsChange,
  onPausedChange,
  onSearchChange,
  onStatusFilterChange,
  onSelect,
  onRefresh,
  onCopy,
  onExport,
  onClearRequest,
  onClearCancel,
  onClearConfirm,
}: TraceViewerViewProps) {
  const t = useT()
  const none = t('None', '없음')
  const visibleEntries = filterTraceEntries(snapshot?.entries ?? [], search, statusFilter)
  const active =
    visibleEntries.find((item) => item.seq === selectedSeq) ?? visibleEntries[0] ?? null
  const noticeText =
    notice === 'copied'
      ? t('Trace entry copied with images removed.', '트레이스 항목을 복사했습니다. 이미지는 제거되었습니다.')
      : notice === 'exported'
        ? t('Trace exported as cue-trace.json with images removed.', '트레이스를 cue-trace.json 파일로 내보냈습니다. 이미지는 제거되었습니다.')
        : notice === 'cleared'
          ? t('Trace cleared.', '트레이스를 비웠습니다.')
          : ''

  let content: ReactNode
  if (!rawLog.enabled) {
    content = (
      <WarningCallout
        tone="info"
        title={t('Raw trace capture is off', '원시 트레이스 캡처가 꺼져 있습니다')}
      >
        {t('Turn on Capture raw trace to record AI requests.', 'AI 요청을 기록하려면 원시 트레이스 캡처를 켜세요.')}
      </WarningCallout>
    )
  } else if (loading && snapshot === null) {
    content = <p className="text-xs text-ink-3">{t('Loading trace…', '트레이스를 불러오는 중…')}</p>
  } else {
    content = (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
          <span>
            {t('{visible} of {total} entries', '전체 {total}개 중 {visible}개 항목')
              .replace('{visible}', String(visibleEntries.length))
              .replace('{total}', String(snapshot?.entries.length ?? 0))}
          </span>
          <span>
            {t('{bytes} in memory', '메모리 {bytes}').replace(
              '{bytes}',
              formatBytes(snapshot?.totalBytes ?? 0),
            )}
          </span>
          <span>
            {t('Max {count} entries', '최대 {count}개 항목').replace(
              '{count}',
              String(snapshot?.maxEntries ?? rawLog.maxEntries),
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[180px] flex-1">
            <Field label={t('Search', '검색')}>
              <Input
                type="search"
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder={t('Filter by model, URL, header, or body', '모델, URL, 헤더, 본문으로 필터')}
                spellCheck={false}
              />
            </Field>
          </div>
          <SegmentedControl
            label={t('Status filter', '상태 필터')}
            value={statusFilter}
            options={[
              { value: 'all', label: t('All', '전체') },
              { value: 'ok', label: t('OK', '정상') },
              { value: 'error', label: t('Errors', '오류') },
            ]}
            onChange={onStatusFilterChange}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={loading}
              onClick={onRefresh}
            >
              {loading ? t('Refreshing…', '새로고침 중…') : t('Refresh', '새로고침')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={!active}
              onClick={() => active && onCopy(active)}
            >
              {t('Copy selected', '선택 항목 복사')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={visibleEntries.length === 0}
              onClick={() => onExport('visible')}
            >
              {t('Export visible', '표시 항목 내보내기')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={(snapshot?.entries.length ?? 0) === 0}
              onClick={() => onExport('all')}
            >
              {t('Export all', '전체 내보내기')}
            </Button>
            <Button type="button" variant="danger" onClick={onClearRequest}>
              {t('Clear trace', '트레이스 비우기')}
            </Button>
          </div>
        </div>

        {snapshot !== null && snapshot.entries.length === 0 ? (
          <p className="text-xs text-ink-3">{t('No trace entries yet.', '아직 트레이스 항목이 없습니다.')}</p>
        ) : visibleEntries.length === 0 ? (
          <p className="text-xs text-ink-3">
            {t('No entries match the current filter.', '현재 필터와 일치하는 항목이 없습니다.')}
          </p>
        ) : (
          <div className="flex flex-col gap-3 md:flex-row">
            <ul className="max-h-[520px] space-y-1 overflow-y-auto rounded-[10px] border border-separator/60 bg-surface-2/50 p-1.5 md:w-[340px] md:shrink-0">
              {visibleEntries.map((item) => {
                const isActive = active?.seq === item.seq
                const statusLabel = item.error
                  ? errorMessage(item.error)
                  : item.status === null
                    ? none
                    : String(item.status)
                return (
                  <li key={item.seq}>
                    <button
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => onSelect(item.seq)}
                      className={`w-full rounded-[8px] px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${
                        isActive
                          ? 'bg-surface-3 ring-1 ring-accent/40'
                          : 'hover:bg-surface-3/60'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-ink-2">#{item.seq}</span>
                        <span className="truncate text-ink-3">{item.kind}</span>
                        <span
                          className={`truncate ${item.error ? 'text-danger' : 'text-ink-3'}`}
                        >
                          {statusLabel}
                        </span>
                      </span>
                      <span className="mt-1 block truncate text-[12px] font-medium text-ink">
                        {item.model || item.preset}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[10px] text-ink-3">
                        {item.method} {item.url}
                      </span>
                      <span className="mt-0.5 flex items-center gap-2 text-[10px] text-ink-3">
                        <span>{formatDuration(item.durationMs)}</span>
                        {item.imageIncluded && (
                          <span className="rounded bg-warning/15 px-1.5 py-0.5 font-medium text-warning">
                            {t('Image', '이미지')}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="min-w-0 flex-1 rounded-[10px] border border-separator/60 bg-surface-2/30 p-3">
              {active ? (
                <TraceDetail entry={active} onCopy={() => onCopy(active)} />
              ) : (
                <p className="text-xs text-ink-3">
                  {t('Select an entry to see details.', '세부 정보를 볼 항목을 선택하세요.')}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <Group>
      <GroupHeader>{t('AI raw trace', 'AI 원시 트레이스')}</GroupHeader>
      <div className="space-y-3 px-4 pb-4">
        <p className="text-xs leading-relaxed text-ink-3">
          {t('Capture raw AI requests and responses in memory only. Nothing is stored on disk automatically.', 'AI 요청과 응답을 메모리에서만 원시 형태로 기록합니다. 자동으로 디스크에 저장하지 않습니다.')}
        </p>
        <Toggle
          checked={rawLog.enabled}
          onChange={onCaptureChange}
          label={t('Capture raw trace', '원시 트레이스 캡처')}
          hint={t('Stores recent requests in memory only. Turning this off clears the trace.', '최근 요청을 메모리에만 보관합니다. 끄면 트레이스가 비워집니다.')}
        />
        <Toggle
          checked={rawLog.includeScreenshots}
          onChange={onScreenshotsChange}
          label={t('Include screenshots in trace', '트레이스에 스크린샷 포함')}
          hint={t('Keeps the attached image in request bodies and allows preview thumbnails.', '요청 본문의 첨부 이미지를 보관하고 미리보기 썸네일을 표시합니다.')}
        />
        <WarningCallout
          tone="warning"
          title={t('Screenshots are sensitive', '스크린샷은 민감한 정보입니다')}
        >
          {t('Screenshots stay in memory only and are stripped from copy and export. Up to 5 screenshot entries are kept.', '스크린샷은 메모리에만 보관되며 복사와 내보내기에서 제거됩니다. 스크린샷 항목은 최대 5개까지 보관됩니다.')}
        </WarningCallout>
        <Toggle
          checked={paused}
          onChange={onPausedChange}
          label={t('Pause refresh', '새로고침 일시 중지')}
          hint={t('Stops refreshing the list. Trace capture keeps running.', '목록 새로고침만 멈춥니다. 트레이스 캡처는 계속 실행됩니다.')}
        />

        <Presence show={Boolean(error)} role="alert" live="assertive">
          {error && (
            <WarningCallout tone="danger" title={t('Trace error', '트레이스 오류')}>
              {errorMessage(error)}
            </WarningCallout>
          )}
        </Presence>
        <Presence show={Boolean(notice)} role="status" live="polite">
          <p className="text-xs text-ink-2">{noticeText}</p>
        </Presence>

        {content}
      </div>

      {confirmingClear && (
        <ConfirmDialog
          title={t('Clear trace?', '트레이스를 비울까요?')}
          description={t('All captured AI trace entries will be removed from memory.', '메모리에 있는 모든 AI 트레이스 항목이 제거됩니다.')}
          confirmLabel={t('Clear', '비우기')}
          cancelLabel={t('Cancel', '취소')}
          danger
          busy={clearBusy}
          onCancel={onClearCancel}
          onConfirm={onClearConfirm}
        />
      )}
    </Group>
  )
}

function TraceViewerLive({
  rawLog,
  setRawLog,
}: {
  rawLog: DeveloperSettings['rawLog']
  setRawLog: (patch: Partial<DeveloperSettings['rawLog']>) => void
}) {
  const [snapshot, setSnapshot] = useState<TraceSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<TraceNotice>('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<TraceStatusFilter>('all')
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [clearBusy, setClearBusy] = useState(false)
  const traceRevision = useAnswer((state) => state.traceRevision)
  const mountedRef = useRef(true)
  const requestRef = useRef(0)
  const inFlightRef = useRef(false)
  const includeScreenshotsRef = useRef(rawLog.includeScreenshots)
  includeScreenshotsRef.current = rawLog.includeScreenshots
  const previousIncludeScreenshotsRef = useRef(rawLog.includeScreenshots)
  const previousTraceRevisionRef = useRef(traceRevision)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const refresh = useCallback(async (manual = false): Promise<boolean> => {
    if (!isTauri()) return false
    if (manual) setLoading(true)
    inFlightRef.current = true
    const requestId = ++requestRef.current
    try {
      const next = await devTraceList()
      if (!mountedRef.current || requestId !== requestRef.current) return false
      setSnapshot(applyTraceScreenshotSetting(next, includeScreenshotsRef.current))
      setError(null)
      return true
    } catch (failure) {
      if (!mountedRef.current || requestId !== requestRef.current) return false
      setError(errorCode(failure, 'config'))
      return false
    } finally {
      if (requestId === requestRef.current) inFlightRef.current = false
      if (mountedRef.current && requestId === requestRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!rawLog.enabled) {
      requestRef.current += 1
      inFlightRef.current = false
      setSnapshot(null)
      setSelectedSeq(null)
      setLoading(true)
      return
    }
    if (!isTauri()) return
    void refresh(false)
  }, [rawLog.enabled, refresh])

  useEffect(() => {
    const previous = previousIncludeScreenshotsRef.current
    previousIncludeScreenshotsRef.current = rawLog.includeScreenshots
    const transition = screenshotTransition(
      previous,
      rawLog.includeScreenshots,
      rawLog.enabled,
      paused,
      isTauri(),
    )
    if (transition === 'strip') {
      setSnapshot((current) => applyTraceScreenshotSetting(current, false))
    } else if (transition === 'refresh') {
      void refresh(false)
    }
  }, [rawLog.includeScreenshots, rawLog.enabled, paused, refresh])

  useEffect(() => {
    if (previousTraceRevisionRef.current === traceRevision) return
    previousTraceRevisionRef.current = traceRevision
    requestRef.current += 1
    inFlightRef.current = false
    setSnapshot((current) => clearTraceSnapshotEntries(current))
    setSelectedSeq(null)
    setNotice('')
    if (shouldRefreshAfterTraceInvalidation(rawLog.enabled, isTauri())) {
      void refresh(false)
    }
  }, [traceRevision, rawLog.enabled, refresh])

  useEffect(() => {
    if (!isTauri() || !rawLog.enabled || paused) return
    const id = setInterval(
      () => {
        if (inFlightRef.current) return
        if (typeof document !== 'undefined' && document.hidden) return
        void refresh(false)
      },
      rawLog.includeScreenshots ? SCREENSHOT_POLL_MS : POLL_MS,
    )
    return () => clearInterval(id)
  }, [paused, rawLog.enabled, rawLog.includeScreenshots, refresh])

  const handleCopy = async (entry: TraceEntry) => {
    setError(null)
    setNotice('')
    try {
      await copyText(prettyJson(stripTraceImagesFromEntry(entry)))
      if (mountedRef.current) setNotice('copied')
    } catch (failure) {
      if (mountedRef.current) setError(errorCode(failure, 'clipboard'))
    }
  }

  const handleExport = (mode: 'visible' | 'all') => {
    if (!snapshot) return
    const entries =
      mode === 'visible'
        ? filterTraceEntries(snapshot.entries, search, statusFilter)
        : snapshot.entries
    setError(null)
    setNotice('')
    if (
      typeof document === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof Blob === 'undefined'
    ) {
      setError('config')
      return
    }
    try {
      const payload = buildTraceExport({ ...snapshot, entries })
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      try {
        link.href = url
        link.download = 'cue-trace.json'
        link.style.display = 'none'
        document.body.appendChild(link)
        link.click()
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 0)
        link.remove()
      }
      setNotice('exported')
    } catch {
      setError('config')
    }
  }

  const handleClearConfirm = async () => {
    if (!isTauri()) return
    setClearBusy(true)
    setError(null)
    setNotice('')
    try {
      await devTraceClear()
      if (!mountedRef.current) return
      setSnapshot((current) => clearTraceSnapshotEntries(current))
      setSelectedSeq(null)
      setConfirmingClear(false)
      const refreshed = await refresh(false)
      if (mountedRef.current) setNotice(refreshed ? 'cleared' : '')
    } catch (failure) {
      if (mountedRef.current) {
        setConfirmingClear(false)
        setError(errorCode(failure, 'config'))
      }
    } finally {
      if (mountedRef.current) setClearBusy(false)
    }
  }

  return (
    <TraceViewerView
      rawLog={rawLog}
      snapshot={snapshot}
      loading={loading}
      error={error}
      notice={notice}
      search={search}
      statusFilter={statusFilter}
      selectedSeq={selectedSeq}
      paused={paused}
      confirmingClear={confirmingClear}
      clearBusy={clearBusy}
      onCaptureChange={(enabled) => {
        setRawLog({ enabled })
        if (!enabled) {
          setError(null)
          setNotice('')
        }
      }}
      onScreenshotsChange={(includeScreenshots) => {
        includeScreenshotsRef.current = includeScreenshots
        previousIncludeScreenshotsRef.current = includeScreenshots
        setRawLog({ includeScreenshots })
        setError(null)
        setNotice('')
        if (!includeScreenshots) {
          setSnapshot((current) => applyTraceScreenshotSetting(current, false))
        }
        if (rawLog.enabled) void refresh(true)
      }}
      onPausedChange={setPaused}
      onSearchChange={setSearch}
      onStatusFilterChange={setStatusFilter}
      onSelect={setSelectedSeq}
      onRefresh={() => void refresh(true)}
      onCopy={(entry) => void handleCopy(entry)}
      onExport={handleExport}
      onClearRequest={() => setConfirmingClear(true)}
      onClearCancel={() => setConfirmingClear(false)}
      onClearConfirm={() => void handleClearConfirm()}
    />
  )
}

export default function TraceViewer() {
  const t = useT()
  const rawLog = useSettings((state) => state.developer.rawLog)
  const setRawLog = useSettings((state) => state.setDeveloperRawLog)

  if (!isTauri()) {
    return (
      <Group>
        <GroupHeader>{t('AI raw trace', 'AI 원시 트레이스')}</GroupHeader>
        <div className="px-4 pb-4">
          <p className="text-xs leading-relaxed text-ink-3">
            {t('Run this in the Cue app to view AI traces.', 'Cue 앱에서 실행하면 AI 원시 트레이스를 볼 수 있습니다.')}
          </p>
        </div>
      </Group>
    )
  }

  return <TraceViewerLive rawLog={rawLog} setRawLog={setRawLog} />
}
