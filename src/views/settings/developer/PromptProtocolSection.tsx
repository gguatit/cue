import { useId } from 'react'
import { WarningCallout } from '../../../components/WarningCallout'
import { Group, GroupHeader, Select } from '../../../components/ui'
import { useT } from '../../../i18n'
import {
  applyPromptsObject,
  resetPromptSettingsToDefaults,
  serializePromptSettings,
} from '../../../lib/developerSettings'
import { isTauri } from '../../../lib/tauri'
import {
  PROTOCOL_OVERRIDES,
  useSettings,
  type ProtocolOverride,
  type Settings,
} from '../../../stores/settings'
import ExternalEditorCard, { type EditorValidation } from './ExternalEditorCard'

type Translate = (en: string, ko: string) => string
type PromptError = 'object' | 'unknown' | 'type' | 'length'

function protocolLabel(value: ProtocolOverride, t: Translate): string {
  switch (value) {
    case 'auto':
      return t('Auto', '자동')
    case 'chat':
      return t('Chat Completions', 'Chat Completions')
    case 'anthropic':
      return t('Anthropic Messages', 'Anthropic Messages')
    case 'google':
      return t('Google Gemini', 'Google Gemini')
    default:
      return t('Responses', 'Responses')
  }
}

export function effectiveProtocolOverride(
  custom: boolean,
  stored: ProtocolOverride,
): ProtocolOverride {
  return custom ? stored : 'auto'
}

export function promptsSettingsError(error: PromptError, t: Translate): string {
  switch (error) {
    case 'object':
      return t('Prompt settings must be an object', '프롬프트 설정은 객체여야 합니다')
    case 'unknown':
      return t(
        'Prompt settings can only change prompt templates and extraInstruction',
        '프롬프트 설정에서는 프롬프트 템플릿과 extraInstruction만 변경할 수 있습니다',
      )
    case 'type':
      return t('Prompt templates must be strings', '프롬프트 템플릿은 문자열이어야 합니다')
    case 'length':
      return t(
        'Prompt templates are limited to 32,000 characters and extraInstruction to 4,000.',
        '프롬프트 템플릿은 32,000자, extraInstruction은 4,000자로 제한됩니다.',
      )
    default:
      return t('Could not apply settings', '설정을 적용할 수 없습니다')
  }
}

export function validatePromptsJson(
  parsed: unknown,
  current: Settings,
  t: Translate,
): EditorValidation {
  const result = applyPromptsObject(current, parsed)
  if (!result.ok) return { ok: false, error: promptsSettingsError(result.error, t) }
  return result
}

export interface PromptProtocolViewProps {
  protocolOverride: ProtocolOverride
  fallbackProtocolOverride: ProtocolOverride
  primaryCustom: boolean
  fallbackCustom: boolean
  onProtocolChange: (value: ProtocolOverride) => void
  onFallbackProtocolChange: (value: ProtocolOverride) => void
}

export function PromptProtocolView({
  protocolOverride,
  fallbackProtocolOverride,
  primaryCustom,
  fallbackCustom,
  onProtocolChange,
  onFallbackProtocolChange,
}: PromptProtocolViewProps) {
  const t = useT()
  const primaryHintId = useId()
  const fallbackHintId = useId()
  const primaryValue = effectiveProtocolOverride(primaryCustom, protocolOverride)
  const fallbackValue = effectiveProtocolOverride(fallbackCustom, fallbackProtocolOverride)

  return (
    <Group>
      <GroupHeader>{t('Prompt & protocol', '프롬프트와 프로토콜')}</GroupHeader>
      <div className="space-y-4 px-4 pb-4">
        <p className="text-xs leading-relaxed text-ink-3">
          {t(
            'Built-in presets always use automatic protocol. Model list requests are not affected by protocol overrides.',
            '기본 제공 프리셋은 항상 자동 프로토콜을 사용합니다. 모델 목록 요청은 프로토콜 재정의의 영향을 받지 않습니다.',
          )}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor={`${primaryHintId}-select`} className="block text-[12px] font-medium text-ink-2">
              {t('Primary protocol override', '기본 프로토콜 재정의')}
            </label>
            <Select
              id={`${primaryHintId}-select`}
              value={primaryValue}
              disabled={!primaryCustom}
              aria-describedby={primaryHintId}
              onChange={(event) => onProtocolChange(event.target.value as ProtocolOverride)}
            >
              {PROTOCOL_OVERRIDES.map((value) => (
                <option key={value} value={value}>
                  {protocolLabel(value, t)}
                </option>
              ))}
            </Select>
            <p id={primaryHintId} className="text-xs leading-relaxed text-ink-3">
              {primaryCustom
                ? t('Only custom endpoints can override the protocol.', '사용자 지정 엔드포인트에서만 프로토콜을 재정의할 수 있습니다.')
                : t('Built-in presets always use Auto.', '기본 제공 프리셋은 항상 자동을 사용합니다.')}
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor={`${fallbackHintId}-select`} className="block text-[12px] font-medium text-ink-2">
              {t('Fallback protocol override', '대체 프로토콜 재정의')}
            </label>
            <Select
              id={`${fallbackHintId}-select`}
              value={fallbackValue}
              disabled={!fallbackCustom}
              aria-describedby={fallbackHintId}
              onChange={(event) =>
                onFallbackProtocolChange(event.target.value as ProtocolOverride)
              }
            >
              {PROTOCOL_OVERRIDES.map((value) => (
                <option key={value} value={value}>
                  {protocolLabel(value, t)}
                </option>
              ))}
            </Select>
            <p id={fallbackHintId} className="text-xs leading-relaxed text-ink-3">
              {t('Only a custom fallback profile can override the protocol.', '사용자 지정 대체 프로필에서만 프로토콜을 재정의할 수 있습니다.')}
            </p>
          </div>
        </div>
      </div>
    </Group>
  )
}

