import { useCallback, useEffect, useRef, useState } from 'react'
import { Presence } from '../../../components/Presence'
import { WarningCallout } from '../../../components/WarningCallout'
import { Button, Group, GroupHeader } from '../../../components/ui'
import { errorMessage, useT } from '../../../i18n'
import {
  buildDeveloperDiagnostics,
  cueAirSummary,
  diagnosticsToText,
  lastRequestMetadata,
  summarizeStorage,
  type DeveloperDiagnostics,
} from '../../../lib/developerDiagnostics'
import { loadCapabilities } from '../../../lib/modelCapabilities'
import {
  captureProtectionStatus,
  copyText,
  cueAirStatus,
  defenderExclusionStatus,
  getAutostart,
  guardEnabled,
  hasApiKey,
  isTauri,
  meetingSignals,
  protectionStatus,
  runtimeDiagnostics,
  runtimeStatus,
  shortcutInstalled,
} from '../../../lib/tauri'
import { formatBytes } from '../../../lib/updates'
import { useAnswer } from '../../../stores/answer'
import { useSettings } from '../../../stores/settings'

type Translate = (en: string, ko: string) => string

function errorCode(error: unknown, fallback: string): string {
  return typeof error === 'string' && error ? error : fallback
}

function boolText(value: boolean | null | undefined, t: Translate): string {
  if (value === null || value === undefined) return t('Unavailable', '확인 불가')
  return value ? t('Yes', '예') : t('No', '아니오')
}

