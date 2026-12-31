import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults, useSettings, type Settings } from '../../stores/settings'
import AppTab, { BackupApplyDialog, backupAdminNotice, backupApplyDecision } from './AppTab'

beforeEach(() => {
  useSettings.setState({ ...defaults, language: 'ko' })
})

function base(patch: (s: Settings) => void = () => {}): Settings {
  const s = structuredClone(defaults)
  patch(s)
  return s
}

describe('AppTab', () => {
  it('keeps the app data and backup sections', () => {
    const html = renderToStaticMarkup(<AppTab />)
    expect(html).toContain('언어')
    expect(html).toContain('모양')
    expect(html).toContain('설정 백업')
    expect(html).toContain('답변 기록')
    expect(html).toContain('최근 오류')
  })

  it('asks for confirmation when imported or profile settings touch guarded fields', () => {
    const guarded: ((s: Settings) => void)[] = [
      (s) => (s.provider.preset = 'openai'),
      (s) => (s.provider.model = 'gpt-4o'),
      (s) => (s.provider.answerType = 'text'),
      (s) => (s.storage.history = false),
      (s) => (s.stealth.guard = true),
      (s) => (s.stealth.contentProtection = false),
      (s) => (s.developer.enabled = true),
      (s) => (s.developer.rawLog.enabled = true),
      (s) => (s.developer.protocolOverride = 'responses'),
    ]
    for (const patch of guarded) {
      expect(backupApplyDecision(base(), base(patch))).toBe('confirm')
    }
    expect(
      backupApplyDecision(base((s) => (s.privacy.localOnly = true)), base()),
    ).toBe('confirm')
    expect(backupApplyDecision(base(), base((s) => (s.language = 'en')))).toBe('apply')
  })

  it('rejects imported and profile settings that change administrator mode', () => {
    expect(backupApplyDecision(base(), base((s) => (s.stealth.admin = true)))).toBe('admin')
    expect(
      backupApplyDecision(
        base((s) => (s.stealth.admin = true)),
        base((s) => (s.developer.enabled = true)),
      ),
    ).toBe('admin')
  })

  it('points administrators to the Protection tab', () => {
    expect(backupAdminNotice()).toContain('관리자 모드')
    expect(backupAdminNotice()).toContain('보호 탭')
    useSettings.setState({ language: 'en' })
    expect(backupAdminNotice()).toContain('Protection tab')
  })

  it('describes endpoint, history, protection, model and developer changes in the confirm dialog', () => {
    for (const source of ['import', 'profile'] as const) {
      const html = renderToStaticMarkup(
        <BackupApplyDialog source={source} onCancel={vi.fn()} onConfirm={vi.fn()} />,
      )
      expect(html).toContain(
        source === 'profile' ? '이 프로필을 적용할까요?' : '가져온 설정을 적용할까요?',
      )
      for (const word of ['AI 주소', '모델', '기록', '보호', '관리자', '개발자']) {
        expect(html).toContain(word)
      }
    }
  })
})
