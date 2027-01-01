import { useState } from 'react'
import JsonEditor, { type ApplyOutcome } from '../../../components/JsonEditor'
import { Presence } from '../../../components/Presence'
import { Group, GroupHeader } from '../../../components/ui'
import { useT } from '../../../i18n'
import { applyRawSettingsObject, serializeSettings } from '../../../lib/developerSettings'
import { validateAdminUnchanged } from '../../../lib/settingsApply'
import { useSettings, type Settings } from '../../../stores/settings'
import { adminGuardMessage, useSettingsApply } from './useSettingsApply'

type Translate = (en: string, ko: string) => string
type RawError = 'object' | 'secret' | 'admin'

export function rawSettingsError(error: RawError, t: Translate): string {
  switch (error) {
    case 'object':
      return t('Settings JSON must be an object', '설정 JSON은 객체여야 합니다')
    case 'secret':
      return t('Secret-like keys are not allowed', '비밀 정보로 보이는 키는 사용할 수 없습니다')
    default:
      return adminGuardMessage(t)
  }
}

export type RawSettingsValidation =
  | { ok: true; next: Settings }
  | { ok: false; error: string }

export function validateRawSettingsJson(
  parsed: unknown,
  current: Settings,
  t: Translate,
): RawSettingsValidation {
  const result = applyRawSettingsObject(parsed, current)
  if (!result.ok) return { ok: false, error: rawSettingsError(result.error, t) }
  if (!validateAdminUnchanged(current, result.next)) {
    return { ok: false, error: adminGuardMessage(t) }
  }
  return result
}

export default function SettingsJsonSection() {
  const t = useT()
  const settings = useSettings((s) => s)
  const baseline = serializeSettings(settings)
  const { requestApply, confirmDialog } = useSettingsApply()
  const [status, setStatus] = useState('')

  const validate = (parsed: unknown): string | null => {
    const result = validateRawSettingsJson(parsed, useSettings.getState(), t)
    return result.ok ? null : result.error
  }

  const onApply = async (parsed: unknown): Promise<ApplyOutcome> => {
    const result = validateRawSettingsJson(parsed, useSettings.getState(), t)
    if (!result.ok) return { ok: false, error: result.error }
    setStatus('')
    const outcome = await requestApply(result.next)
    if (outcome.ok) setStatus(t('Settings applied.', '설정을 적용했습니다.'))
    return outcome
  }

  return (
    <Group>
      <GroupHeader>{t('Settings JSON', '설정 JSON')}</GroupHeader>
      <div className="space-y-3 px-4 pb-4">
        <JsonEditor
          label={t('All settings', '전체 설정')}
          value={baseline}
          validate={validate}
          onApply={onApply}
          hint={t(
            'Edit the full settings document. Missing fields return to defaults, administrator mode cannot change here, and API keys are never included.',
            '전체 설정 문서를 편집합니다. 빠진 필드는 기본값으로 채워지고 관리자 모드는 여기서 바꿀 수 없으며 API 키는 포함되지 않습니다.',
          )}
          minRows={14}
        />
        <Presence show={Boolean(status)} role="status" live="polite">
          <p className="text-xs text-ink-2">{status}</p>
        </Presence>
        {confirmDialog}
      </div>
    </Group>
  )
}
