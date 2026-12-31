import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/tauri', () => ({
  hasApiKey: vi.fn(async () => false),
  setApiKey: vi.fn(async () => {}),
  clearApiKey: vi.fn(async () => {}),
  listModels: vi.fn(async () => []),
  testConnection: vi.fn(async () => true),
}))

import AiTab, { fallbackUsedText } from './AiTab'
import { CAPABILITIES_KEY, capabilityKey } from '../../lib/modelCapabilities'
import { defaults, useSettings } from '../../stores/settings'

beforeEach(() => {
  useSettings.setState({
    provider: structuredClone(defaults.provider),
    privacy: structuredClone(defaults.privacy),
    answer: structuredClone(defaults.answer),
  })
})

describe('AiTab key management', () => {
  it('always shows the key state and a delete control', () => {
    const html = renderToStaticMarkup(<AiTab />)
    expect(html).toContain('설정 안 됨')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>삭제<\/button>/)
  })

  it('shows the answer type selector and hides paraphrase for multiple choice', () => {
    const html = renderToStaticMarkup(<AiTab />)
    expect(html).toContain('답변 유형')
    expect(html).toContain('객관식')
    expect(html).toContain('설명형')
    expect(html).not.toContain('답변을 한 번 바꿔 표현')
  })

  it('shows streaming and token usage toggles', () => {
    const html = renderToStaticMarkup(<AiTab />)
    expect(html).toContain('서술형 스트리밍')
    expect(html).toContain('토큰 사용량 표시')
  })

  it('shows local AI quick connect controls', () => {
    const html = renderToStaticMarkup(<AiTab />)
    expect(html).toContain('로컬 AI')
    expect(html).toContain('Ollama')
    expect(html).toContain('LM Studio')
    expect(html).toContain('비전')
  })

  it('shows cached vision failure for the selected model', () => {
    localStorage.clear()
    const key = capabilityKey(
      defaults.provider.preset,
      defaults.provider.baseUrl,
      defaults.provider.model,
    )
    localStorage.setItem(
      CAPABILITIES_KEY,
      JSON.stringify({ [key]: { vision: false, checkedAt: Date.now() } }),
    )
    const html = renderToStaticMarkup(<AiTab />)
    expect(html).toContain('비전 검사 실패')
  })

  it('labels fallback without claiming it was the fallback model', () => {
    expect(fallbackUsedText((_en, ko) => ko)).toBe(' · 대체 사용')
  })
})
