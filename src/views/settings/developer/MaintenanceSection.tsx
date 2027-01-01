import { useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { Presence } from '../../../components/Presence'
import { WarningCallout } from '../../../components/WarningCallout'
import { Button, Group, GroupHeader } from '../../../components/ui'
import { errorMessage, useT } from '../../../i18n'
import { resetDeveloperSettings, resetSettingsToDefaults } from '../../../lib/developerMaintenance'
import { clearCapabilities } from '../../../lib/modelCapabilities'
import { applySettingsPatch } from '../../../lib/settingsApply'
import { saveProfiles } from '../../../lib/settingsBackup'
import {
  cleanupUpdateFiles,
  isTauri,
  refreshInput,
} from '../../../lib/tauri'
import { formatBytes } from '../../../lib/updates'
import { useAnswer } from '../../../stores/answer'
import { useSettings } from '../../../stores/settings'

type Translate = (en: string, ko: string) => string
export type MaintenanceConfirm = 'history' | 'errors' | 'profiles' | 'developer' | 'all' | null

export interface MaintenanceViewProps {
  busy: string | null
  confirm: MaintenanceConfirm
  status: string
  error: string | null
  onApplyRuntime: () => void
  onRefreshInput: () => void
  onCleanupUpdates: () => void
  onClearCapabilities: () => void
  onClearHistoryRequest: () => void
  onClearErrorsRequest: () => void
  onClearProfilesRequest: () => void
  onResetDeveloperRequest: () => void
  onResetAllRequest: () => void
  onConfirm: () => void
  onCancel: () => void
}

function confirmTitle(confirm: Exclude<MaintenanceConfirm, null>, t: Translate): string {
  switch (confirm) {
    case 'history':
      return t('Clear answer history?', '답변 기록을 비울까요?')
    case 'errors':
      return t('Clear error log?', '오류 로그를 비울까요?')
    case 'profiles':
      return t('Delete all saved profiles?', '저장 프로필을 모두 삭제할까요?')
    case 'developer':
      return t('Reset developer settings?', '개발자 설정을 초기화할까요?')
    default:
      return t('Reset all settings?', '모든 설정을 초기화할까요?')
  }
}

function confirmDescription(confirm: Exclude<MaintenanceConfirm, null>, t: Translate): string {
  switch (confirm) {
    case 'history':
      return t(
        'All saved answers and their metadata will be removed from this device.',
        '저장된 모든 답변과 관련 정보가 이 기기에서 제거됩니다.',
      )
    case 'errors':
      return t(
        'All saved error log entries will be removed from this device.',
        '저장된 모든 오류 로그 항목이 이 기기에서 제거됩니다.',
      )
    case 'profiles':
      return t(
        'All saved profiles will be removed from this device. Reopen settings to refresh the profiles list in the App tab.',
        '저장된 모든 프로필이 이 기기에서 제거됩니다. 앱 탭의 프로필 목록을 갱신하려면 설정을 다시 여세요.',
      )
    case 'developer':
      return t(
        'Developer mode and raw trace capture will be turned off, and protocol overrides, prompt overrides, and the extra instruction return to defaults.',
        '개발자 모드와 원시 트레이스 캡처가 꺼지고 프로토콜 재정의, 프롬프트 재정의, 추가 지시문이 기본값으로 돌아갑니다.',
      )
    default:
      return t(
        'Every setting returns to defaults. Survival guard, screen capture protection, and Cue Air are reset to their defaults. Administrator mode and onboarding are kept.',
        '모든 설정이 기본값으로 돌아갑니다. 생존 보호, 화면 캡처 보호, Cue Air도 기본값으로 초기화됩니다. 관리자 모드와 온보딩은 유지됩니다.',
      )
  }
}

function confirmLabel(confirm: Exclude<MaintenanceConfirm, null>, t: Translate): string {
  switch (confirm) {
    case 'history':
      return t('Clear history', '기록 비우기')
    case 'errors':
      return t('Clear errors', '오류 비우기')
    case 'profiles':
      return t('Delete profiles', '프로필 삭제')
    case 'developer':
      return t('Reset developer settings', '개발자 설정 초기화')
    default:
      return t('Reset all settings', '모든 설정 초기화')
  }
}

export function MaintenanceView({
  busy,
  confirm,
  status,
  error,
  onApplyRuntime,
  onRefreshInput,
  onCleanupUpdates,
  onClearCapabilities,
  onClearHistoryRequest,
  onClearErrorsRequest,
  onClearProfilesRequest,
  onResetDeveloperRequest,
  onResetAllRequest,
  onConfirm,
  onCancel,
}: MaintenanceViewProps) {
  const t = useT()
  const disabled = busy !== null
  const actions: Array<{
    key: string
    label: string
    hint: string
    action: () => void
    variant?: 'primary' | 'secondary' | 'danger'
  }> = [
    {
      key: 'apply',
      label: busy === 'apply' ? t('Applying…', '적용 중…') : t('Re-apply runtime settings', '런타임 설정 다시 적용'),
      hint: t(
        'Re-registers shortcuts, hooks, content protection, and the guard from the current settings.',
        '현재 설정으로 단축키, 훅, 화면 캡처 보호, 보호 기능을 다시 등록합니다.',
      ),
      action: onApplyRuntime,
    },
    {
      key: 'input',
      label: busy === 'input' ? t('Reconnecting…', '재연결 중…') : t('Reconnect input hooks', '입력 훅 재연결'),
      hint: t(
        'Reinstalls the keyboard and mouse hooks without changing settings.',
        '설정을 바꾸지 않고 키보드·마우스 훅을 다시 설치합니다.',
      ),
      action: onRefreshInput,
    },
    {
      key: 'cleanup',
      label: busy === 'cleanup' ? t('Cleaning…', '정리 중…') : t('Clean update temp files', '업데이트 임시 파일 정리'),
      hint: t(
        'Deletes old downloaded update installers from the Windows temp folder.',
        'Windows 임시 폴더에 남은 이전 업데이트 설치 파일을 삭제합니다.',
      ),
      action: onCleanupUpdates,
    },
    {
      key: 'capabilities',
      label: t('Clear capability cache', '모델 capability 캐시 비우기'),
      hint: t(
        'Removes cached vision capability hints. They are detected again when needed.',
        '캐시된 비전 지원 정보를 지웁니다. 필요할 때 다시 확인합니다.',
      ),
      action: onClearCapabilities,
    },
    {
      key: 'history',
      label: t('Clear answer history', '답변 기록 비우기'),
      hint: t('Deletes saved answers and their metadata.', '저장된 답변과 관련 정보를 삭제합니다.'),
      action: onClearHistoryRequest,
      variant: 'secondary',
    },
    {
      key: 'errors',
      label: t('Clear error log', '오류 로그 비우기'),
      hint: t('Deletes saved error log entries.', '저장된 오류 로그 항목을 삭제합니다.'),
      action: onClearErrorsRequest,
      variant: 'secondary',
    },
    {
      key: 'profiles',
      label: t('Delete all saved profiles', '저장 프로필 모두 삭제'),
      hint: t(
        'Removes all profiles from this device. The App tab list refreshes after reopening settings.',
        '이 기기의 모든 프로필을 삭제합니다. 앱 탭 목록은 설정을 다시 열면 갱신됩니다.',
      ),
      action: onClearProfilesRequest,
      variant: 'secondary',
    },
    {
      key: 'developer',
      label: t('Reset developer settings', '개발자 설정 초기화'),
      hint: t(
        'Turns off developer mode and raw trace and restores protocol and prompt defaults.',
        '개발자 모드와 원시 트레이스를 끄고 프로토콜·프롬프트 기본값을 복원합니다.',
      ),
      action: onResetDeveloperRequest,
      variant: 'secondary',
    },
    {
      key: 'all',
      label: t('Reset all settings', '모든 설정 초기화'),
      hint: t(
        'Restores every setting to defaults, including protection features.',
        '보호 기능을 포함한 모든 설정을 기본값으로 되돌립니다.',
      ),
      action: onResetAllRequest,
      variant: 'danger',
    },
  ]

  return (
    <Group>
      <GroupHeader>{t('Maintenance', '유지보수')}</GroupHeader>
      <div className="space-y-3 px-4 pb-4">
        <p className="text-xs leading-relaxed text-ink-3">
          {t(
            'Reuses existing Cue actions. Destructive actions ask for confirmation first.',
            '기존 Cue 기능을 다시 실행합니다. 파괴적인 작업은 먼저 확인합니다.',
          )}
        </p>

        <Presence show={Boolean(error)} role="alert" live="assertive">
          {error && (
            <WarningCallout tone="danger" title={t('Maintenance error', '유지보수 오류')}>
              {errorMessage(error)}
            </WarningCallout>
          )}
        </Presence>
        <Presence show={Boolean(status)} role="status" live="polite">
          <p className="text-xs text-ink-2">{status}</p>
        </Presence>

        <div className="space-y-2">
          {actions.map((item) => (
            <div
              key={item.key}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-separator/60 bg-surface-2/40 px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-ink">{item.label}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-3">{item.hint}</p>
              </div>
              <Button
                type="button"
                variant={item.variant ?? 'secondary'}
                disabled={disabled}
                onClick={item.action}
              >
                {item.label}
              </Button>
            </div>
          ))}
        </div>
      </div>

      {confirm && (
        <ConfirmDialog
          title={confirmTitle(confirm, t)}
          description={confirmDescription(confirm, t)}
          confirmLabel={confirmLabel(confirm, t)}
          cancelLabel={t('Cancel', '취소')}
          danger
          busy={disabled}
          onCancel={onCancel}
          onConfirm={onConfirm}
        />
      )}
    </Group>
  )
}

function errorCode(error: unknown, fallback: string): string {
  return typeof error === 'string' && error ? error : fallback
}

function MaintenanceSectionLive() {
  const t = useT()
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<MaintenanceConfirm>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const resetFeedback = () => {
    setStatus('')
    setError(null)
  }

  const handleApplyRuntime = async () => {
    if (busy !== null) return
    setBusy('apply')
    resetFeedback()
    try {
      const ok = await applySettingsPatch(useSettings.getState())
      if (!mountedRef.current) return
      setStatus(
        ok
          ? t('Runtime settings applied.', '런타임 설정을 다시 적용했습니다.')
          : t(
              'Some runtime settings could not be applied. Check the error log.',
              '일부 런타임 설정을 적용하지 못했습니다. 오류 기록을 확인하세요.',
            ),
      )
    } catch (failure) {
      if (mountedRef.current) setError(errorCode(failure, 'config'))
    } finally {
      if (mountedRef.current) setBusy(null)
    }
  }

  const handleRefreshInput = async () => {
    if (busy !== null) return
    setBusy('input')
    resetFeedback()
    try {
      await refreshInput()
      if (mountedRef.current) {
        setStatus(t('Input hooks refreshed.', '입력 훅을 다시 연결했습니다.'))
      }
    } catch (failure) {
      if (mountedRef.current) setError(errorCode(failure, 'config'))
    } finally {
      if (mountedRef.current) setBusy(null)
    }
  }

  const handleCleanupUpdates = async () => {
    if (busy !== null) return
    setBusy('cleanup')
    resetFeedback()
    try {
      const result = await cleanupUpdateFiles()
      if (!mountedRef.current) return
      setStatus(
        result.removed > 0
          ? t('Deleted {count} file(s) ({bytes}).', '{count}개 파일({bytes})을 삭제했습니다.')
              .replace('{count}', String(result.removed))
              .replace('{bytes}', formatBytes(result.bytes))
          : t('No downloaded update files to delete.', '삭제할 업데이트 파일이 없습니다.'),
      )
    } catch (failure) {
      if (mountedRef.current) setError(errorCode(failure, 'config'))
    } finally {
      if (mountedRef.current) setBusy(null)
    }
  }

  const handleClearCapabilities = () => {
    if (busy !== null) return
    resetFeedback()
    clearCapabilities()
    setStatus(t('Capability cache cleared.', '모델 capability 캐시를 비웠습니다.'))
  }

  const handleResetAll = async () => {
    if (busy !== null) return
    setBusy('all')
    resetFeedback()
    try {
      const next = resetSettingsToDefaults(useSettings.getState())
      const ok = await applySettingsPatch(next)
      if (!mountedRef.current) return
      setConfirm(null)
      setStatus(
        ok
          ? t('All settings reset to defaults.', '모든 설정을 기본값으로 초기화했습니다.')
          : t(
              'Settings were reset, but some runtime settings could not be applied. Check the error log.',
              '설정은 초기화했지만 일부 런타임 설정을 적용하지 못했습니다. 오류 기록을 확인하세요.',
            ),
      )
    } catch (failure) {
      if (!mountedRef.current) return
      setConfirm(null)
      setError(errorCode(failure, 'config'))
    } finally {
      if (mountedRef.current) setBusy(null)
    }
  }

  const handleConfirm = () => {
    if (busy !== null || confirm === null) return
    const action = confirm
    if (action === 'history') {
      useAnswer.getState().clearHistory()
      setConfirm(null)
      resetFeedback()
      setStatus(t('Answer history cleared.', '답변 기록을 비웠습니다.'))
      return
    }
    if (action === 'errors') {
      useAnswer.getState().clearErrors()
      setConfirm(null)
      resetFeedback()
      setStatus(t('Error log cleared.', '오류 로그를 비웠습니다.'))
      return
    }
    if (action === 'profiles') {
      // AppTab keeps profiles in local state; it reloads them after remount.
      saveProfiles([])
      setConfirm(null)
      resetFeedback()
      setStatus(
        t(
          'Saved profiles deleted. Reopen settings to refresh the App tab list.',
          '저장 프로필을 삭제했습니다. 앱 탭 목록은 설정을 다시 열면 갱신됩니다.',
        ),
      )
      return
    }
    if (action === 'developer') {
      setConfirm(null)
      resetFeedback()
      setStatus(t('Developer settings reset.', '개발자 설정을 초기화했습니다.'))
      // Startup's subscription syncs raw trace off; calling devTraceSetOptions here would race it.
      resetDeveloperSettings()
      return
    }
    void handleResetAll()
  }

  return (
    <MaintenanceView
      busy={busy}
      confirm={confirm}
      status={status}
      error={error}
      onApplyRuntime={() => void handleApplyRuntime()}
      onRefreshInput={() => void handleRefreshInput()}
      onCleanupUpdates={() => void handleCleanupUpdates()}
      onClearCapabilities={handleClearCapabilities}
      onClearHistoryRequest={() => {
        if (busy !== null) return
        resetFeedback()
        setConfirm('history')
      }}
      onClearErrorsRequest={() => {
        if (busy !== null) return
        resetFeedback()
        setConfirm('errors')
      }}
      onClearProfilesRequest={() => {
        if (busy !== null) return
        resetFeedback()
        setConfirm('profiles')
      }}
      onResetDeveloperRequest={() => {
        if (busy !== null) return
        resetFeedback()
        setConfirm('developer')
      }}
      onResetAllRequest={() => {
        if (busy !== null) return
        resetFeedback()
        setConfirm('all')
      }}
      onConfirm={handleConfirm}
      onCancel={() => {
        if (busy === null) setConfirm(null)
      }}
    />
  )
}

export default function MaintenanceSection() {
  const t = useT()
  if (!isTauri()) {
    return (
      <Group>
        <GroupHeader>{t('Maintenance', '유지보수')}</GroupHeader>
        <div className="px-4 pb-4">
          <p className="text-xs leading-relaxed text-ink-3">
            {t(
              'Run this in the Cue app to use maintenance tools.',
              'Cue 앱에서 실행하면 유지보수 도구를 사용할 수 있습니다.',
            )}
          </p>
        </div>
      </Group>
    )
  }
  return <MaintenanceSectionLive />
}
