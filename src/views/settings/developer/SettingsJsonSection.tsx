import { useT } from '../../../i18n'
import {
  applyRawSettingsObject,
  resetSettingsToDefaults,
  serializeSettings,
} from '../../../lib/developerSettings'
import { validateAdminUnchanged } from '../../../lib/settingsApply'
import type { Settings } from '../../../stores/settings'
import ExternalEditorCard, { type EditorValidation } from './ExternalEditorCard'
import { adminGuardMessage } from './useSettingsApply'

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

export function validateRawSettingsJson(
  parsed: unknown,
  current: Settings,
  t: Translate,
): EditorValidation {
  const result = applyRawSettingsObject(parsed, current)
  if (!result.ok) return { ok: false, error: rawSettingsError(result.error, t) }
  if (!validateAdminUnchanged(current, result.next)) {
    return { ok: false, error: adminGuardMessage(t) }
  }
  return result
}

export default function SettingsJsonSection() {
  const t = useT()
  return (
    <ExternalEditorCard
      kind="settings"
      title={t('Settings JSON', '설정 JSON')}
      description={t(
        'Edit the full settings document in an external editor.',
        '전체 설정 JSON을 외부 편집기에서 편집합니다.',
      )}
      hint={t(
        'Saving applies automatically. Missing fields return to defaults, administrator mode cannot change here, and API keys are never included.',
        '저장하면 자동으로 적용됩니다. 빠진 필드는 기본값으로 채워지고 관리자 모드는 여기서 바꿀 수 없으며 API 키는 포함되지 않습니다.',
      )}
      serialize={serializeSettings}
      validate={validateRawSettingsJson}
      reset={resetSettingsToDefaults}
    />
  )
}
