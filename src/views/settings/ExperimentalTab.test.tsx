import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/tauri', () => ({
  isTauri: vi.fn(() => true),
  publishCueAir: vi.fn(async () => {}),
  showOverlay: vi.fn(async () => {}),
}))

import { defaults, useSettings } from '../../stores/settings'
import ExperimentalTab from './ExperimentalTab'

describe('ExperimentalTab', () => {
  beforeEach(() => {
    useSettings.setState({
      language: 'ko',
      experimental: structuredClone(defaults.experimental),
    })
  })

  it('shows the warning, master switch, experiments, and warning toggle', () => {
    const html = renderToStaticMarkup(<ExperimentalTab />)
    expect(html).toContain('실험 기능입니다')
    expect(html).toContain('실험 기능 사용')
    expect(html).toContain('정지 시 미리 캡처')
    expect(html).toContain('정답 위치 하이라이트')
    expect(html).toContain('클립보드 전용 답변')
    expect(html).toContain('답변 출처 표시')
    expect(html).toContain('실험 경고 표시')
  })

  it('keeps a way to turn warnings back on', () => {
    const html = renderToStaticMarkup(<ExperimentalTab />)
    expect(html).toContain('실험 경고 표시')
  })
})
