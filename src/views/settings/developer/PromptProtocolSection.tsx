import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Presence } from '../../../components/Presence'
import { WarningCallout } from '../../../components/WarningCallout'
import { Button, Group, GroupHeader, SegmentedControl, Select } from '../../../components/ui'
import { errorMessage, useT } from '../../../i18n'
import { devPromptDefaults, isTauri, type PromptDefaults } from '../../../lib/tauri'
import {
  PROTOCOL_OVERRIDES,
  useSettings,
  type DeveloperSettings,
  type ProtocolOverride,
} from '../../../stores/settings'

type Translate = (en: string, ko: string) => string

export const PROMPT_TARGETS = [
  'choice',
  'choiceHighlight',
  'text',
  'free',
  'paraphrase',
  'repair',
] as const
export type PromptTarget = (typeof PROMPT_TARGETS)[number]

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

function targetLabel(target: PromptTarget, t: Translate): string {
  switch (target) {
    case 'choice':
      return t('Multiple choice', '객관식')
    case 'choiceHighlight':
      return t('Choice + highlight', '객관식 + 하이라이트')
    case 'text':
      return t('Descriptive', '서술형')
    case 'free':
      return t('Free mode', '자유 모드')
    case 'paraphrase':
      return t('Paraphrase', '패러프레이즈')
    default:
      return t('Repair', '응답 복구')
  }
}

function placeholderHint(target: PromptTarget, t: Translate): string {
  switch (target) {
    case 'choice':
    case 'choiceHighlight':
      return t('Placeholders: {cx}, {cy}, {w}, {h}', '플레이스홀더: {cx}, {cy}, {w}, {h}')
    case 'text':
      return t(
        'Placeholders: {cx}, {cy}, {w}, {h}, {language}, {level}',
        '플레이스홀더: {cx}, {cy}, {w}, {h}, {language}, {level}',
      )
    case 'free':
      return t(
        'Placeholders: {cx}, {cy}, {w}, {h}, {instruction}, {language}, {level}',
        '플레이스홀더: {cx}, {cy}, {w}, {h}, {instruction}, {language}, {level}',
      )
    case 'paraphrase':
      return t('Placeholders: {text}', '플레이스홀더: {text}')
    default:
      return t('Placeholders: {raw}', '플레이스홀더: {raw}')
  }
}

export function effectiveProtocolOverride(
  custom: boolean,
  stored: ProtocolOverride,
): ProtocolOverride {
  return custom ? stored : 'auto'
}

export function promptClearedMessage(target: PromptTarget, t: Translate): string {
  if (target === 'repair') {
    return t(
      'Repair override cleared; only the fixed rules apply.',
      '응답 복구 재정의를 지웠습니다. 고정 규칙만 적용됩니다.',
    )
  }
  return t(
    'Prompt override cleared; the built-in prompt is used.',
    '프롬프트 재정의를 지웠습니다. 기본 프롬프트를 사용합니다.',
  )
}

function errorCode(error: unknown, fallback: string): string {
  return typeof error === 'string' && error ? error : fallback
}

const textareaClass =
  'w-full select-text rounded-[10px] border border-separator/80 bg-surface-2 px-3 py-2 font-mono text-[12px] leading-5 text-ink transition-colors placeholder:text-ink-3 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-50'

export interface PromptProtocolViewProps {
  protocolOverride: ProtocolOverride
  fallbackProtocolOverride: ProtocolOverride
  primaryCustom: boolean
  fallbackCustom: boolean
  target: PromptTarget
  draft: string
  promptOverrides: DeveloperSettings['promptOverrides']
  extraDraft: string
  defaults: PromptDefaults | null
  defaultsLoading: boolean
  status: string
  error: string | null
  onProtocolChange: (value: ProtocolOverride) => void
  onFallbackProtocolChange: (value: ProtocolOverride) => void
  onTargetChange: (target: PromptTarget) => void
  onDraftChange: (value: string) => void
  onApplyPrompt: () => void
  onClearOverride: () => void
  onLoadBuiltIn: () => void
  onExtraDraftChange: (value: string) => void
  onApplyExtra: () => void
}

