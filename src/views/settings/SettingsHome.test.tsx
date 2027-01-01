import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ui = vi.hoisted(() => ({ tab: 'developer' }))

vi.mock('../../stores/ui', () => ({
  useUi: (selector: (state: { tab: string; setTab: (tab: string) => void }) => unknown) =>
    selector({ tab: ui.tab, setTab: () => {} }),
}))

import SettingsHome, { TABS } from './SettingsHome'

describe('SettingsHome', () => {
  beforeEach(() => {
    ui.tab = 'developer'
  })

  it('adds the developer tab after experimental', () => {
    expect(TABS).toEqual([
      'input',
      'display',
      'ai',
      'protection',
      'app',
      'experimental',
      'developer',
      'info',
    ])
  })

  it('renders the developer header and wide content wrapper', () => {
    const html = renderToStaticMarkup(<SettingsHome />)
    expect(html).toContain('개발자')
    expect(html).toContain('디버깅을 위해 요청을 살펴보고 원시 설정을 편집합니다.')
    expect(html).toContain('max-w-[1080px]')
    expect(html).not.toContain('max-w-[760px]')
  })

  it('keeps the other tabs at the normal width', () => {
    ui.tab = 'app'
    const html = renderToStaticMarkup(<SettingsHome />)
    expect(html).toContain('max-w-[760px]')
    expect(html).not.toContain('max-w-[1080px]')
  })

  it('makes the tab navigation scrollable without squeezing the footer', () => {
    const html = renderToStaticMarkup(<SettingsHome />)
    expect(html).toMatch(/<nav[^>]*class="[^"]*min-h-0 flex-1[^"]*overflow-y-auto/)
    expect(html).toContain('aria-label="개발자"')
    expect(html).toContain('변경 사항은 자동 저장됩니다.')
    expect(html).toMatch(/class="[^"]*shrink-0[^"]*"[^>]*>\s*<div>변경 사항은 자동 저장됩니다\./)
  })
})
