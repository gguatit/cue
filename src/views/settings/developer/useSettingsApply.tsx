import { useCallback, useRef, useState, type ReactNode } from 'react'
import ConfirmDialog from '../../../components/ConfirmDialog'
import type { ApplyOutcome } from '../../../components/JsonEditor'
import { useT } from '../../../i18n'
import {
  applySettingsPatch,
  needsApplyConfirm,
  validateAdminUnchanged,
} from '../../../lib/settingsApply'
import { useSettings, type Settings } from '../../../stores/settings'

type Translate = (en: string, ko: string) => string

export function adminGuardMessage(t: Translate): string {
  return t(
    'These settings change administrator mode. Change it in the Protection tab instead.',
    '이 설정은 관리자 모드를 바꿉니다. 보호 탭에서 변경하세요.',
  )
}

export function settingsApplyDecision(
  current: Settings,
  next: Settings,
): 'admin' | 'confirm' | 'apply' {
  if (!validateAdminUnchanged(current, next)) return 'admin'
  return needsApplyConfirm(current, next) ? 'confirm' : 'apply'
}

export function useSettingsApply() {
  const t = useT()
  const [pending, setPending] = useState<Settings | null>(null)
  const resolveRef = useRef<((outcome: ApplyOutcome) => void) | null>(null)

  const requestApply = useCallback(
    (next: Settings): Promise<ApplyOutcome> => {
      const decision = settingsApplyDecision(useSettings.getState(), next)
      if (decision === 'admin') {
        return Promise.resolve<ApplyOutcome>({ ok: false, error: adminGuardMessage(t) })
      }
      if (decision === 'apply') {
        return applySettingsPatch(next).then((): ApplyOutcome => ({ ok: true }))
      }
      resolveRef.current?.({ ok: false, cancelled: true })
      return new Promise<ApplyOutcome>((resolve) => {
        resolveRef.current = resolve
        setPending(next)
      })
    },
    [t],
  )

  const handleCancel = () => {
    const resolve = resolveRef.current
    resolveRef.current = null
    setPending(null)
    resolve?.({ ok: false, cancelled: true })
  }

  const handleConfirm = async () => {
    const next = pending
    const resolve = resolveRef.current
    resolveRef.current = null
    setPending(null)
    if (!next || !resolve) return
    if (!validateAdminUnchanged(useSettings.getState(), next)) {
      resolve({ ok: false, error: adminGuardMessage(t) })
      return
    }
    await applySettingsPatch(next)
    resolve({ ok: true })
  }

  const confirmDialog: ReactNode = pending ? (
    <ConfirmDialog
      title={t('Apply these settings?', '이 설정을 적용할까요?')}
      description={t(
        'These settings change the AI endpoint or model, delete stored history, change protection or administrator mode, enable the guard, or change developer settings. Apply them?',
        '이 설정은 AI 주소나 모델을 바꾸거나 저장된 기록을 삭제하고, 보호·관리자 모드를 변경하거나 보호 기능·개발자 설정을 적용합니다. 적용할까요?',
      )}
      confirmLabel={t('Apply', '적용')}
      cancelLabel={t('Cancel', '취소')}
      onCancel={handleCancel}
      onConfirm={() => void handleConfirm()}
    />
  ) : null

  return { requestApply, confirmDialog }
}