function isoTimestamp(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return ''
  const date = new Date(ms)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

function answerTypeLabel(value: 'choice' | 'text', t: Translate): string {
  return value === 'text' ? t('Descriptive', '서술형') : t('Multiple choice', '객관식')
}

interface DiagnosticRow {
  label: string
  value: string
}

function DiagnosticRows({ rows }: { rows: DiagnosticRow[] }) {
  return (
    <dl className="grid grid-cols-[minmax(150px,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 select-text text-[12px]">
      {rows.map((row, index) => (
        <div key={`${row.label}:${index}`} className="contents">
          <dt className="text-ink-3">{row.label}</dt>
          <dd className="break-all text-ink-2">{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function DiagnosticGroup({ title, rows }: { title: string; rows: DiagnosticRow[] }) {
  return (
    <div className="space-y-1.5">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
        {title}
      </h3>
      <DiagnosticRows rows={rows} />
    </div>
  )
}

export interface DiagnosticsViewProps {
  snapshot: DeveloperDiagnostics | null
  loading: boolean
  error: string | null
  notice: string
  onRefresh: () => void
  onCopy: () => void
}

export function DiagnosticsView({
  snapshot,
  loading,
  error,
  notice,
  onRefresh,
  onCopy,
}: DiagnosticsViewProps) {
  const t = useT()
  const none = t('None', '없음')
  const unavailable = t('Unavailable', '확인 불가')

  let content
  if (snapshot === null) {
    content = (
      <p className="text-xs text-ink-3">
        {loading
          ? t('Loading diagnostics…', '진단 정보를 불러오는 중…')
          : t('No diagnostics loaded.', '불러온 진단 정보가 없습니다.')}
      </p>
    )
  } else {
    const runtime = snapshot.runtime
    const generalRows: DiagnosticRow[] = [
      { label: t('App version', '앱 버전'), value: snapshot.app.version || none },
      { label: t('UI language', 'UI 언어'), value: snapshot.app.uiLanguage || none },
      { label: t('Theme', '테마'), value: snapshot.app.theme || none },
      { label: t('Accent', '강조 색'), value: snapshot.app.accent || none },
      { label: t('Tauri', 'Tauri'), value: boolText(snapshot.app.tauri, t) },
      { label: t('User agent', '사용자 에이전트'), value: snapshot.app.userAgent || none },
      {
        label: t('Update auto-check', '자동 업데이트 확인'),
        value: boolText(snapshot.updates.autoCheck, t),
      },
      { label: t('Generated at', '생성 시각'), value: snapshot.generatedAt || none },
    ]
    const providerRows: DiagnosticRow[] = [
      { label: t('Preset', '프리셋'), value: snapshot.provider.preset || none },
      { label: t('Base URL', 'Base URL'), value: snapshot.provider.baseUrl || none },
      { label: t('Model', '모델'), value: snapshot.provider.model || none },
      {
        label: t('Answer type', '답변 유형'),
        value: answerTypeLabel(snapshot.provider.answerType, t),
      },
      { label: t('Streaming', '스트리밍'), value: boolText(snapshot.provider.streaming, t) },
      { label: t('Paraphrase', '패러프레이즈'), value: boolText(snapshot.provider.paraphrase, t) },
      { label: t('Consensus', '교차 검증'), value: boolText(snapshot.provider.consensus, t) },
      { label: t('Verify model', '검증 모델'), value: snapshot.provider.verifyModel || none },
      { label: t('Fallback model', '대체 모델'), value: snapshot.provider.fallbackModel || none },
      {
        label: t('Fallback profile preset', '대체 프로필 프리셋'),
        value: snapshot.provider.fallbackProfile.preset || none,
      },
      {
        label: t('Fallback profile base URL', '대체 프로필 Base URL'),
        value: snapshot.provider.fallbackProfile.baseUrl || none,
      },
      {
        label: t('Fallback profile model', '대체 프로필 모델'),
        value: snapshot.provider.fallbackProfile.model || none,
      },
      { label: t('Local only', '로컬 전용'), value: boolText(snapshot.provider.localOnly, t) },
      { label: t('Key saved', '키 저장됨'), value: boolText(snapshot.provider.keySaved, t) },
    ]
    const cueAirRows: DiagnosticRow[] = [
      { label: t('Enabled', '사용'), value: boolText(snapshot.cueAir.enabled, t) },
      { label: t('LAN', 'LAN'), value: boolText(snapshot.cueAir.lan, t) },
      { label: t('Port', '포트'), value: snapshot.cueAir.port || none },
    ]
    const runtimeRows: DiagnosticRow[] = [
      {
        label: t('Keyboard hook', '키보드 훅'),
        value: boolText(runtime.status?.keyboardHook, t),
      },
      { label: t('Mouse hook', '마우스 훅'), value: boolText(runtime.status?.mouseHook, t) },
      { label: t('Tray visible', '트레이 표시'), value: boolText(runtime.status?.trayVisible, t) },
      {
        label: t('Shortcut installed', '단축키 설치됨'),
        value: boolText(runtime.shortcutInstalled, t),
      },
      { label: t('Guard enabled', '생존 보호 사용'), value: boolText(runtime.guardEnabled, t) },
      { label: t('Autostart', '자동 실행'), value: boolText(runtime.autostart, t) },
      {
        label: t('Capture protection main', '캡처 보호 메인'),
        value: runtime.captureProtection ? String(runtime.captureProtection.main) : unavailable,
      },
      {
        label: t('Capture protection overlay', '캡처 보호 오버레이'),
        value:
          runtime.captureProtection === null
            ? unavailable
            : runtime.captureProtection.overlay === null
              ? none
              : String(runtime.captureProtection.overlay),
      },
      {
        label: t('Overlay created', '오버레이 생성됨'),
        value: boolText(runtime.diagnostics?.overlayCreated, t),
      },
      {
        label: t('Overlay ready', '오버레이 준비됨'),
        value: boolText(runtime.diagnostics?.overlayReady, t),
      },
      {
        label: t('Capture in flight', '캡처 진행 중'),
        value: boolText(runtime.diagnostics?.captureInFlight, t),
      },
      {
        label: t('Pre-capture cached', '미리 캡처 보관됨'),
        value: boolText(runtime.diagnostics?.preCaptureCached, t),
      },
      {
        label: t('Content protection', '화면 캡처 보호'),
        value: boolText(runtime.diagnostics?.contentProtection, t),
      },
      {
        label: t('Cue Air enabled', 'Cue Air 사용'),
        value: boolText(runtime.diagnostics?.cueAirEnabled, t),
      },
    ]
    const meetingRows: DiagnosticRow[] = [
      { label: t('Meeting process', '회의 프로세스'), value: boolText(runtime.meeting?.process, t) },
      { label: t('Meeting share', '화면 공유'), value: boolText(runtime.meeting?.share, t) },
      { label: t('Meeting window', '회의 창'), value: boolText(runtime.meeting?.window, t) },
    ]
    const protection = runtime.protection
    const protectionRows: DiagnosticRow[] = [
      { label: t('Elevated', '관리자 권한'), value: boolText(protection?.elevated, t) },
      { label: t('Protected install path', '보호 설치 경로'), value: boolText(protection?.adminPath, t) },
      { label: t('Protected copy', '보호 복사본'), value: boolText(protection?.adminCopy, t) },
      {
        label: t('ProgramData ACL', 'ProgramData 권한'),
        value: boolText(protection?.programDirLocked, t),
      },
      { label: t('Guard running', '보호 실행'), value: boolText(protection?.guardRunning, t) },
      { label: t('Autostart task', '자동 시작 작업'), value: boolText(protection?.adminTasks, t) },
      { label: t('Guard tasks', '보호 작업'), value: boolText(protection?.guardTasks, t) },
      { label: t('Shared marker', '공용 마커'), value: boolText(protection?.programMarker, t) },
      {
        label: t('Admin prepare failed', '관리자 준비 실패'),
        value: boolText(protection?.adminPrepareFailed, t),
      },
      {
        label: t('Watchdog service', '워치독 서비스'),
        value: boolText(protection?.serviceInstalled, t),
      },
      {
        label: t('Watchdog running', '워치독 실행'),
        value: boolText(protection?.serviceRunning, t),
      },
    ]
    const defender = runtime.defender
    const defenderRows: DiagnosticRow[] = [
      { label: t('Defender available', 'Defender 사용 가능'), value: boolText(defender?.available, t) },
      { label: t('Defender complete', 'Defender 예외 완료'), value: boolText(defender?.complete, t) },
      {
        label: t('Defender paths', 'Defender 경로'),
        value: defender ? `${defender.pathsPresent}/${defender.pathsTotal}` : unavailable,
      },
      {
        label: t('Defender processes', 'Defender 프로세스'),
        value: defender ? `${defender.processesPresent}/${defender.processesTotal}` : unavailable,
      },
    ]
    const latestCapability = isoTimestamp(snapshot.storage.capabilities.latestCheckedAt)
    const storageRows: DiagnosticRow[] = [
      {
        label: t('History count', '기록 개수'),
        value: String(snapshot.storage.history.count),
      },
      {
        label: t('History size', '기록 크기'),
        value: formatBytes(snapshot.storage.history.bytes),
      },
      {
        label: t('Error log count', '오류 로그 개수'),
        value: String(snapshot.storage.errors.count),
      },
      {
        label: t('Error log size', '오류 로그 크기'),
        value: formatBytes(snapshot.storage.errors.bytes),
      },
      {
        label: t('Capability count', 'Capability 개수'),
        value: String(snapshot.storage.capabilities.count),
      },
      {
        label: t('Latest capability check', '최신 Capability 확인'),
        value: latestCapability || none,
      },
    ]
    const last = snapshot.lastRequest
    const lastRequestRows: DiagnosticRow[] = last
      ? [
          { label: t('At', '시각'), value: isoTimestamp(last.at) || none },
          { label: t('Duration', '소요 시간'), value: `${last.ms} ms` },
          { label: t('Kind', '종류'), value: last.kind },
          { label: t('Provider', '공급자'), value: last.provider || none },
          { label: t('Model', '모델'), value: last.model || none },
          { label: t('Fallback', '대체 사용'), value: boolText(last.fallback, t) },
          ...(last.error
            ? [{ label: t('Error', '오류'), value: errorMessage(last.error) }]
            : []),
          ...(last.timings
            ? [
                {
                  label: t('Capture time', '캡처 시간'),
                  value: `${last.timings.captureMs} ms`,
                },
                {
                  label: t('Request time', '요청 시간'),
                  value: `${last.timings.requestMs} ms`,
                },
                ...(last.timings.firstTokenMs !== undefined
                  ? [
                      {
                        label: t('First token time', '첫 토큰 시간'),
                        value: `${last.timings.firstTokenMs} ms`,
                      },
                    ]
                  : []),
                {
                  label: t('Total time', '전체 시간'),
                  value: `${last.timings.totalMs} ms`,
                },
              ]
            : []),
          ...(last.usage
            ? [
                ...(last.usage.input !== undefined
                  ? [{ label: t('Input tokens', '입력 토큰'), value: String(last.usage.input) }]
                  : []),
                ...(last.usage.output !== undefined
                  ? [{ label: t('Output tokens', '출력 토큰'), value: String(last.usage.output) }]
                  : []),
                ...(last.usage.total !== undefined
                  ? [{ label: t('Total tokens', '전체 토큰'), value: String(last.usage.total) }]
                  : []),
              ]
            : []),
        ]
      : [{ label: t('Last request', '마지막 요청'), value: none }]

    content = (
      <div className="space-y-4">
        <DiagnosticGroup title={t('General', '일반')} rows={generalRows} />
        <DiagnosticGroup title={t('Provider', '공급자')} rows={providerRows} />
        <DiagnosticGroup title={t('Cue Air', 'Cue Air')} rows={cueAirRows} />
        <DiagnosticGroup title={t('Runtime', '런타임')} rows={runtimeRows} />
        <DiagnosticGroup title={t('Meeting', '회의')} rows={meetingRows} />
        <DiagnosticGroup title={t('Protection', '보호')} rows={protectionRows} />
        <DiagnosticGroup title={t('Defender', 'Defender')} rows={defenderRows} />
        <DiagnosticGroup title={t('Storage', '저장소')} rows={storageRows} />
        <DiagnosticGroup title={t('Last request', '마지막 요청')} rows={lastRequestRows} />
      </div>
    )
  }

  return (
    <Group>
      <GroupHeader>{t('Runtime diagnostics', '런타임 진단')}</GroupHeader>
      <div className="space-y-3 px-4 pb-4">
        <p className="text-xs leading-relaxed text-ink-3">
          {t(
            'Read-only local snapshot built from allowlisted metadata. API keys, extra JSON, answers, tokens, and Cue Air URLs are never included.',
            '허용 목록 메타데이터로 만든 읽기 전용 로컬 스냅샷입니다. API 키와 추가 JSON, 답변, 토큰, Cue Air URL은 포함되지 않습니다.',
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" disabled={loading} onClick={onRefresh}>
            {loading ? t('Refreshing…', '새로고침 중…') : t('Refresh', '새로고침')}
          </Button>
          <Button type="button" variant="secondary" disabled={!snapshot} onClick={onCopy}>
            {t('Copy diagnostics', '진단 복사')}
          </Button>
        </div>

        <Presence show={Boolean(error)} role="alert" live="assertive">
          {error && (
            <WarningCallout tone="danger" title={t('Diagnostics error', '진단 오류')}>
              {errorMessage(error)}
            </WarningCallout>
          )}
        </Presence>
        <Presence show={Boolean(notice)} role="status" live="polite">
          <p className="text-xs text-ink-2">{notice}</p>
        </Presence>

        {content}
      </div>
    </Group>
  )
}

function settledValue<T>(result: PromiseSettledResult<T> | undefined): T | null {
  return result && result.status === 'fulfilled' ? result.value : null
}

function DiagnosticsSectionLive() {
  const t = useT()
  const [snapshot, setSnapshot] = useState<DeveloperDiagnostics | null>(null)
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

  const refresh = useCallback(async () => {
    if (!isTauri()) return
    const requestId = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      const settings = useSettings.getState()
      const results = await Promise.allSettled([
        runtimeStatus(),
        shortcutInstalled(),
        captureProtectionStatus(),
        guardEnabled(),
        protectionStatus(),
        defenderExclusionStatus(),
        meetingSignals(),
        hasApiKey(settings.provider.preset),
        cueAirStatus(),
        getAutostart(),
        runtimeDiagnostics(),
      ] as const)
      if (!mountedRef.current || requestId !== requestRef.current) return
      const answer = useAnswer.getState()
      const next = buildDeveloperDiagnostics(
        {
          app: {
            version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '',
            uiLanguage: settings.language,
            theme: settings.appearance.theme,
            accent: settings.appearance.accent,
            tauri: isTauri(),
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          },
          runtime: {
            status: settledValue(results[0]),
            shortcutInstalled: results[1].status === 'fulfilled' ? true : null,
            captureProtection: settledValue(results[2]),
            guardEnabled: settledValue(results[3]),
            protection: settledValue(results[4]),
            defender: settledValue(results[5]),
            meeting: settledValue(results[6]),
            autostart: settledValue(results[9]),
            diagnostics: settledValue(results[10]),
          },
          provider: {
            preset: settings.provider.preset,
            baseUrl: settings.provider.baseUrl,
            model: settings.provider.model,
            answerType: settings.provider.answerType,
            streaming: settings.provider.streaming,
            paraphrase: settings.provider.paraphrase,
            consensus: settings.provider.consensus,
            verifyModel: settings.provider.verifyModel,
            fallbackModel: settings.provider.fallbackModel,
            fallbackProfile: {
              preset: settings.provider.fallbackProfile.preset,
              baseUrl: settings.provider.fallbackProfile.baseUrl,
              model: settings.provider.fallbackProfile.model,
            },
            localOnly: settings.privacy.localOnly,
            keySaved: settledValue(results[7]) === true,
          },
          cueAir: cueAirSummary(settledValue(results[8])),
          lastRequest: lastRequestMetadata(answer.lastRequest),
          storage: summarizeStorage({
            history: answer.history,
            errors: answer.log,
            capabilities: loadCapabilities(),
          }),
          updates: { autoCheck: settings.updates.autoCheck },
        },
        Date.now(),
      )
      if (!mountedRef.current || requestId !== requestRef.current) return
      setSnapshot(next)
    } catch (failure) {
      if (!mountedRef.current || requestId !== requestRef.current) return
      setError(errorCode(failure, 'config'))
    } finally {
      if (mountedRef.current && requestId === requestRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const handleCopy = async () => {
    if (!snapshot) return
    setError(null)
    setNotice('')
    try {
      await copyText(diagnosticsToText(snapshot))
      if (mountedRef.current) {
        setNotice(t('Diagnostics copied.', '진단 정보를 복사했습니다.'))
      }
    } catch (failure) {
      if (mountedRef.current) setError(errorCode(failure, 'clipboard'))
    }
  }

  return (
    <DiagnosticsView
      snapshot={snapshot}
      loading={loading}
      error={error}
      notice={notice}
      onRefresh={() => void refresh()}
      onCopy={() => void handleCopy()}
    />
  )
}

export default function DiagnosticsSection() {
  const t = useT()
  if (!isTauri()) {
    return (
      <Group>
        <GroupHeader>{t('Runtime diagnostics', '런타임 진단')}</GroupHeader>
        <div className="px-4 pb-4">
          <p className="text-xs leading-relaxed text-ink-3">
            {t(
              'Run this in the Cue app to view runtime diagnostics.',
              'Cue 앱에서 실행하면 런타임 진단을 볼 수 있습니다.',
            )}
          </p>
        </div>
      </Group>
    )
  }
  return <DiagnosticsSectionLive />
}
