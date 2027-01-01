import { useState } from 'react'
import JsonEditor, { type ApplyOutcome } from '../../../components/JsonEditor'
import { Presence } from '../../../components/Presence'
import { Group, GroupHeader } from '../../../components/ui'
import { useT } from '../../../i18n'
import { applyRequestSettingsSubset, serializeRequestSettings } from '../../../lib/developerSettings'
import { validateAdminUnchanged } from '../../../lib/settingsApply'
import { useSettings, type Settings } from '../../../stores/settings'
import { adminGuardMessage, useSettingsApply } from './useSettingsApply'

type Translate = (en: string, ko: string) => string
type RequestError = 'object' | 'unknown' | 'secret' | 'admin'

export function requestSettingsError(error: RequestError, t: Translate): string {
  switch (error) {
    case 'object':
      return t('Request settings JSON must be an object', '요청 설정 JSON은 객체여야 합니다')
    case 'unknown':
      return t(
        'Request settings can only change provider, answer, free, and privacy',
        '요청 설정에서는 provider, answer, free, privacy만 변경할 수 있습니다',
      )
    case 'secret':
      return t('Secret-like keys are not allowed', '비밀 정보로 보이는 키는 사용할 수 없습니다')
    default:
      return adminGuardMessage(t)
  }
}

export type RequestSettingsValidation =
  | { ok: true; next: Settings }
  | { ok: false; error: string }

export function validateRequestSettingsJson(
  parsed: unknown,
  current: Settings,
  t: Translate,
): RequestSettingsValidation {
  const result = applyRequestSettingsSubset(current, parsed)
  if (!result.ok) return { ok: false, error: requestSettingsError(result.error, t) }
  if (!validateAdminUnchanged(current, result.next)) {
    return { ok: false, error: adminGuardMessage(t) }
  }
  return result
}

export default function RequestJsonSection() {
  const t = useT()
  const settings = useSettings((s) => s)
  const baseline = serializeRequestSettings(settings)
  const { requestApply, confirmDialog } = useSettingsApply()
  const [status, setStatus] = useState('')

  const validate = (parsed: unknown): string | null => {
    const result = validateRequestSettingsJson(parsed, useSettings.getState(), t)
    return result.ok ? null : result.error
  }

  const onApply = async (parsed: unknown): Promise<ApplyOutcome> => {
    const result = validateRequestSettingsJson(parsed, useSettings.getState(), t)
    if (!result.ok) return { ok: false, error: result.error }
    setStatus('')
    const outcome = await requestApply(result.next)
    if (outcome.ok) setStatus(t('Settings applied.', '설정을 적용했습니다.'))
    return outcome
  }

  return (
    <Group>
      <GroupHeader>{t('Request settings JSON', '요청 설정 JSON')}</GroupHeader>
      <div className="space-y-3 px-4 pb-4">
        <JsonEditor
          label={t('Request settings', '요청 설정')}
          value={baseline}
          validate={validate}
          onApply={onApply}
          hint={t(
            'Edit provider, answer, free, and privacy over the current settings. provider.extraJson is stored as text and validated when a request is sent.',
            '현재 설정 위에 provider, answer, free, privacy를 편집합니다. provider.extraJson은 문자열로 저장되며 실제 요청 시 검증됩니다.',
          )}
          minRows={12}
        />
        <Presence show={Boolean(status)} role="status" live="polite">
          <p className="text-xs text-ink-2">{status}</p>
        </Presence>
        {confirmDialog}
      </div>
    </Group>
  )
}
