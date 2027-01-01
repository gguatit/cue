import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { useT } from '../../../i18n'
import {
  applySettingsPatch,
  needsApplyConfirm,
  validateAdminUnchanged,
} from '../../../lib/settingsApply'
import { useSettings, type Settings } from '../../../stores/settings'

type Translate = (en: string, ko: string) => string

export type ApplyOutcome = { ok: true } | { ok: false; cancelled?: boolean; error?: string }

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

export function partialApplyMessage(t: Translate): string {
  return t(
    'Settings saved. Some shortcuts or protection settings could not be applied; check them.',
    '설정을 저장했습니다. 일부 단축키·보호 설정을 적용하지 못했습니다. 확인하세요.',
  )
}

export function applyOutcomeFor(applied: boolean, t: Translate): ApplyOutcome {
  return applied ? { ok: true } : { ok: false, error: partialApplyMessage(t) }
}

export async function settleSettingsApply(
  apply: () => Promise<boolean>,
  t: Translate,
): Promise<ApplyOutcome> {
  try {
    return applyOutcomeFor(await apply(), t)
  } catch {
    return { ok: false, error: partialApplyMessage(t) }
  }
}

export function useSettingsApply() {
  const t = useT()
  const [pending, setPending] = useState<Settings | null>(null)
  const resolveRef = useRef<((outcome: ApplyOutcome) => void) | null>(null)

  useEffect(
    () => () => {
      const resolve = resolveRef.current
      resolveRef.current = null
      resolve?.({ ok: false, cancelled: true })
    },
    [],
  )

  const requestApply = useCallback(
    (next: Settings): Promise<ApplyOutcome> => {
      const decision = settingsApplyDecision(useSettings.getState(), next)
      if (decision === 'admin') {
        return Promise.resolve<ApplyOutcome>({ ok: false, error: adminGuardMessage(t) })
      }
      if (decision === 'apply') {
        return settleSettingsApply(() => applySettingsPatch(next), t)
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
    resolve(await settleSettingsApply(() => applySettingsPatch(next), t))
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
