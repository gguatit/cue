import { useEffect, useRef, useState } from 'react'
import {
  checkExtra,
  clearApiKey,
  hasApiKey,
  isTauri,
  listModels,
  setApiKey,
  testConnection,
} from '../../lib/tauri'
import { errorMessage, useT } from '../../i18n'
import { filterChatModels, nextModel, nextVerifyModel } from '../../lib/modelPick'
import { fallbackIgnoredByLocalOnly, isLoopbackUrl, needsApiKey } from '../../lib/localEndpoint'
import { capabilityStale, getCapability, setVisionCapability } from '../../lib/modelCapabilities'
import { buildDevOverrides } from '../../lib/developerSettings'
import {
  PRESETS,
  useSettings,
  type AnswerLanguage,
  type AnswerLevel,
} from '../../stores/settings'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { useAnswer } from '../../stores/answer'
import ConfirmDialog from '../../components/ConfirmDialog'
import { Presence } from '../../components/Presence'
import { layoutSpring } from '../../lib/motion'
import { Button, Field, Group, GroupHeader, Input, Select, Toggle } from '../../components/ui'

export function fallbackUsedText(t: (en: string, ko: string) => string): string {
  return ` · ${t('Fallback used', '대체 사용')}`
}

function ModelChips({
  models,
  selected,
  onSelect,
}: {
  models: string[]
  selected: string
  onSelect: (model: string) => void
}) {
  if (models.length === 0) return null
  return (
    <LayoutGroup>
      <div className="mt-2 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
        {models.map((m) => (
          <motion.button
            key={m}
            layout="position"
            transition={layoutSpring}
            type="button"
            onClick={() => onSelect(m)}
            className={`rounded-md border px-2 py-1 text-xs transition-colors ${
              m === selected
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-separator bg-surface-2 text-ink hover:border-ink-3'
            }`}
          >
            {m}
          </motion.button>
        ))}
      </div>
    </LayoutGroup>
  )
}

