import { useT } from '../../../i18n'
import {
  applyRequestSettingsSubset,
  resetRequestSettingsToDefaults,
  serializeRequestSettings,
} from '../../../lib/developerSettings'
import { validateAdminUnchanged } from '../../../lib/settingsApply'
import type { Settings } from '../../../stores/settings'
import ExternalEditorCard, { type EditorValidation } from './ExternalEditorCard'
import { adminGuardMessage } from './useSettingsApply'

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

export function validateRequestSettingsJson(
  parsed: unknown,
  current: Settings,
  t: Translate,
): EditorValidation {
  const result = applyRequestSettingsSubset(current, parsed)
  if (!result.ok) return { ok: false, error: requestSettingsError(result.error, t) }
  if (!validateAdminUnchanged(current, result.next)) {
    return { ok: false, error: adminGuardMessage(t) }
  }
  return result
}

export default function RequestJsonSection() {
  const t = useT()
  return (
    <ExternalEditorCard
      kind="requestSettings"
      title={t('Request settings JSON', '요청 설정 JSON')}
      description={t(
        'Edit provider, answer, free, and privacy in an external editor.',
        'provider, answer, free, privacy 요청 설정을 외부 편집기에서 편집합니다.',
      )}
      hint={t(
        'Saving applies automatically over the current settings. provider.extraJson is stored as text and validated when a request is sent.',
        '저장하면 현재 설정 위에 자동으로 적용됩니다. provider.extraJson은 문자열로 저장되며 실제 요청 시 검증됩니다.',
      )}
      serialize={serializeRequestSettings}
      validate={validateRequestSettingsJson}
      reset={resetRequestSettingsToDefaults}
    />
  )
}
