import { useEffect, useState } from 'react'
import { Button, Group, GroupHeader, Select, Toggle } from '../../components/ui'
import { errorMessage, useT } from '../../i18n'
import {
  addDefenderExclusion,
  captureProtectionStatus,
  copyText,
  defenderExclusionStatus,
  guardEnabled,
  meetingSignals,
  protectionStatus,
  repairGuard,
  repairProtection,
  setAdminMode,
  setContentProtection,
  setGuard,
  setHideFromTaskbar,
  type CaptureProtectionStatus,
  type DefenderExclusionStatus,
  type MeetingSignals,
  type ProtectionStatus,
} from '../../lib/tauri'
import { useAnswer } from '../../stores/answer'
import { useSettings } from '../../stores/settings'
import { autoRefreshSecurity } from '../../lib/securityAutoRefresh'
import {
  cachedProtectionStatus,
  clearProtectionStatusCache,
  setProtectionStatusCache,
} from '../../lib/protectionStatusCache'
import {
  adminConfigured,
  protectionChecks,
  protectionVerdict,
  runProtectionRepair,
  type ProtectionCheckKey,
} from '../../lib/securityRepair'
import ExamReadiness from './ExamReadiness'

const CHECK_LABELS: Record<ProtectionCheckKey, [string, string]> = {
  elevated: ['Administrator rights', '관리자 권한'],
  adminPath: ['Protected install path', '보호 설치 경로'],
  adminCopy: ['Protected copy', '보호 복사본'],
  programDirLocked: ['ProgramData ACL', 'ProgramData 권한'],
  guardRunning: ['Guard running', '보호 실행'],
  adminTasks: ['Autostart task', '자동 시작 작업'],
  guardTasks: ['Guard tasks', '보호 작업'],
  programMarker: ['Shared marker', '공용 마커'],
  serviceInstalled: ['Watchdog service', '워치독 서비스'],
  serviceRunning: ['Watchdog running', '워치독 실행'],
}

const CHECK_HINTS: Record<ProtectionCheckKey, [string, string]> = {
  elevated: ['Run Cue as administrator first.', '먼저 Cue를 관리자 권한으로 실행하세요.'],
  adminPath: ['Install under Program Files or create the protected copy.', 'Program Files에 설치하거나 보호 복사본을 만드세요.'],
  adminCopy: ['Run the Cue installer again.', 'Cue 설치 프로그램을 다시 실행하세요.'],
  programDirLocked: ['The shared folder must be administrator-only.', '공용 폴더는 관리자만 쓸 수 있어야 합니다.'],
  guardRunning: ['Repair the guard so Cue can recover.', 'Cue가 복구되도록 보호를 다시 켜세요.'],
  adminTasks: ['Recreate the highest-privilege logon task.', '최고 권한 로그온 작업을 다시 만드세요.'],
  guardTasks: ['Recreate the guard scheduled tasks.', '보호 예약 작업을 다시 만드세요.'],
  programMarker: ['Recreate the shared marker.', '공용 마커를 다시 만드세요.'],
  serviceInstalled: ['Install the CueWatchdog service.', 'CueWatchdog 서비스를 설치하세요.'],
  serviceRunning: ['Start the CueWatchdog service.', 'CueWatchdog 서비스를 시작하세요.'],
}