export function PromptProtocolView({
  protocolOverride,
  fallbackProtocolOverride,
  primaryCustom,
  fallbackCustom,
  target,
  draft,
  promptOverrides,
  extraDraft,
  defaults,
  defaultsLoading,
  status,
  error,
  onProtocolChange,
  onFallbackProtocolChange,
  onTargetChange,
  onDraftChange,
  onApplyPrompt,
  onClearOverride,
  onLoadBuiltIn,
  onExtraDraftChange,
  onApplyExtra,
}: PromptProtocolViewProps) {
  const t = useT()
  const promptId = useId()
  const promptHintId = useId()
  const promptLengthId = useId()
  const promptEmptyId = useId()
  const errorId = useId()
  const extraId = useId()
  const extraHintId = useId()
  const primaryHintId = useId()
  const fallbackHintId = useId()
  const storedOverride = promptOverrides[target].trim().length > 0
  const emptyDefault = defaults !== null && defaults[target].trim() === ''
  const primaryValue = effectiveProtocolOverride(primaryCustom, protocolOverride)
  const fallbackValue = effectiveProtocolOverride(fallbackCustom, fallbackProtocolOverride)
  const promptDescribedBy = [promptHintId, promptLengthId, emptyDefault ? promptEmptyId : null, error ? errorId : null]
    .filter(Boolean)
    .join(' ')
  const extraDescribedBy = [extraHintId, error ? errorId : null].filter(Boolean).join(' ')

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
              {fallbackCustom
                ? t('Only a custom fallback profile can override the protocol.', '사용자 지정 대체 프로필에서만 프로토콜을 재정의할 수 있습니다.')
                : t('A custom fallback profile can use a protocol override.', '사용자 지정 대체 프로필에서만 프로토콜을 재정의할 수 있습니다.')}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <SegmentedControl
            label={t('Prompt target', '프롬프트 대상')}
            value={target}
            options={PROMPT_TARGETS.map((item) => ({ value: item, label: targetLabel(item, t) }))}
            onChange={onTargetChange}
          />
          <div className="space-y-1.5">
            <label htmlFor={promptId} className="block text-[12px] font-medium text-ink-2">
              {t('Template for {target}', '{target} 템플릿').replace(
                '{target}',
                targetLabel(target, t),
              )}
            </label>
            <p id={promptHintId} className="text-xs leading-relaxed text-ink-3">
              {placeholderHint(target, t)}
            </p>
            <textarea
              id={promptId}
              value={draft}
              rows={12}
              spellCheck={false}
              maxLength={32000}
              aria-invalid={Boolean(error)}
              aria-describedby={promptDescribedBy}
              onChange={(event) => onDraftChange(event.target.value)}
              placeholder={t('Enter a custom template', '사용자 템플릿을 입력하세요')}
              className={textareaClass}
            />
            <p id={promptLengthId} className="text-xs leading-relaxed text-ink-3">
              {t(
                'Leave empty to use the built-in prompt. Maximum 32,000 characters.',
                '비워 두면 기본 프롬프트를 사용합니다. 최대 32,000자.',
              )}
            </p>
            {emptyDefault && (
              <p id={promptEmptyId} className="text-xs leading-relaxed text-ink-3">
                {t(
                  'This target has no editable built-in template; the fixed rules apply.',
                  '이 대상에는 편집 가능한 기본 템플릿이 없으며 고정 규칙만 적용됩니다.',
                )}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={defaultsLoading}
                onClick={onLoadBuiltIn}
              >
                {defaultsLoading
                  ? t('Loading built-in…', '기본값 불러오는 중…')
                  : t('Load built-in', '기본값 불러오기')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={!storedOverride}
                onClick={onClearOverride}
              >
                {t('Clear override', '재정의 지우기')}
              </Button>
              <Button type="button" variant="primary" onClick={onApplyPrompt}>
                {t('Apply prompt', '프롬프트 적용')}
              </Button>
            </div>
          </div>
        </div>

        <div className="space-y-1.5 border-t border-separator/60 pt-4">
          <label htmlFor={extraId} className="block text-[12px] font-medium text-ink-2">
            {t('Additional instruction', '추가 지시문')}
          </label>
          <p id={extraHintId} className="text-xs leading-relaxed text-ink-3">
            {t(
              'Added to choice, text, and free prompts before the fixed rules. Maximum 4,000 characters.',
              '객관식·서술형·자유 모드 프롬프트의 고정 규칙 앞에 추가됩니다. 최대 4,000자.',
            )}
          </p>
          <textarea
            id={extraId}
            value={extraDraft}
            rows={4}
            spellCheck={false}
            maxLength={4000}
            aria-invalid={Boolean(error)}
            aria-describedby={extraDescribedBy}
            onChange={(event) => onExtraDraftChange(event.target.value)}
            placeholder={t('Optional extra guidance', '선택적 추가 지시')}
            className={textareaClass}
          />
          <Button type="button" variant="secondary" onClick={onApplyExtra}>
            {t('Apply instruction', '지시문 적용')}
          </Button>
        </div>

        <WarningCallout
          tone="info"
          title={t('Fixed safety and output rules are always appended', '고정 안전·출력 규칙은 항상 추가됩니다')}
        >
          {t(
            'Built-in screenshot safety rules and the output format rules for each target always come after your template and extra instruction. Placeholders are replaced once, and missing required placeholders are added before the fixed rules.',
            '기본 제공 스크린샷 안전 규칙과 대상별 출력 형식 규칙은 템플릿과 추가 지시문 뒤에 항상 붙습니다. 플레이스홀더는 한 번만 치환되며, 빠진 필수 플레이스홀더는 고정 규칙 앞에 추가됩니다.',
          )}
        </WarningCallout>

        <Presence show={defaultsLoading} role="status" live="polite">
          <p className="text-xs text-ink-3">
            {t('Loading built-in prompts…', '기본 프롬프트를 불러오는 중…')}
          </p>
        </Presence>
        <Presence show={Boolean(error)} role="alert" live="assertive">
          {error && (
            <div id={errorId}>
              <WarningCallout tone="danger" title={t('Prompt error', '프롬프트 오류')}>
                {errorMessage(error)}
              </WarningCallout>
            </div>
          )}
        </Presence>
        <Presence show={Boolean(status)} role="status" live="polite">
          <p className="text-xs text-ink-2">{status}</p>
        </Presence>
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
  const setPromptOverrides = useSettings((state) => state.setDeveloperPromptOverrides)
  const [target, setTarget] = useState<PromptTarget>('choice')
  const [draft, setDraft] = useState(developer.promptOverrides.choice)
  const [extraDraft, setExtraDraft] = useState(developer.extraInstruction)
  const [defaults, setDefaults] = useState<PromptDefaults | null>(null)
  const [defaultsLoading, setDefaultsLoading] = useState(true)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const loadDefaults = useCallback(async () => {
    setDefaultsLoading(true)
    setError(null)
    try {
      const next = await devPromptDefaults()
      if (!mountedRef.current) return
      setDefaults(next)
    } catch (failure) {
      if (mountedRef.current) setError(errorCode(failure, 'config'))
    } finally {
      if (mountedRef.current) setDefaultsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadDefaults()
  }, [loadDefaults])

  useEffect(() => {
    setDraft(developer.promptOverrides[target])
  }, [target, developer.promptOverrides[target]])

  useEffect(() => {
    setExtraDraft(developer.extraInstruction)
  }, [developer.extraInstruction])

  const handleTargetChange = (next: PromptTarget) => {
    setTarget(next)
    setDraft(developer.promptOverrides[next])
    setStatus('')
    setError(null)
  }

  const handleLoadBuiltIn = () => {
    if (defaults === null) {
      void loadDefaults()
      return
    }
    const value = defaults[target]
    setDraft(value)
    setError(null)
    setStatus(
      value.trim()
        ? t(
            'Built-in template loaded into the draft. Apply to use it.',
            '기본 템플릿을 초안에 불러왔습니다. 사용하려면 적용하세요.',
          )
        : t(
            'No editable built-in template for this target. Clear the override to use the fixed rules.',
            '이 대상에는 편집 가능한 기본 템플릿이 없습니다. 재정의를 지우면 고정 규칙을 사용합니다.',
          ),
    )
  }

  const handleApplyPrompt = () => {
    const value = draft.trim() ? draft : ''
    setPromptOverrides({ [target]: value })
    const saved = useSettings.getState().developer.promptOverrides[target]
    setDraft(saved)
    setError(null)
    setStatus(
      saved.trim()
        ? t('Prompt override applied.', '프롬프트 재정의를 적용했습니다.')
        : promptClearedMessage(target, t),
    )
  }

  const handleClearOverride = () => {
    setPromptOverrides({ [target]: '' })
    setDraft('')
    setError(null)
    setStatus(promptClearedMessage(target, t))
  }

  const handleApplyExtra = () => {
    const value = extraDraft.trim() ? extraDraft : ''
    setDeveloper({ extraInstruction: value })
    const saved = useSettings.getState().developer.extraInstruction
    setExtraDraft(saved)
    setError(null)
    setStatus(
      saved
        ? t('Additional instruction applied.', '추가 지시문을 적용했습니다.')
        : t('Additional instruction cleared.', '추가 지시문을 지웠습니다.'),
    )
  }

  return (
    <PromptProtocolView
      protocolOverride={developer.protocolOverride}
      fallbackProtocolOverride={developer.fallbackProtocolOverride}
      primaryCustom={primaryPreset === 'custom'}
      fallbackCustom={fallbackPreset === 'custom'}
      target={target}
      draft={draft}
      promptOverrides={developer.promptOverrides}
      extraDraft={extraDraft}
      defaults={defaults}
      defaultsLoading={defaultsLoading}
      status={status}
      error={error}
      onProtocolChange={(protocolOverride) => setDeveloper({ protocolOverride })}
      onFallbackProtocolChange={(fallbackProtocolOverride) =>
        setDeveloper({ fallbackProtocolOverride })
      }
      onTargetChange={handleTargetChange}
      onDraftChange={setDraft}
      onApplyPrompt={handleApplyPrompt}
      onClearOverride={handleClearOverride}
      onLoadBuiltIn={handleLoadBuiltIn}
      onExtraDraftChange={setExtraDraft}
      onApplyExtra={handleApplyExtra}
    />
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
