import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { defaults, mergeSettings, useSettings, type DeveloperSettings } from '../../stores/settings'
import DeveloperTab, { DeveloperPanels, DeveloperTabView } from './DeveloperTab'
import SettingsJsonSection, {
  validateRawSettingsJson,
} from './developer/SettingsJsonSection'
import RequestJsonSection, {
  validateRequestSettingsJson,
} from './developer/RequestJsonSection'
import { adminGuardMessage } from './developer/useSettingsApply'

function developer(patch: Partial<DeveloperSettings> = {}): DeveloperSettings {
  return { ...structuredClone(defaults.developer), ...patch }
}

const translate = (en: string, _ko: string) => en

const SECTION_HEADINGS = [
  '설정 JSON',
  '요청 설정 JSON',
  '프롬프트와 프로토콜',
  '요청 미리보기',
  'AI 원시 트레이스',
  '런타임 진단',
  '유지보수',
]

describe('DeveloperTab', () => {
  it('renders only the gate when developer mode is off', () => {
    const html = renderToStaticMarkup(<DeveloperTab />)
    expect(html).toContain('개발자 모드')
    expect(html).toContain('개발자 모드 켜기')
    expect(html).not.toContain('role="dialog"')
    for (const heading of SECTION_HEADINGS) {
      expect(html).not.toContain(heading)
    }
  })

  it('shows a container-level run-in-the-Cue-app notice and no active editors outside Tauri', () => {
    useSettings.setState({
      ...defaults,
      language: 'ko',
      developer: developer({ enabled: true }),
    })
    try {
      const container = renderToStaticMarkup(<DeveloperTab />)
      expect(container).toContain('Cue 앱에서 실행하세요')
      for (const heading of SECTION_HEADINGS) {
        expect(container).not.toContain(heading)
      }
      const enabled = renderToStaticMarkup(
        <DeveloperTabView developer={developer({ enabled: true })} onChange={vi.fn()} />,
      )
      expect(enabled).toContain('Cue 앱에서 실행하세요')
      expect(enabled).toContain('개발자 모드가 켜져 있습니다')
      for (const heading of SECTION_HEADINGS) {
        expect(enabled).not.toContain(heading)
      }
    } finally {
      useSettings.setState({ ...defaults, language: 'ko' })
    }
  })

  it('renders all developer sections when enabled through the props view', () => {
    const html = renderToStaticMarkup(
      <DeveloperPanels developer={developer({ enabled: true })} onChange={vi.fn()} />,
    )
    expect(html).toContain('개발자 모드가 켜져 있습니다')
    for (const heading of SECTION_HEADINGS) {
      expect(html).toContain(heading)
    }
  })

  it('does not render sections in the props view while off', () => {
    const html = renderToStaticMarkup(
      <DeveloperPanels developer={developer()} onChange={vi.fn()} />,
    )
    for (const heading of SECTION_HEADINGS) {
      expect(html).not.toContain(heading)
    }
  })
})

describe('settings JSON validation', () => {
  const current = mergeSettings(structuredClone(defaults))

  it('rejects non-objects, secret-like keys, and administrator changes', () => {
    expect(validateRawSettingsJson(null, current, translate)).toEqual({
      ok: false,
      error: 'Settings JSON must be an object',
    })
    expect(validateRawSettingsJson([], current, translate)).toEqual({
      ok: false,
      error: 'Settings JSON must be an object',
    })
    expect(
      validateRawSettingsJson({ provider: { apiKey: 'hidden' } }, current, translate),
    ).toEqual({ ok: false, error: 'Secret-like keys are not allowed' })
    expect(
      validateRawSettingsJson({ stealth: { admin: true } }, current, translate),
    ).toEqual({ ok: false, error: adminGuardMessage(translate) })
  })

  it('accepts a valid full settings object', () => {
    const result = validateRawSettingsJson({ language: 'en' }, current, translate)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.next.language).toBe('en')
      expect(result.next.onboarded).toBe(current.onboarded)
    }
  })

  it('rejects invalid request subsets and merges partial sections over current settings', () => {
    expect(validateRequestSettingsJson(null, current, translate)).toEqual({
      ok: false,
      error: 'Request settings JSON must be an object',
    })
    expect(
      validateRequestSettingsJson({ provider: { accessToken: 'hidden' } }, current, translate),
    ).toEqual({ ok: false, error: 'Secret-like keys are not allowed' })
    expect(validateRequestSettingsJson({ stealth: {} }, current, translate)).toEqual({
      ok: false,
      error: 'Request settings can only change provider, answer, free, and privacy',
    })
    expect(validateRequestSettingsJson({ provider: null }, current, translate)).toEqual({
      ok: false,
      error: 'Request settings JSON must be an object',
    })
    const result = validateRequestSettingsJson(
      { provider: { model: 'other-model' }, answer: { language: 'en' } },
      current,
      translate,
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.next.provider.model).toBe('other-model')
      expect(result.next.provider.preset).toBe(current.provider.preset)
      expect(result.next.answer.language).toBe('en')
      expect(result.next.privacy.localOnly).toBe(current.privacy.localOnly)
      expect(result.next.developer).toEqual(current.developer)
    }
  })
})

describe('JSON sections', () => {
  it('renders compact external-editor controls for full settings without code areas', () => {
    const html = renderToStaticMarkup(<SettingsJsonSection />)
    expect(html).toContain('설정 JSON')
    expect(html).toContain('전체 설정 JSON을 외부 편집기에서 편집합니다.')
    expect(html).toContain('관리자 모드')
    expect(html).toContain('API 키')
    for (const label of ['편집하기', '다른 앱으로 열기', '이전으로 되돌리기', '원래대로 되돌리기']) {
      expect(html).toContain(label)
    }
    expect(html).not.toContain('<textarea')
    expect(html).not.toContain('<pre')
    expect(html).not.toContain('&quot;language&quot;: &quot;ko&quot;')
    expect(html).not.toContain('role="dialog"')
  })

  it('renders compact external-editor controls for request settings without code areas', () => {
    const html = renderToStaticMarkup(<RequestJsonSection />)
    expect(html).toContain('요청 설정 JSON')
    expect(html).toContain('provider, answer, free, privacy 요청 설정을 외부 편집기에서 편집합니다.')
    expect(html).toContain('extraJson')
    expect(html).toContain('실제 요청 시 검증')
    for (const label of ['편집하기', '다른 앱으로 열기', '이전으로 되돌리기', '원래대로 되돌리기']) {
      expect(html).toContain(label)
    }
    expect(html).not.toContain('<textarea')
    expect(html).not.toContain('<pre')
    expect(html).not.toContain('&quot;provider&quot;')
    expect(html).not.toContain('role="dialog"')
  })
})