function captureProtectionLabel(
  capture: CaptureProtectionStatus | null,
  t: (en: string, ko: string) => string,
): string {
  if (!capture) return t('Status unavailable', '상태를 확인할 수 없습니다')
  if (capture.overlay === null) {
    if (capture.main === 0x11) {
      return t(
        'The main window is excluded from screen capture. The overlay will be created protected when first shown.',
        '메인 창은 화면 캡처에서 제외됩니다. 오버레이는 처음 표시될 때 보호된 상태로 생성됩니다.',
      )
    }
    if (capture.main === 0x01) {
      return t(
        'Windows 10 before 2004: the main window appears blank in captures. The overlay will be created protected when first shown.',
        'Windows 10 2004 이전: 메인 창이 캡처에서 빈 창으로 보입니다. 오버레이는 처음 표시될 때 보호된 상태로 생성됩니다.',
      )
    }
    if (capture.main === 0) {
      return t('Screen capture protection is off.', '화면 캡처 보호가 꺼져 있습니다.')
    }
    return t(
      'Screen capture protection is only partially applied.',
      '화면 캡처 보호가 일부만 적용되었습니다.',
    )
  }
  if (capture.main === 0x11 && capture.overlay === 0x11) {
    return t(
      'Both Cue windows are excluded from screen capture.',
      'Cue 창 두 개가 화면 캡처에서 제외됩니다.',
    )
  }
  if (capture.main === 0x01 && capture.overlay === 0x01) {
    return t(
      'Windows 10 before 2004: Cue windows appear blank in captures.',
      'Windows 10 2004 이전: 캡처에서 Cue 창이 빈 창으로 보입니다.',
    )
  }
  if (capture.main === 0 && capture.overlay === 0) {
    return t('Screen capture protection is off.', '화면 캡처 보호가 꺼져 있습니다.')
  }
  return t(
    'Screen capture protection is only partially applied.',
    '화면 캡처 보호가 일부만 적용되었습니다.',
  )
}