export default function AiTab() {
  const t = useT()
  const provider = useSettings((s) => s.provider)
  const setProvider = useSettings((s) => s.setProvider)
  const answer = useSettings((s) => s.answer)
  const setAnswer = useSettings((s) => s.setAnswer)
  const privacy = useSettings((s) => s.privacy)
  const setPrivacy = useSettings((s) => s.setPrivacy)
  const lastRequest = useAnswer((s) => s.lastRequest)
  const [keyInput, setKeyInput] = useState('')
  const [keyState, setKeyState] = useState<'saved' | 'none' | 'unknown'>('none')
  const [fallbackKeyState, setFallbackKeyState] = useState<'saved' | 'none' | 'unknown'>('unknown')
  const fallbackPreset = provider.fallbackProfile.preset
  const fallbackProfileNeedsKey =
    fallbackPreset !== '' &&
    needsApiKey(fallbackPreset, provider.fallbackProfile.baseUrl)
  const fallbackLocalOnlyIgnored = fallbackIgnoredByLocalOnly(
    privacy.localOnly,
    fallbackPreset,
    provider.fallbackProfile.baseUrl,
  )
  const [status, setStatus] = useState('')
  const capability = getCapability(provider.preset, provider.baseUrl, provider.model)
  const [statusKind, setStatusKind] = useState<'idle' | 'ok' | 'warn' | 'err'>('idle')
  const [countdown, setCountdown] = useState(0)
  const [models, setModels] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [extraDraft, setExtraDraft] = useState(provider.extraJson)
  const [extraError, setExtraError] = useState('')
  const [extraWarnings, setExtraWarnings] = useState<string[]>([])
  const loadId = useRef(0)
  const keyId = useRef(0)
  const testTimer = useRef<ReturnType<typeof setInterval> | null>(null)

  const usageText = (usage: { input?: number; output?: number; total?: number }) =>
    t(
      'Tokens {input} in / {output} out / {total} total',
      '토큰 입력 {input} / 출력 {output} / 합계 {total}',
    )
      .replace('{input}', String(usage.input ?? '—'))
      .replace('{output}', String(usage.output ?? '—'))
      .replace('{total}', String(usage.total ?? '—'))

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      if (!isTauri()) {
        setExtraWarnings([])
        return
      }
      void checkExtra(provider.preset, provider.model, extraDraft)
        .then((warnings) => {
          if (!cancelled) setExtraWarnings(warnings)
        })
        .catch(() => {
          if (!cancelled) setExtraWarnings([])
        })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [provider.preset, provider.model, extraDraft])

  const extraWarningText = (code: string) => {
    switch (code) {
      case 'extra_token_chat':
        return t(
          'This model uses Chat Completions. Use max_tokens or max_completion_tokens, not max_output_tokens.',
          '이 모델은 Chat Completions를 사용합니다. max_output_tokens가 아니라 max_tokens 또는 max_completion_tokens를 쓰세요.',
        )
      case 'extra_token_responses':
        return t(
          'This model uses the Responses API. Use max_output_tokens, not max_tokens.',
          '이 모델은 Responses API를 사용합니다. max_tokens가 아니라 max_output_tokens를 쓰세요.',
        )
      case 'extra_token_anthropic':
        return t(
          'This model uses the Anthropic API. Use max_tokens.',
          '이 모델은 Anthropic API를 사용합니다. max_tokens를 쓰세요.',
        )
      case 'extra_token_google':
        return t(
          'This model uses the Google API. Use generationConfig.maxOutputTokens.',
          '이 모델은 Google API를 사용합니다. generationConfig.maxOutputTokens를 쓰세요.',
        )
      case 'extra_parse_risk':
        return t(
          'tools, tool_choice, n, and stream_options can break answer parsing. Remove them for Cue.',
          'tools, tool_choice, n, stream_options는 답변 파싱을 깨뜨릴 수 있습니다. Cue에서는 제거하세요.',
        )
      default:
        return code
    }
  }

  const refreshKey = async (preset: string): Promise<'saved' | 'none' | 'unknown'> => {
    const id = ++keyId.current
    try {
      const has = await hasApiKey(preset)
      if (
        id !== keyId.current ||
        useSettings.getState().provider.preset !== preset
      ) {
        return 'none'
      }
      const next = has ? 'saved' : 'none'
      setKeyState(next)
      return next
    } catch {
      if (
        id !== keyId.current ||
        useSettings.getState().provider.preset !== preset
      ) {
        return 'none'
      }
      setKeyState('unknown')
      void useAnswer.getState().logError('keystore')
      return 'unknown'
    }
  }

  const cancelLoad = () => {
    loadId.current++
    setBusy(false)
  }

  const load = async (presetId: string, baseUrl: string, model: string, autoPick = true) => {
    const id = ++loadId.current
    setBusy(true)
    try {
      const list = filterChatModels(
        await listModels(presetId, baseUrl, useSettings.getState().privacy.localOnly),
        presetId,
      )
      if (id !== loadId.current) return
      if (useSettings.getState().provider.preset !== presetId) return
      setModels(list)
      const next = nextModel(list, presetId, PRESETS[presetId]?.placeholder ?? '', model)
      if (
        autoPick &&
        next &&
        next !== model &&
        useSettings.getState().provider.model === model
      ) {
        setProvider({ model: next })
      }
      setStatus(
        list.length
          ? t('Models loaded ({count})', '모델 {count}개 불러옴').replace('{count}', String(list.length))
          : t('No models found', '모델을 찾지 못했습니다'),
      )
      setStatusKind(list.length ? 'ok' : 'idle')
    } catch (e) {
      if (id !== loadId.current) return
      setStatus(errorMessage(String(e)))
      setStatusKind('err')
    } finally {
      if (id === loadId.current) setBusy(false)
    }
  }

  useEffect(() => {
    void (async () => {
      if ((await refreshKey(provider.preset)) === 'saved') {
        await load(provider.preset, provider.baseUrl, provider.model)
      }
    })()
    // ponytail: load once on mount; later preset/key changes load explicitly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!fallbackProfileNeedsKey) {
      setFallbackKeyState('unknown')
      return
    }
    let cancelled = false
    setFallbackKeyState('unknown')
    void hasApiKey(fallbackPreset)
      .then((has) => {
        if (!cancelled) setFallbackKeyState(has ? 'saved' : 'none')
      })
      .catch(() => {
        if (!cancelled) setFallbackKeyState('unknown')
      })
    return () => {
      cancelled = true
    }
  }, [fallbackPreset, fallbackProfileNeedsKey, provider.preset, keyState])

  useEffect(() => {
    return () => {
      loadId.current++
      keyId.current++
      clearTestTimer()
    }
  }, [])

  const save = async () => {
    if (!keyInput.trim()) return
    stopRealTest()
    try {
      await setApiKey(provider.preset, keyInput.trim())
      setKeyInput('')
      setKeyState('saved')
      setStatus(t('Saved', '저장됨'))
      setStatusKind('ok')
      await refreshKey(provider.preset)
      await load(provider.preset, provider.baseUrl, provider.model)
    } catch (e) {
      setStatus(errorMessage(String(e)))
      setStatusKind('err')
    }
  }
  const remove = async () => {
    cancelLoad()
    stopRealTest()
    try {
      await clearApiKey(provider.preset)
      setKeyState('none')
      setModels([])
      setStatus('')
      setStatusKind('idle')
      await refreshKey(provider.preset)
    } catch (e) {
      setStatus(errorMessage(String(e)))
      setStatusKind('err')
    }
  }
  const test = async () => {
    setStatus(t('Testing…', '테스트 중…'))
    setStatusKind('idle')
    try {
      const ok = await testConnection(
        provider.preset,
        provider.baseUrl,
        provider.model,
        provider.extraJson,
        useSettings.getState().privacy.localOnly,
        buildDevOverrides(useSettings.getState())?.protocolOverride ?? 'auto',
      )
      setVisionCapability(provider.preset, provider.baseUrl, provider.model, ok)
      if (ok) {
        setStatus(t('OK', '성공'))
        setStatusKind('ok')
      } else {
        setStatus(errorMessage('vision'))
        setStatusKind('warn')
        void useAnswer.getState().logError('vision')
      }
    } catch (e) {
      setStatus(errorMessage(String(e)))
      setStatusKind('err')
    }
  }
  const clearTestTimer = () => {
    if (testTimer.current) {
      clearInterval(testTimer.current)
      testTimer.current = null
    }
  }

  const stopRealTest = () => {
    clearTestTimer()
    setCountdown(0)
  }

  const realTest = () => {
    if (countdown > 0) return
    stopRealTest()
    let remaining = 5
    setCountdown(remaining)
    testTimer.current = setInterval(() => {
      remaining -= 1
      setCountdown(remaining)
      if (remaining <= 0) {
        stopRealTest()
        void useAnswer.getState().run(false)
      }
    }, 1000)
  }
  const toggleConsensus = (next: boolean) => {
    if (!next) {
      setProvider({ consensus: false })
      return
    }
    const current = provider.verifyModel.trim()
    if (current && current !== provider.model) {
      setProvider({ consensus: true })
      return
    }
    const picked = nextVerifyModel(models, provider.model)
    setProvider({
      consensus: true,
      verifyModel: picked ?? provider.verifyModel,
    })
  }

  const useLocalEndpoint = (baseUrl: string) => {
    cancelLoad()
    stopRealTest()
    setProvider({ preset: 'custom', baseUrl, model: '' })
    setModels([])
    setStatus('')
    setStatusKind('idle')
    void load('custom', baseUrl, '')
  }

  const applyExtra = () => {
    setExtraError('')
    if (extraDraft.trim()) {
      try {
        const parsed: unknown = JSON.parse(extraDraft)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setExtraError(t('Invalid JSON', '올바른 JSON이 아닙니다'))
          return
        }
        const reserved = ['temperature', 'model', 'messages', 'input', 'contents', 'stream', 'stream_options']
        if (Object.keys(parsed).some((key) => reserved.includes(key))) {
          setExtraError(
            t(
              'Reserved keys cannot be overridden.',
              '예약된 키는 덮어쓸 수 없습니다.',
            ),
          )
          return
        }
      } catch {
        setExtraError(t('Invalid JSON', '올바른 JSON이 아닙니다'))
        return
      }
    }
    setProvider({ extraJson: extraDraft.trim() })
  }
  const clearExtra = () => {
    setExtraDraft('')
    setExtraError('')
    setProvider({ extraJson: '' })
    setStatus(t('Extra parameters cleared', '추가 파라미터를 비웠습니다'))
    setStatusKind('ok')
  }

  const apiKeySection = (
    <Group className="space-y-3 p-4">
      <GroupHeader className="px-0 pb-0 pt-0">{t('API key', 'API 키')}</GroupHeader>
      <div className="flex gap-2">
        <Input
          type="password"
          className="flex-1"
          aria-label={t('API key', 'API 키')}
          value={keyInput}
          onChange={(e) => setKeyInput(e.target.value)}
          placeholder={keyState === 'saved' ? t('Saved', '저장됨') : ''}
        />
        <Button variant="primary" disabled={!keyInput.trim()} onClick={save}>
          {t('Save', '저장')}
        </Button>
        <Button
          variant="danger"
          disabled={keyState === 'none'}
          onClick={() => setConfirmDelete(true)}
        >
          {t('Delete', '삭제')}
        </Button>
      </div>
      <div className="mt-3">
        <span
          className={`rounded-md px-2 py-0.5 text-xs ${
            keyState === 'saved'
              ? 'bg-success/10 text-success'
              : keyState === 'none'
                ? 'bg-surface-3 text-ink-2'
                : 'bg-danger/10 text-danger'
          }`}
        >
          {keyState === 'saved'
            ? t('Registered', '등록됨')
            : keyState === 'none'
              ? t('Not set', '설정 안 됨')
              : t('Unavailable', '확인할 수 없음')}
        </span>
      </div>
      {provider.preset === 'custom' && isLoopbackUrl(provider.baseUrl) && (
        <p className="mt-2 text-xs text-success">
          {t(
            'No API key is required for this loopback endpoint. Leave the key blank.',
            '이 루프백 주소에는 API 키가 필요하지 않습니다. 키를 비워 두세요.',
          )}
        </p>
      )}
    </Group>
  )

  return (
    <div className="space-y-4">
      <Group className="space-y-3 p-4">
        <GroupHeader className="px-0 pb-0 pt-0">
          {t('Local AI', '로컬 AI')}
        </GroupHeader>
        <p className="text-xs leading-relaxed text-ink-3">
          {t(
            'Connect Ollama or LM Studio through its OpenAI-compatible server. The selected model must support vision. Ollama: run ollama serve. LM Studio: Developer → Start Server.',
            'Ollama 또는 LM Studio의 OpenAI 호환 서버에 연결합니다. 선택한 모델은 비전을 지원해야 합니다. Ollama는 ollama serve를 실행하고, LM Studio는 Developer → Start Server를 켜세요.',
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => useLocalEndpoint('http://127.0.0.1:11434/v1')}>
            Ollama
          </Button>
          <Button onClick={() => useLocalEndpoint('http://127.0.0.1:1234/v1')}>
            LM Studio
          </Button>
        </div>
        <p className="text-xs text-ink-3">
          {t(
            'These buttons switch Cue to the Custom provider and load its models.',
            '이 버튼은 Cue를 Custom 프로바이더로 전환하고 모델 목록을 불러옵니다.',
          )}
        </p>
        <Toggle
          checked={privacy.localOnly}
          onChange={(localOnly) => setPrivacy({ localOnly })}
          label={t('Local only', '로컬 전용')}
          hint={t(
            'Blocks every non-loopback AI request. Only Custom loopback endpoints such as Ollama or LM Studio are allowed.',
            '루프백이 아닌 모든 AI 요청을 차단합니다. Ollama·LM Studio 같은 Custom 루프백 주소만 허용합니다.',
          )}
        />
        {privacy.localOnly && !(provider.preset === 'custom' && isLoopbackUrl(provider.baseUrl)) && (
          <p className="text-xs text-warning">
            {t(
              'Local-only mode is on. This provider is not a loopback endpoint, so requests will be blocked.',
              '로컬 전용 모드가 켜져 있습니다. 이 공급자는 루프백 주소가 아니어서 요청이 차단됩니다.',
            )}
          </p>
        )}
        {provider.preset === 'custom' && isLoopbackUrl(provider.baseUrl) && (
          <p className="text-xs text-success">
            {t(
              'Loopback endpoint selected: no API key is required. Load models after the server is running.',
              '루프백 주소가 선택되었습니다. API 키는 필요하지 않습니다. 서버를 켠 뒤 모델을 불러오세요.',
            )}
          </p>
        )}
        {statusKind === 'err' && (
          <Presence
            show={Boolean(status)}
            role="status"
            live="polite"
            className="text-xs text-danger"
          >
            {status}
          </Presence>
        )}
      </Group>
      {apiKeySection}
      <Group className="space-y-4 p-4">
        <GroupHeader className="px-0 pb-0 pt-0">
          {t('AI provider', 'AI 프로바이더')}
        </GroupHeader>
        <Field label={t('Provider', '프로바이더')}>
          <Select
            value={provider.preset}
            onChange={(e) => {
              const id = e.target.value
              const p = PRESETS[id]
              cancelLoad()
              stopRealTest()
              setProvider({ preset: id, baseUrl: p.baseUrl, model: p.placeholder })
              setModels([])
              setKeyInput('')
              setStatus('')
              setStatusKind('idle')
              void (async () => {
                if ((await refreshKey(id)) === 'saved') {
                  await load(id, p.baseUrl, p.placeholder)
                }
              })()
            }}
          >
            {Object.entries(PRESETS).map(([id, p]) => (
              <option key={id} value={id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Base URL', 'API 주소')}>
          <Input
            value={provider.baseUrl}
            disabled={provider.preset !== 'custom'}
            onChange={(e) => setProvider({ baseUrl: e.target.value })}
          />
          {provider.preset !== 'custom' && (
            <p className="mt-1 text-xs text-ink-3">
              {t(
                'The official endpoint is fixed for this preset. Use Custom to enter another compatible endpoint.',
                '이 프리셋의 공식 주소는 고정되어 있습니다. 다른 호환 주소를 쓰려면 Custom을 선택하세요.',
              )}
            </p>
          )}
        </Field>
        <Field label={t('Model (vision-capable)', '모델 (비전 지원 필요)')}>
          <div className="flex gap-2">
            <Input
              list="cue-models"
              className="flex-1"
              placeholder={PRESETS[provider.preset]?.placeholder}
              value={provider.model}
              onChange={(e) => {
                cancelLoad()
                setProvider({ model: e.target.value })
              }}
            />
            <Button
              className="whitespace-nowrap"
              disabled={busy}
              onClick={() => void load(provider.preset, provider.baseUrl, provider.model)}
            >
              {busy ? t('Loading…', '불러오는 중…') : t('Load models', '모델 불러오기')}
            </Button>
          </div>
          <datalist id="cue-models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <ModelChips
            models={models}
            selected={provider.model}
            onSelect={(model) => setProvider({ model })}
          />
          {provider.model.trim() && (
            <p
              className={`mt-1 text-xs ${
                capability?.vision === false || (capability && capabilityStale(capability))
                  ? 'text-warning'
                  : 'text-ink-3'
              }`}
            >
              {capability
                ? capability.vision
                  ? t('Vision test passed ({date})', '비전 검사 통과 ({date})').replace(
                      '{date}',
                      new Date(capability.checkedAt).toLocaleDateString(),
                    )
                  : t(
                      'Vision test failed ({date}). Answers may fail; try another model or Test connection.',
                      '비전 검사 실패 ({date}). 답변이 실패할 수 있으니 다른 모델을 쓰거나 연결 테스트를 실행하세요.',
                    ).replace('{date}', new Date(capability.checkedAt).toLocaleDateString())
                : t(
                    'Vision capability not tested. Run Test connection.',
                    '비전 지원 여부를 아직 확인하지 않았습니다. 연결 테스트를 실행하세요.',
                  )}
            </p>
          )}
        </Field>
        {(provider.preset === 'opencode' || provider.preset === 'opencode-go') && (
          <p className="text-xs text-ink-3">
            {t(
              'The list shows only models available to your OpenCode plan. Zen free models are hidden because OpenCode only allows them inside its own app.',
              '목록은 현재 OpenCode 플랜에서 사용 가능한 모델만 표시합니다. Zen 무료 모델은 OpenCode 앱에서만 사용할 수 있어 숨깁니다.',
            )}
          </p>
        )}
        <Toggle
          checked={provider.consensus}
          disabled={provider.answerType !== 'choice'}
          onChange={toggleConsensus}
          label={t('Cross-check answers', '답 교차 검증')}
          hint={t(
            'Runs a second request on the same key, so cost and latency double. Leave it off for fast single-model answers.',
            '같은 키로 요청을 한 번 더 보내므로 비용과 지연이 두 배가 됩니다. 빠른 단일 모델 답변이 필요하면 끄세요.',
          )}
        />
        {provider.consensus && (
          <Field label={t('Cross-check model', '교차 검증 모델')}>
            <div className="flex gap-2">
              <Input
                list="cue-verify-models"
                className="flex-1"
                placeholder={t('Select a second model', '두 번째 모델을 선택하세요')}
                value={provider.verifyModel}
                onChange={(e) => setProvider({ verifyModel: e.target.value })}
              />
              <Button
                className="whitespace-nowrap"
                disabled={busy}
                onClick={() =>
                  void load(provider.preset, provider.baseUrl, provider.model, false)
                }
              >
                {busy ? t('Loading…', '불러오는 중…') : t('Load models', '모델 불러오기')}
              </Button>
            </div>
            <datalist id="cue-verify-models">
              {models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            <ModelChips
              models={models}
              selected={provider.verifyModel}
              onSelect={(model) => setProvider({ verifyModel: model })}
            />
            <p className="mt-1 text-xs text-ink-3">
              {t(
                'A second model from the same provider checks the answer. Matching answers show a match badge; different answers show both. The verifier does not use the extra parameters below, so mixed API protocols stay valid.',
                '같은 프로바이더의 두 번째 모델이 답을 검증합니다. 일치하면 일치 배지, 다르면 두 답을 모두 표시합니다. 검증 모델에는 아래 추가 파라미터를 적용하지 않아 서로 다른 API 방식에서도 요청이 깨지지 않습니다.',
              )}
            </p>
            {(!provider.verifyModel.trim() ||
              provider.verifyModel.trim() === provider.model) && (
              <p className="mt-1 text-xs text-warning">
                {t(
                  'Pick a different second model to make cross-check work.',
                  '기본 모델과 다른 두 번째 모델을 선택해야 교차 검증이 작동합니다.',
                )}
              </p>
            )}
          </Field>
        )}
        {provider.answerType !== 'choice' && (
          <p className="text-xs text-ink-3">
            {t(
              'Cross-check is available for multiple-choice answers only.',
              '교차 검증은 객관식 답변에서만 사용할 수 있습니다.',
            )}
          </p>
        )}
        <Field label={t('Fallback model (optional)', '대체 모델 (선택)')}>
          <Input
            list="cue-fallback-models"
            placeholder={t('Leave empty to disable', '비워 두면 사용 안 함')}
            value={provider.fallbackModel}
            onChange={(e) => setProvider({ fallbackModel: e.target.value })}
          />
          <datalist id="cue-fallback-models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <ModelChips
            models={models}
            selected={provider.fallbackModel}
            onSelect={(model) => setProvider({ fallbackModel: model })}
          />
          <p className="mt-1 text-xs text-ink-3">
            {t(
              'If the primary model rejects the image, protocol, or plan, Cue retries once with this model. It uses the same provider and key, without the extra parameters below.',
              '기본 모델이 이미지·프로토콜·플랜 문제를 반환하면 이 모델로 한 번 다시 시도합니다. 같은 공급자와 키를 쓰며 아래 추가 파라미터는 적용하지 않습니다.',
            )}
          </p>
          {provider.fallbackModel.trim() === provider.model && provider.model && (
            <p className="mt-1 text-xs text-warning">
              {t(
                'Pick a different model to make fallback work.',
                '기본 모델과 다른 모델을 선택해야 대체 모델이 작동합니다.',
              )}
            </p>
          )}
        </Field>
        <Field label={t('Cross-provider fallback profile (optional)', '다른 공급자 대체 프로필 (선택)')}>
          <div className="space-y-2">
            <Select
              value={provider.fallbackProfile.preset}
              onChange={(e) => {
                const id = e.target.value
                setProvider({
                  fallbackProfile: {
                    preset: id,
                    baseUrl: id && id !== 'custom' ? PRESETS[id].baseUrl : '',
                    model: '',
                  },
                })
              }}
            >
              <option value="">{t('Off', '사용 안 함')}</option>
              {Object.entries(PRESETS).map(([id, p]) => (
                <option key={id} value={id}>
                  {p.label}
                </option>
              ))}
            </Select>
            {provider.fallbackProfile.preset === 'custom' && (
              <Input
                aria-label={t('Fallback base URL', '대체 프로필 API 주소')}
                placeholder="http://127.0.0.1:11434/v1"
                value={provider.fallbackProfile.baseUrl}
                onChange={(e) =>
                  setProvider({
                    fallbackProfile: { ...provider.fallbackProfile, baseUrl: e.target.value },
                  })
                }
              />
            )}
            {provider.fallbackProfile.preset && (
              <Input
                aria-label={t('Fallback model', '대체 프로필 모델')}
                placeholder={PRESETS[provider.fallbackProfile.preset]?.placeholder}
                value={provider.fallbackProfile.model}
                onChange={(e) =>
                  setProvider({
                    fallbackProfile: { ...provider.fallbackProfile, model: e.target.value },
                  })
                }
              />
            )}
            <p className="text-xs text-ink-3">
              {t(
                'If the primary provider fails with a network, server, timeout, or protocol error, Cue retries once with this provider and model. It uses that provider’s saved key; loopback endpoints need none.',
                '기본 공급자가 네트워크·서버·시간 초과·프로토콜 오류로 실패하면 이 공급자와 모델로 한 번 다시 시도합니다. 해당 공급자에 저장된 키를 사용하며 루프백 주소는 키가 필요 없습니다.',
              )}
            </p>
            {fallbackLocalOnlyIgnored && (
              <p className="text-xs text-warning">
                {t(
                  'Local-only mode ignores a non-loopback fallback profile.',
                  '로컬 전용 모드에서는 루프백이 아닌 대체 프로필을 사용하지 않습니다.',
                )}
              </p>
            )}
            {!privacy.localOnly && fallbackProfileNeedsKey && fallbackKeyState === 'none' && (
              <p className="text-xs text-warning">
                {t(
                  'No API key is saved for this fallback provider, so the fallback profile will be skipped.',
                  '이 대체 프로필 공급자에 저장된 API 키가 없어 대체 프로필을 건너뜁니다.',
                )}
              </p>
            )}
          </div>
        </Field>
        <Field label={t('Answer type', '답변 유형')}>
          <Select
            value={provider.answerType}
            onChange={(e) => setProvider({ answerType: e.target.value as 'choice' | 'text' })}
          >
            <option value="choice">{t('Multiple choice', '객관식')}</option>
            <option value="text">{t('Descriptive', '설명형')}</option>
          </Select>
        </Field>
        {provider.answerType === 'text' && (
          <p className="text-xs text-ink-3">
            {t(
              'Descriptive answers always use the overlay panel, even when the overlay toggle is off.',
              '설명형 답변은 오버레이 토글과 관계없이 항상 패널로 표시됩니다.',
            )}
          </p>
        )}
        {provider.answerType === 'text' && (
          <>
            <Field label={t('Answer language', '답변 언어')}>
              <Select
                value={answer.language}
                onChange={(e) => setAnswer({ language: e.target.value as AnswerLanguage })}
              >
                <option value="auto">{t('Auto (match the question)', '자동 (질문 언어에 맞춤)')}</option>
                <option value="ko">{t('Korean', '한국어')}</option>
                <option value="en">{t('English', '영어')}</option>
                <option value="ja">{t('Japanese', '일본어')}</option>
                <option value="zh-CN">{t('Simplified Chinese', '중국어(간체)')}</option>
                <option value="ru">{t('Russian', '러시아어')}</option>
              </Select>
              <p className="mt-1 text-xs text-ink-3">
                {t(
                  'Auto answers in the language of the question.',
                  '자동은 질문의 언어로 답합니다.',
                )}
              </p>
            </Field>
            <Field label={t('Answer level', '답변 수준')}>
              <Select
                value={answer.level}
                onChange={(e) => setAnswer({ level: e.target.value as AnswerLevel })}
              >
                <option value="concise">{t('Concise', '간결')}</option>
                <option value="normal">{t('Normal', '보통')}</option>
                <option value="detailed">{t('Detailed', '상세')}</option>
              </Select>
              <p className="mt-1 text-xs text-ink-3">
                {t(
                  'Level controls how long and detailed the answer is.',
                  '수준은 답변의 길이와 상세함을 조절합니다.',
                )}
              </p>
            </Field>
            <label className="flex items-start gap-2 text-sm text-ink">
              <input
                type="checkbox"
                className="mt-0.5 accent-accent"
                checked={provider.paraphrase}
                onChange={(e) => setProvider({ paraphrase: e.target.checked })}
              />
              <span>
                {t('Paraphrase the answer once', '답변을 한 번 바꿔 표현')}
                <span className="mt-1 block text-xs text-ink-3">
                  {t(
                    'Descriptive answers appear only in a click-through overlay panel for the configured duration. Very long text may clip.',
                    '설명형 답변은 설정된 시간 동안 클릭 통과 오버레이 패널에만 표시됩니다. 아주 긴 텍스트는 잘릴 수 있습니다.',
                  )}
                </span>
              </span>
            </label>
          </>
        )}
        <GroupHeader className="px-0 pb-0 pt-2">{t('Answer behavior', '응답 동작')}</GroupHeader>
        <Toggle
          checked={provider.streaming}
          onChange={(streaming) => setProvider({ streaming })}
          label={t('Stream descriptive answers', '서술형 스트리밍')}
          hint={t(
            'Shows descriptive and free-mode answers as they arrive with smooth pacing. Not used while paraphrasing.',
            '설명형·자유 모드 답변을 도착하는 대로 부드럽게 표시합니다. 패러프레이즈가 켜져 있으면 적용되지 않습니다.',
          )}
        />
        <Toggle
          checked={answer.showUsage}
          onChange={(showUsage) => setAnswer({ showUsage })}
          label={t('Show token usage', '토큰 사용량 표시')}
          hint={t(
            'Shows input and output tokens for the last request and answer history. Stored locally only.',
            '마지막 요청과 답변 기록에 입력·출력 토큰 수를 표시합니다. 로컬에만 저장됩니다.',
          )}
        />
      </Group>
      <details className="rounded-[14px] bg-surface ring-1 ring-separator/70">
        <summary className="cursor-pointer list-none px-4 py-3 text-[13px] font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
          {t('Advanced settings', '고급 설정')}
          <span className="mt-1 block text-xs font-normal text-ink-3">
            {t('Capture range and extra JSON parameters', '캡처 범위와 추가 JSON 파라미터')}
          </span>
        </summary>
        <div className="space-y-4 border-t border-separator/70 p-4">
      <Group className="p-4">
        <GroupHeader className="px-0 pb-0 pt-0">
          {t('Capture range', '캡처 범위')}
        </GroupHeader>
        <Toggle
          checked={privacy.crop}
          onChange={(crop) => setPrivacy({ crop })}
          label={t('Send only the area around the cursor', '커서 주변 영역만 전송')}
          hint={t(
            'Cue sends a 1600×1000 pixel region centered on the pointer instead of the whole display. The crop happens before the image leaves your device.',
            'Cue는 화면 전체 대신 포인터를 중심으로 한 1600×1000 픽셀 영역만 전송합니다. 이미지가 기기를 떠나기 전에 잘립니다.',
          )}
        />
      </Group>
      <Group className="space-y-3 p-4">
        <GroupHeader className="px-0 pb-0 pt-0">
          {t('Extra parameters (JSON)', '추가 파라미터 (JSON)')}
        </GroupHeader>
        <textarea
          aria-label={t('Extra parameters (JSON)', '추가 파라미터 (JSON)')}
          className="w-full rounded-lg border border-separator bg-surface-2 px-3 py-2 font-mono text-xs text-ink transition-colors placeholder:text-ink-3 focus:border-accent focus:outline-none"
          rows={3}
          value={extraDraft}
          onChange={(e) => {
            setExtraDraft(e.target.value)
            setExtraError('')
          }}
          placeholder='{"max_tokens": 512}'
        />
        {extraWarnings.length > 0 && (
          <div className="mt-2 space-y-1" role="status" aria-live="polite">
            {extraWarnings.map((code) => (
              <p key={code} className="text-xs text-warning">
                {extraWarningText(code)}
              </p>
            ))}
          </div>
        )}
        <div className="mt-2 flex items-center gap-2">
          <Button onClick={applyExtra}>{t('Apply', '적용')}</Button>
          <Button onClick={clearExtra}>{t('Clear', '비우기')}</Button>
          {extraError && <span className="text-xs text-danger">{extraError}</span>}
        </div>
        <p className="mt-2 text-xs text-ink-3">
          {t(
            'temperature, model, messages, input, contents and stream are managed by Cue and cannot be overridden.',
            'temperature, model, messages, input, contents, stream은 Cue가 관리하며 덮어쓸 수 없습니다.',
          )}
        </p>
        <p className="mt-2 text-xs text-warning">
          {t(
            'If a model fails, clear the extra parameters and test again. Token fields differ by model: max_tokens, max_output_tokens, or generationConfig.maxOutputTokens.',
            '모델이 실패하면 추가 파라미터를 비우고 다시 테스트하세요. 모델마다 토큰 필드가 다릅니다: max_tokens, max_output_tokens, generationConfig.maxOutputTokens.',
          )}
        </p>
      </Group>
        </div>
      </details>
      <div className="flex items-center gap-3">
        <Button onClick={test}>{t('Test connection', '연결 테스트')}</Button>
        <Button variant="primary" disabled={countdown > 0} onClick={realTest}>
          {countdown > 0 ? `${countdown}s` : t('Full test in 5s', '5초 후 실전 테스트')}
        </Button>
        <Presence
          show={Boolean(status)}
          role="status"
          live="polite"
          className={`text-sm ${
            statusKind === 'err'
              ? 'text-danger'
              : statusKind === 'warn'
                ? 'text-warning'
                : statusKind === 'ok'
                  ? 'text-success'
                  : 'text-ink-2'
          }`}
        >
          {status}
        </Presence>
      </div>
      <p className="text-xs text-ink-3">
        {t(
          'Full test runs the real shortcut flow after a 5-second countdown: move the pointer over a question during the countdown.',
          '실전 테스트는 5초 카운트다운 뒤 실제 단축키 흐름을 실행합니다. 카운트다운 동안 포인터를 문제 위로 옮기세요.',
        )}
      </p>
      <p className="text-xs text-ink-3">
        {t(
          'Use a vision-capable model. Screenshots are sent only to the provider you configure.',
          '비전 지원 모델을 사용하세요. 화면은 사용자가 지정한 프로바이더로만 전송됩니다.',
        )}
      </p>
      <p className="text-xs text-ink-3">
        {t(
          'Paraphrasing sends the extracted answer text to the provider for one extra rewrite request. Only the cleaned answer is shown; invisible watermark characters and HTML tags are removed.',
          '바꿔 표현을 켜면 추출된 답변 텍스트가 한 번의 추가 재작성 요청으로 프로바이더에 전송됩니다. 화면에는 정리된 답변만 표시되며, 보이지 않는 워터마크 문자와 HTML 태그는 제거됩니다.',
        )}
      </p>
      {lastRequest && (
        <Group className="p-4">
          <h2 className="text-xs font-semibold tracking-wide text-ink-3">
            {t('Last request', '마지막 요청')}
          </h2>
          <div className="mt-2 space-y-1 text-xs text-ink-2">
            <p>
              {new Date(lastRequest.at).toLocaleTimeString()} · {lastRequest.ms}ms ·{' '}
              {lastRequest.provider} / {lastRequest.model}
            </p>
            {lastRequest.timings && (
              <p>
                {[
                  t('Capture {ms}ms', '캡처 {ms}ms').replace(
                    '{ms}',
                    String(lastRequest.timings.captureMs),
                  ),
                  t('AI {ms}ms', 'AI {ms}ms').replace(
                    '{ms}',
                    String(lastRequest.timings.requestMs),
                  ),
                  ...(lastRequest.timings.firstTokenMs !== undefined
                    ? [
                        t('First token {ms}ms', '첫 토큰 {ms}ms').replace(
                          '{ms}',
                          String(lastRequest.timings.firstTokenMs),
                        ),
                      ]
                    : []),
                  t('Total {ms}ms', '전체 {ms}ms').replace(
                    '{ms}',
                    String(lastRequest.timings.totalMs),
                  ),
                ].join(' · ')}
              </p>
            )}
            <p>
              {lastRequest.kind === 'choice'
                ? t('Multiple choice', '객관식')
                : lastRequest.kind === 'text'
                  ? t('Descriptive', '서술형')
                  : lastRequest.kind === 'none'
                    ? t('No answer', '답 없음')
                    : t('Failed', '실패')}
              {lastRequest.fallback && fallbackUsedText(t)}
            </p>
            {lastRequest.verification && (
              <p>
                {lastRequest.verification.matched
                  ? t('Models agree', '모델 일치')
                  : t('Models disagree', '모델 불일치')}
              </p>
            )}
            {answer.showUsage && lastRequest.usage && <p>{usageText(lastRequest.usage)}</p>}
            {lastRequest.error && <p className="text-warning">{errorMessage(lastRequest.error)}</p>}
          </div>
        </Group>
      )}
      <AnimatePresence>
        {confirmDelete && (
          <ConfirmDialog
            title={t('Delete the stored API key?', '저장된 API 키를 삭제할까요?')}
            description={t(
              'The key will be removed from the Windows Credential Manager. You can enter it again later.',
              'Windows 자격증명 관리자에서 키가 삭제됩니다. 나중에 다시 입력할 수 있습니다.',
            )}
            confirmLabel={t('Delete', '삭제')}
            danger
            onCancel={() => setConfirmDelete(false)}
            onConfirm={() => {
              setConfirmDelete(false)
              void remove()
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}