function PromptProtocolSectionLive() {
  const t = useT()
  const developer = useSettings((state) => state.developer)
  const primaryPreset = useSettings((state) => state.provider.preset)
  const fallbackPreset = useSettings((state) => state.provider.fallbackProfile.preset)
  const setDeveloper = useSettings((state) => state.setDeveloper)

  return (
    <div className="space-y-4">
      <PromptProtocolView
        protocolOverride={developer.protocolOverride}
        fallbackProtocolOverride={developer.fallbackProtocolOverride}
        primaryCustom={primaryPreset === 'custom'}
        fallbackCustom={fallbackPreset === 'custom'}
        onProtocolChange={(protocolOverride) => setDeveloper({ protocolOverride })}
        onFallbackProtocolChange={(fallbackProtocolOverride) =>
          setDeveloper({ fallbackProtocolOverride })
        }
      />
      <ExternalEditorCard
        kind="prompts"
        title={t('Prompt templates', '프롬프트 템플릿')}
        description={t(
          'Edit prompt overrides and extraInstruction in an external editor.',
          '프롬프트 재정의와 추가 지시문을 외부 편집기에서 편집합니다.',
        )}
        hint={t(
          'Keys: choice, choiceHighlight, text, free, paraphrase, repair, extraInstruction. Leave a template empty to use the built-in prompt. Fixed safety and output rules are always appended, and saving applies automatically.',
          '키: choice, choiceHighlight, text, free, paraphrase, repair, extraInstruction. 템플릿을 비우면 기본 프롬프트를 사용합니다. 고정 안전·출력 규칙은 항상 추가되며 저장하면 자동으로 적용됩니다.',
        )}
        serialize={serializePromptSettings}
        validate={validatePromptsJson}
        reset={resetPromptSettingsToDefaults}
      />
      <WarningCallout
        tone="info"
        title={t('Fixed safety and output rules are always appended', '고정 안전·출력 규칙은 항상 추가됩니다')}
      >
        {t(
          'Built-in screenshot safety rules and the output format rules for each target always come after your template and extra instruction. Placeholders are replaced once, and missing required placeholders are added before the fixed rules. Placeholders: {cx}, {cy}, {w}, {h}, {language}, {level}, {instruction}, {text}, {raw}.',
          '기본 제공 스크린샷 안전 규칙과 대상별 출력 형식 규칙은 템플릿과 추가 지시문 뒤에 항상 붙습니다. 플레이스홀더는 한 번만 치환되며, 빠진 필수 플레이스홀더는 고정 규칙 앞에 추가됩니다. 플레이스홀더: {cx}, {cy}, {w}, {h}, {language}, {level}, {instruction}, {text}, {raw}.',
        )}
      </WarningCallout>
    </div>
  )
}

export default function PromptProtocolSection() {
  const t = useT()
  if (!isTauri()) {
    return (
      <Group>
        <GroupHeader>{t('Prompt & protocol', '프롬프트와 프로토콜')}</GroupHeader>
        <div className="px-4 pb-4">
          <p className="text-xs leading-relaxed text-ink-3">
            {t(
              'Run this in the Cue app to edit prompts and protocols.',
              'Cue 앱에서 실행하면 프롬프트와 프로토콜을 편집할 수 있습니다.',
            )}
          </p>
        </div>
      </Group>
    )
  }
  return <PromptProtocolSectionLive />
}
