import { describe, expect, it } from 'vitest'
import {
  applyOutcomeFor,
  partialApplyMessage,
  settleSettingsApply,
} from './useSettingsApply'

const en = (english: string, _korean: string) => english
const ko = (_english: string, korean: string) => korean

const PARTIAL_EN =
  'Settings saved. Some shortcuts or protection settings could not be applied; check them.'
const PARTIAL_KO =
  '설정을 저장했습니다. 일부 단축키·보호 설정을 적용하지 못했습니다. 확인하세요.'

describe('settings apply outcomes', () => {
  it('returns a localized partial-failure error when native re-apply fails', () => {
    expect(partialApplyMessage(en)).toBe(PARTIAL_EN)
    expect(partialApplyMessage(ko)).toBe(PARTIAL_KO)
    expect(applyOutcomeFor(true, en)).toEqual({ ok: true })
    expect(applyOutcomeFor(false, en)).toEqual({ ok: false, error: PARTIAL_EN })
  })

  it('settles true, false, and rejected apply results without rejecting', async () => {
    await expect(settleSettingsApply(async () => true, en)).resolves.toEqual({ ok: true })
    await expect(settleSettingsApply(async () => false, en)).resolves.toEqual({
      ok: false,
      error: PARTIAL_EN,
    })
    await expect(
      settleSettingsApply(async () => {
        throw new Error('native failure')
      }, ko),
    ).resolves.toEqual({
      ok: false,
      error: PARTIAL_KO,
    })
  })
})
