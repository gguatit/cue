import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/tauri', () => ({
  hasApiKey: vi.fn(async () => false),
  setApiKey: vi.fn(async () => {}),
  clearApiKey: vi.fn(async () => {}),
  listModels: vi.fn(async () => []),
  testConnection: vi.fn(async () => true),
}))

import AiTab from './AiTab'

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
})
