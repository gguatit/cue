import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { defaults, mergeSettings, type DeveloperSettings, type Settings } from '../../../stores/settings'
import { DeveloperGate } from './DeveloperGate'
import { DeveloperWarningDialog } from './DeveloperWarningDialog'
import { adminGuardMessage, settingsApplyDecision } from './useSettingsApply'

function developer(patch: Partial<DeveloperSettings> = {}): DeveloperSettings {
  return { ...structuredClone(defaults.developer), ...patch }
}

function base(patch: (s: Settings) => void = () => {}): Settings {
  const s = mergeSettings(structuredClone(defaults))
  patch(s)
  return s
}

describe('DeveloperGate', () => {
  it('shows only the explanation and enable button when off with warnings on', () => {
    const html = renderToStaticMarkup(
      <DeveloperGate developer={developer()} onChange={vi.fn()} />,
    )
    expect(html).toContain('개발자 모드')
    expect(html).toContain('기술 사용자')
    expect(html).toContain('개발자 모드 켜기')
    expect(html).not.toContain('개발자 모드가 켜져 있습니다')
    expect(html).not.toContain('다시 보지 않기')
    expect(html).not.toContain('경고 복원')
    expect(html).not.toContain('role="switch"')
    expect(html).not.toContain('role="dialog"')
  })

  it('offers to restore hidden warnings while off', () => {
    const html = renderToStaticMarkup(
      <DeveloperGate developer={developer({ showWarnings: false })} onChange={vi.fn()} />,
    )
    expect(html).toContain('개발자 모드 켜기')
    expect(html).toContain('개발자 모드 경고가 숨겨져 있습니다')
    expect(html).toContain('경고 복원')
    expect(html).not.toContain('다시 보지 않기')
    expect(html).not.toContain('개발자 모드가 켜져 있습니다')
  })

  it('shows the warning banner, warning actions, and master switch when on', () => {
    const html = renderToStaticMarkup(
      <DeveloperGate developer={developer({ enabled: true })} onChange={vi.fn()} />,
    )
    expect(html).toContain('개발자 모드가 켜져 있습니다')
    expect(html).toContain('보안 경계가 아닙니다')
    expect(html).toContain('다시 보지 않기')
    expect(html).toContain('role="switch"')
    expect(html).toContain('aria-checked="true"')
    expect(html).not.toContain('개발자 모드 켜기')
    expect(html).not.toContain('경고 복원')
  })

  it('shows the hidden-warning strip with restore when on and warnings are hidden', () => {
    const html = renderToStaticMarkup(
      <DeveloperGate
        developer={developer({ enabled: true, showWarnings: false })}
        onChange={vi.fn()}
      />,
    )
    expect(html).toContain('개발자 모드 경고가 숨겨져 있습니다')
    expect(html).toContain('경고 복원')
    expect(html).not.toContain('개발자 모드가 켜져 있습니다')
    expect(html).not.toContain('다시 보지 않기')
    expect(html).toContain('role="switch"')
    expect(html).toContain('aria-checked="true"')
  })
})

describe('DeveloperWarningDialog', () => {
  it('renders a danger confirmation with the full warning and do-not-show checkbox', () => {
    const html = renderToStaticMarkup(
      <DeveloperWarningDialog onCancel={vi.fn()} onConfirm={vi.fn()} />,
    )
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('개발자 모드를 켤까요?')
    expect(html).toContain('기술 사용자')
    expect(html).toContain('원시 설정과 요청')
    expect(html).toContain('보안 경계가 아닙니다')
    expect(html).toContain('메모리')
    expect(html).toContain('API 키는 표시되지 않습니다')
    expect(html).toContain('사용에 주의하세요')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('다시 보지 않기')
    expect(html).toContain('취소')
    expect(html).toContain('켜기')
    expect(html).toContain('bg-danger/10 text-danger')
  })
})

describe('useSettingsApply helpers', () => {
  it('reuses the administrator guard notice', () => {
    expect(adminGuardMessage((en) => en)).toBe(
      'These settings change administrator mode. Change it in the Protection tab instead.',
    )
  })

  it('checks administrator mode before confirmation and apply', () => {
    expect(settingsApplyDecision(base(), base((s) => (s.stealth.admin = true)))).toBe('admin')
    expect(
      settingsApplyDecision(
        base(),
        base((s) => {
          s.stealth.admin = true
          s.provider.model = 'other'
        }),
      ),
    ).toBe('admin')
    expect(settingsApplyDecision(base(), base((s) => (s.developer.enabled = true)))).toBe(
      'confirm',
    )
    expect(settingsApplyDecision(base(), base((s) => (s.language = 'en')))).toBe('apply')
  })
})