export default function SecurityTab() {
  const t = useT()
  const meetingHidden = useAnswer((s) => s.meetingHidden)
  const stealth = useSettings((s) => s.stealth)
  const setStealth = useSettings((s) => s.setStealth)
  const [guardStatus, setGuardStatus] = useState<boolean | null>(null)
  const [protection, setProtection] = useState<ProtectionStatus | null>(null)
  const [capture, setCapture] = useState<CaptureProtectionStatus | null>(null)
  const [defenderBusy, setDefenderBusy] = useState(false)
  const [defenderMessage, setDefenderMessage] = useState('')
  const [defenderStatus, setDefenderStatus] = useState<DefenderExclusionStatus | null>(null)
  const [meetingState, setMeetingState] = useState<MeetingSignals | null>(null)
  const [adminMessage, setAdminMessage] = useState('')
  const [copyMessage, setCopyMessage] = useState('')
  const [lastChecked, setLastChecked] = useState<number | null>(null)
  const [restartNeeded, setRestartNeeded] = useState(false)

  const refreshGuard = async () => {
    try {
      const on = await guardEnabled()
      setGuardStatus(on)
      if (on !== useSettings.getState().stealth.guard) setStealth({ guard: on })
    } catch {
      setGuardStatus(null)
    }
  }

  const refreshProtection = async (force = false) => {
    if (!force) {
      const cached = cachedProtectionStatus()
      if (cached) {
        setProtection(cached.status)
        setLastChecked(cached.at)
        return
      }
    }
    try {
      const s = await protectionStatus()
      setProtection(s)
      setLastChecked(Date.now())
      setProtectionStatusCache(s)
      const admin = adminConfigured(s)
      if (admin !== useSettings.getState().stealth.admin) setStealth({ admin })
    } catch {
      clearProtectionStatusCache()
      setProtection(null)
      setLastChecked(null)
    }
  }

  const refreshCapture = async () => {
    try {
      setCapture(await captureProtectionStatus())
    } catch {
      setCapture(null)
    }
  }

  const refreshDefender = async () => {
    try {
      setDefenderStatus(await defenderExclusionStatus())
    } catch {
      setDefenderStatus({
        available: false,
        complete: false,
        pathsPresent: 0,
        pathsTotal: 0,
        processesPresent: 0,
        processesTotal: 0,
      })
    }
  }

  const refreshMeetingSignals = async () => {
    try {
      setMeetingState(await meetingSignals())
    } catch {
      setMeetingState(null)
    }
  }

  useEffect(() => {
    void refreshGuard()
    void refreshMeetingSignals()
    void autoRefreshSecurity(refreshProtection, refreshDefender, true)
  }, [])

  useEffect(() => {
    void refreshCapture()
  }, [stealth.contentProtection])

  const toggleAdmin = async (on: boolean) => {
    if (on) {
      setRestartNeeded(false)
      setAdminMessage('')
      setStealth({ admin: true })
      try {
        await setAdminMode(true)
      } catch (e) {
        setStealth({ admin: false })
        const code = typeof e === 'string' && e ? e : 'admin'
        void useAnswer.getState().logError(code)
        setAdminMessage(errorMessage(code))
      }
      await refreshProtection(true)
      return
    }
    setAdminMessage('')
    await apply({ admin: false }, () => setAdminMode(false), 'admin')
    if (!useSettings.getState().stealth.admin) setRestartNeeded(true)
    await refreshProtection(true)
  }

  const addDefender = async () => {
    if (defenderStatus?.complete) {
      setDefenderMessage(
        t(
          'Already added to Windows Defender.',
          '이미 Windows Defender 예외에 추가되어 있습니다.',
        ),
      )
      return
    }
    setDefenderBusy(true)
    try {
      const result = await addDefenderExclusion()
      if (result === 'cancelled') {
        setDefenderMessage(
          t(
            'Defender exclusion was not added.',
            'Defender 예외가 추가되지 않았습니다.',
          ),
        )
      } else {
        setDefenderStatus((current) => ({
          available: true,
          complete: true,
          pathsPresent: current?.pathsTotal ?? 0,
          pathsTotal: current?.pathsTotal ?? 0,
          processesPresent: current?.processesTotal ?? 0,
          processesTotal: current?.processesTotal ?? 0,
        }))
        setDefenderMessage(
          result === 'alreadyAdded'
            ? t(
                'Already added to Windows Defender.',
                '이미 Windows Defender 예외에 추가되어 있습니다.',
              )
            : t('Defender exclusion added.', 'Defender 예외를 추가했습니다.'),
        )
        void refreshDefender()
      }
    } catch {
      void useAnswer.getState().logError('defender')
      setDefenderMessage(
        t(
          'Could not add the Defender exclusion.',
          'Defender 예외를 추가하지 못했습니다.',
        ),
      )
      await refreshDefender()
    } finally {
      setDefenderBusy(false)
    }
  }

  const verdict = protection ? protectionVerdict(protection) : null
  let adminLabel = t('Not checked', '확인 안 됨')
  let adminTone = 'bg-surface-3 text-ink-3'
  if (protection) {
    if (verdict === 'ready') {
      adminLabel = t('Configured', '설정됨')
      adminTone = 'bg-success/15 text-success'
    } else if (verdict === 'elevate') {
      adminLabel = t('Administrator required', '관리자 권한 필요')
      adminTone = 'bg-warning/15 text-warning'
    } else if (verdict === 'reinstall') {
      adminLabel = t('Reinstall required', '재설치 필요')
      adminTone = 'bg-warning/15 text-warning'
    } else if (verdict === 'repair') {
      adminLabel = t('Partially configured', '일부 복구 필요')
      adminTone = 'bg-warning/15 text-warning'
    } else if (verdict === 'off') {
      adminLabel = t('Not configured', '설정 안 됨')
      adminTone = 'bg-surface-3 text-ink-2'
    }
  }

  let defenderLabel = t('Not checked', '확인 안 됨')
  let defenderTone = 'bg-surface-3 text-ink-3'
  if (defenderStatus) {
    if (!defenderStatus.available) {
      defenderLabel = t('Admin permission required', '확인하려면 관리자 권한 필요')
    } else if (defenderStatus.complete) {
      defenderLabel = t('Added', '추가됨')
      defenderTone = 'bg-success/10 text-success'
    } else if (defenderStatus.pathsPresent > 0 || defenderStatus.processesPresent > 0) {
      defenderLabel = t('Partially added', '일부 추가됨')
      defenderTone = 'bg-warning/10 text-warning'
    } else {
      defenderLabel = t('Not added', '추가되지 않음')
    }
  }

  const repairAll = async () => {
    setAdminMessage('')
    try {
      const current = await runProtectionRepair(protection, {
        loadStatus: protectionStatus,
        elevate: () => toggleAdmin(true),
        repair: repairProtection,
      })
      if (current) setProtection(current)
    } catch (error) {
      const code = typeof error === 'string' && error ? error : 'guard'
      setAdminMessage(errorMessage(code))
      void useAnswer.getState().logError(code)
    }
    await refreshProtection(true)
    await refreshGuard()
  }

  const copyDiagnostics = async () => {
    const payload = {
      version: __APP_VERSION__,
      protection,
      guard: guardStatus,
      capture,
      defender: defenderStatus,
      adminMessage,
    }
    try {
      await copyText(JSON.stringify(payload, null, 2))
      setCopyMessage(t('Diagnostics copied.', '진단 정보를 복사했습니다.'))
    } catch {
      setCopyMessage(t('Could not copy diagnostics.', '진단 정보를 복사하지 못했습니다.'))
    }
  }

  const repair = async () => {
    try {
      await repairGuard()
    } catch {
      void useAnswer.getState().logError('guard')
    }
    await refreshGuard()
  }

  const apply = async (
    patch: Partial<typeof stealth>,
    call: () => Promise<void>,
    code = 'stealth',
  ) => {
    try {
      await call()
      setStealth(patch)
    } catch {
      void useAnswer.getState().logError(code)
    }
  }

  const checkList =
    protection && verdict !== 'off'
      ? protectionChecks(protection).filter(
          (check) =>
            (check.key !== 'guardTasks' && check.key !== 'guardRunning') ||
            !protection.serviceInstalled,
        )
      : []
  const verdictMessage =
    verdict === 'ready'
      ? t('All maximum-protection components are healthy.', '최대 보호 구성이 모두 정상입니다.')
      : verdict === 'off'
        ? protection?.adminPath || protection?.adminCopy
          ? t(
              'Maximum protection is off. Turn it on when you need it.',
              '최대 보호가 꺼져 있습니다. 필요할 때 켜세요.',
            )
          : t(
              'Maximum protection needs a Program Files install or the protected copy.',
              '최대 보호를 사용하려면 Program Files에 설치하거나 보호 복사본이 필요합니다.',
            )
        : verdict === 'reinstall'
          ? t(
              'The protected copy is missing. Run the Cue installer again before repairing.',
              '보호 복사본이 없습니다. 보호 복구 전에 Cue 설치 프로그램을 다시 실행하세요.',
            )
          : verdict === 'elevate'
            ? t(
                'Administrator rights are required. Approve the UAC prompt, then repair again.',
                '관리자 권한이 필요합니다. UAC를 승인한 뒤 다시 복구하세요.',
              )
            : verdict === 'repair'
              ? t(
                  'Some protection components are missing. Repair them below.',
                  '일부 보호 구성이 빠졌습니다. 아래에서 복구하세요.',
                )
              : t('Protection status is not available yet.', '보호 상태를 아직 확인하지 못했습니다.')

  return (
    <div className="space-y-4 text-sm">
      <ExamReadiness />
      <Group className="p-4">
        <GroupHeader className="px-0 pb-2 pt-0">{t('Window', '창')}</GroupHeader>
        <Toggle
          checked={stealth.skipTaskbar}
          onChange={(v) => void apply({ skipTaskbar: v }, () => setHideFromTaskbar(v))}
          label={t('Hide from taskbar', '작업표시줄에서 숨기기')}
        />
        <Toggle
          checked={stealth.hideOnBlur}
          onChange={(v) => setStealth({ hideOnBlur: v })}
          label={t('Hide when focus is lost', '포커스 잃으면 숨기기')}
          hint={t(
            'Alt+Tab or clicking another app hides this window. Reopen it from the tray.',
            'Alt+Tab을 누르거나 다른 앱을 클릭하면 이 창을 숨깁니다. 트레이에서 다시 열 수 있습니다.',
          )}
        />
      </Group>
      <Group className="p-4">
        <GroupHeader className="px-0 pb-2 pt-0">{t('Screen capture protection', '화면 캡처 보호')}</GroupHeader>
        <Toggle
          checked={stealth.contentProtection}
          onChange={(v) => void apply({ contentProtection: v }, () => setContentProtection(v))}
          label={t('Exclude Cue windows from screen capture', 'Cue 창을 화면 캡처에서 제외')}
        />
        <p
          className={`mt-2 text-xs ${
            capture && capture.main === 0 && stealth.contentProtection
              ? 'text-warning'
              : 'text-ink-3'
          }`}
        >
          {captureProtectionLabel(capture, t)}
        </p>
        <p className="mt-1 text-xs text-ink-3">
          {t(
            'Windows 10 2004 and later remove the windows from captures. Older versions show them as blank, and a photograph of the screen is never blocked.',
            'Windows 10 2004 이상은 창이 캡처에서 완전히 사라집니다. 이전 버전은 빈 창으로 보이며, 화면을 카메라로 촬영하는 것은 막지 못합니다.',
          )}
        </p>
      </Group>
      <Group className="p-4">
        <div className="flex items-center justify-between gap-3">
          <GroupHeader className="px-0 pb-2 pt-0">{t('Meeting safe mode', '회의 안전 모드')}</GroupHeader>
          {meetingHidden && (
            <span className="mb-3 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning">
              {t('Meeting detected', '회의 감지됨')}
            </span>
          )}
        </div>
        <Toggle
          checked={stealth.meetingSafe}
          onChange={(v) => setStealth({ meetingSafe: v })}
          label={t('Meeting safe mode', '회의 안전 모드')}
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-separator pt-3">
          <span className="text-sm text-ink">
            {t('Detection signal', '감지 기준')}
          </span>
          <Select
            className="w-52"
            aria-label={t('Detection signal', '감지 기준')}
            value={stealth.meetingPolicy}
            onChange={(e) => {
              setStealth({
                meetingPolicy: e.target.value as 'both' | 'window' | 'process',
              })
              void refreshMeetingSignals()
            }}
          >
            <option value="both">{t('Meeting window or share app', '회의 창 또는 공유 앱')}</option>
            <option value="window">{t('Meeting window title only', '회의 창 제목만')}</option>
            <option value="process">{t('Running app (sensitive)', '실행 중인 앱 (민감)')}</option>
          </Select>
        </div>
        <p className="mt-2 text-xs text-ink-3">
          {t(
            'The default needs a meeting window for meeting apps, while OBS, RDP and remote apps trigger by process alone. Window title only may miss hidden meetings; running-app mode is the most sensitive.',
            '기본은 회의 앱에 회의 창이 있어야 감지하고, OBS·RDP·원격 앱은 실행만으로 감지합니다. 창 제목만은 숨겨진 회의를 놓칠 수 있고, 실행 중인 앱 모드는 가장 민감합니다.',
          )}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-2 py-0.5 text-xs ${
              meetingState?.process
                ? 'bg-warning/15 text-warning'
                : 'bg-surface-3 text-ink-2'
            }`}
          >
            {t('Meeting app', '회의 앱')}:{' '}
            {meetingState === null
              ? t('checking', '확인 중')
              : meetingState.process
                ? t('detected', '감지')
                : t('none', '없음')}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs ${
              meetingState?.share
                ? 'bg-warning/15 text-warning'
                : 'bg-surface-3 text-ink-2'
            }`}
          >
            {t('Share/remote', '공유/원격')}:{' '}
            {meetingState === null
              ? t('checking', '확인 중')
              : meetingState.share
                ? t('detected', '감지')
                : t('none', '없음')}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs ${
              meetingState?.window
                ? 'bg-warning/15 text-warning'
                : 'bg-surface-3 text-ink-2'
            }`}
          >
            {t('Window', '창')}:{' '}
            {meetingState === null
              ? t('checking', '확인 중')
              : meetingState.window
                ? t('detected', '감지')
                : t('none', '없음')}
          </span>
          <Button variant="secondary" onClick={() => void refreshMeetingSignals()}>
            {t('Refresh signals', '감지 신호 새로고침')}
          </Button>
        </div>
        <p className="mt-2 text-xs text-ink-3">
          {t(
            'When a meeting or screen-share app is detected, Cue hides the tray icon, overlay and flash, and uses only the keyboard LED and screen brightness. Detection checks running meeting/screen-share processes and window titles, so it is a heuristic and may miss some meetings or hide answers during unrelated activity. If LED and brightness are off, no answer is shown. Answer history is still recorded.',
            '회의나 화면 공유 앱이 감지되면 Cue는 트레이 아이콘, 오버레이, 플래시를 숨기고 키보드 LED와 화면 밝기만 사용합니다. 실행 중인 회의·화면 공유 프로세스와 창 제목을 확인하는 휴리스틱이므로 일부 회의를 놓치거나 무관한 작업 중 답변을 숨길 수 있습니다. LED와 밝기가 모두 꺼져 있으면 답변이 표시되지 않습니다. 답변 기록은 그대로 저장됩니다.',
          )}
        </p>
      </Group>
      <Group className="p-4">
        <div className="flex items-center justify-between gap-3">
          <GroupHeader className="px-0 pb-2 pt-0">{t('Maximum protection', '최대 보호')}</GroupHeader>
          <span className={`mb-3 rounded-full px-2 py-0.5 text-xs font-medium ${adminTone}`}>
            {adminLabel}
          </span>
        </div>
        <Toggle
          checked={stealth.admin}
          onChange={(v) => void toggleAdmin(v)}
          label={t('Run as administrator', '관리자 권한으로 실행')}
        />
        {restartNeeded && (
          <p className="mt-2 text-xs text-warning">
            {t(
              'Restart Cue to finish leaving administrator mode.',
              '관리자 모드를 완전히 종료하려면 Cue를 다시 시작하세요.',
            )}
          </p>
        )}
        {adminMessage && <p className="mt-2 text-xs text-warning">{adminMessage}</p>}
        {protection?.adminPrepareFailed && (
          <div className="mt-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-warning">
            {t(
              'The installer could not refresh administrator protection. Press Repair protection. If it still fails, reinstall Cue.',
              '설치 프로그램이 관리자 보호를 갱신하지 못했습니다. 보호 복구를 누르세요. 계속 실패하면 Cue를 다시 설치하세요.',
            )}
          </div>
        )}
        {verdict !== 'off' && (
        <div className="mt-3 space-y-1.5">
          {checkList.length === 0 ? (
            <p className="text-xs text-ink-3">
              {t('Protection status has not been loaded.', '보호 상태를 아직 불러오지 않았습니다.')}
            </p>
          ) : (
            checkList.map(({ key, ok }) => (
              <div
                key={key}
                className="flex items-start gap-2 rounded-lg border border-separator/70 bg-surface-2/40 px-3 py-2"
              >
                <span
                  className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                    ok === null ? 'bg-ink-3' : ok ? 'bg-success' : 'bg-warning'
                  }`}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-medium text-ink">
                    {t(...CHECK_LABELS[key])}
                  </span>
                  {ok === false && (
                    <span className="mt-0.5 block text-xs leading-relaxed text-warning">
                      {t(...CHECK_HINTS[key])}
                    </span>
                  )}
                </span>
                <span
                  className={`shrink-0 text-xs ${
                    ok === null ? 'text-ink-3' : ok ? 'text-success' : 'text-warning'
                  }`}
                >
                  {ok === null
                    ? t('Cannot check while elevated', '관리자 실행 중 확인 불가')
                    : ok
                      ? t('OK', '정상')
                      : t('Needs attention', '확인 필요')}
                </span>
              </div>
            ))
          )}
        </div>
        )}
        <p className={`mt-2 text-xs ${verdict === 'ready' ? 'text-success' : 'text-warning'}`}>
          {verdictMessage}
        </p>
        {lastChecked !== null && (
          <p className="mt-1 text-xs text-ink-3">
            {t('Last checked', '마지막 확인')}{' '}
            {new Date(lastChecked).toLocaleTimeString('ko-KR')}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {verdict === 'elevate' && (
            <Button onClick={() => void toggleAdmin(true)}>
              {t('Repair with administrator rights', '관리자 권한으로 복구')}
            </Button>
          )}
          {verdict === 'off' && (protection?.adminPath || protection?.adminCopy) && (
            <Button onClick={() => void toggleAdmin(true)}>
              {t('Enable maximum protection', '최대 보호 켜기')}
            </Button>
          )}
          {verdict === 'repair' && (
            <Button onClick={() => void repairAll()}>{t('Repair protection', '보호 복구')}</Button>
          )}
          <Button variant="secondary" onClick={() => void refreshProtection(true)}>
            {t('Refresh protection status', '보호 상태 새로 고침')}
          </Button>
          <Button variant="secondary" onClick={() => void copyDiagnostics()}>
            {t('Copy diagnostics', '진단 복사')}
          </Button>
        </div>
        {copyMessage && <p className="mt-2 text-xs text-ink-3">{copyMessage}</p>}
        <p className="mt-2 text-xs text-ink-3">
          {t(
            'Works from any install folder. Cue keeps a protected copy for administrator mode. Asks for UAC once, then restarts Cue elevated and registers a highest-privilege logon task so it starts without another prompt. A normal Task Manager kill is denied, and a killed Cue is restarted within seconds. The CueWatchdog service runs as SYSTEM, so even an administrator killing the watchdog only delays it by about five seconds.',
            '설치 폴더와 관계없이 사용할 수 있습니다. Cue는 관리자 모드용 보호 복사본을 따로 유지합니다. UAC를 한 번만 확인한 뒤 Cue를 관리자 권한으로 다시 실행하고, 최고 권한 로그온 작업을 등록해 다음부터는 확인 없이 시작합니다. 일반 작업 관리자에서는 종료가 거부되고, 강제 종료되어도 몇 초 안에 다시 실행됩니다. CueWatchdog 서비스는 SYSTEM으로 실행되므로 관리자가 워치독을 종료해도 약 5초 뒤 다시 살아납니다.',
          )}
        </p>
        <p className="mt-2 text-xs text-ink-3">
          {t(
            'Repair recreates the guard copy, service, scheduled tasks and markers. An administrator can still stop or delete the service, and Group Policy, Windows shutdown and kernel-level tools cannot be blocked; protection is best effort.',
            '복구는 가드 복사본, 서비스, 예약 작업, 마커를 다시 만듭니다. 관리자가 서비스를 중지·삭제하면 막을 수 없고, 그룹 정책, Windows 종료, 커널 수준 도구도 막을 수 없습니다. 보호는 최선의 노력입니다.',
          )}
        </p>
      </Group>
      <Group className="p-4">
        <GroupHeader className="px-0 pb-2 pt-0">{t('Windows Defender', 'Windows Defender')}</GroupHeader>
        <p className="mt-2 text-xs text-ink-3">
          {t(
            'If Defender quarantines Cue as a false positive, add the app folder and its processes to the exclusion list. This lowers protection for those paths and needs administrator approval. If Cue was already quarantined, restore it in Windows Security > Protection history first.',
            'Defender가 Cue를 오탐으로 격리할 때 앱 폴더와 프로세스를 예외 목록에 추가합니다. 해당 경로의 보호 수준이 낮아지며 관리자 승인이 필요합니다. 이미 격리되었다면 Windows 보안 > 보호 기록에서 먼저 복원하세요.',
          )}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${defenderTone}`}>
            {defenderLabel}
          </span>
          <Button disabled={defenderBusy} onClick={() => void addDefender()}>
            {defenderBusy ? t('Adding…', '추가 중…') : t('Add Defender exclusion', 'Defender 예외 추가')}
          </Button>
          <Button variant="secondary" disabled={defenderBusy} onClick={() => void refreshDefender()}>
            {t('Check status', '상태 확인')}
          </Button>
        </div>
        {defenderStatus?.available &&
          (defenderStatus.pathsTotal > 0 || defenderStatus.processesTotal > 0) && (
            <p className="mt-2 text-xs text-ink-3">
              {t(
                'Paths {present}/{total} · Processes {processPresent}/{processTotal}',
                '경로 {present}/{total} · 프로세스 {processPresent}/{processTotal}',
              )
                .replace('{present}', String(defenderStatus.pathsPresent))
                .replace('{total}', String(defenderStatus.pathsTotal))
                .replace('{processPresent}', String(defenderStatus.processesPresent))
                .replace('{processTotal}', String(defenderStatus.processesTotal))}
            </p>
          )}
        {defenderMessage && <p className="mt-2 text-xs text-ink-2">{defenderMessage}</p>}
      </Group>
      <Group className="p-4">
        <div className="flex items-center justify-between gap-3">
          <GroupHeader className="px-0 pb-2 pt-0">{t('Survival guard', '생존 보호')}</GroupHeader>
          <span
            className={`mb-3 rounded-full px-2 py-0.5 text-xs font-medium ${
              guardStatus === null
                ? 'bg-surface-3 text-ink-2'
                : guardStatus
                  ? 'bg-success/15 text-success'
                  : 'bg-surface-3 text-ink-2'
            }`}
          >
            {guardStatus === null
              ? t('Unknown', '알 수 없음')
              : guardStatus
                ? t('Configured', '설정됨')
                : t('Not configured', '설정 안 됨')}
          </span>
        </div>
        <Toggle
          checked={stealth.guard}
          onChange={(v) => void apply({ guard: v }, () => setGuard(v), 'guard').then(refreshGuard)}
          label={t('Restart Cue if it is killed', 'Cue가 강제 종료되면 다시 실행')}
        />
        <p className="mt-2 text-xs text-ink-3">
          {t(
            'Creates a per-user scheduled task that runs every minute and keeps Cue running in the background. Normal Quit stops the guard; it re-arms automatically the next time Cue starts.',
            '사용자별 예약 작업을 만들어 1분마다 실행하며 Cue를 백그라운드에서 계속 실행합니다. 정상 종료하면 보호가 멈추지만, Cue를 다시 실행하면 자동으로 다시 켜집니다.',
          )}
        </p>
        <Button className="mt-3" onClick={() => void repair()}>
          {t('Repair guard', '보호 복구')}
        </Button>
        <p className="mt-2 text-xs text-ink-3">
          {t(
            'The guard is best effort. Administrator-level kills and group-policy restrictions cannot be defeated. Repair recreates the scheduled task and marker if they were removed.',
            '보호는 최선의 노력입니다. 관리자 권한 강제 종료와 그룹 정책 제한은 막을 수 없습니다. 복구는 삭제된 예약 작업과 마커를 다시 만듭니다.',
          )}
        </p>
      </Group>
      <p className="text-xs text-ink-3">
        {t(
          'When searching, Cue captures only the display under the pointer.',
          '검색할 때 Cue는 포인터가 있는 디스플레이의 화면만 캡처합니다.',
        )}
      </p>
    </div>
  )
}
