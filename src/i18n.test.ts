import { beforeEach, describe, expect, it } from 'vitest'
import { ERRORS, errorMessage, translate } from './i18n'
import { SECTIONS } from './views/settings/helpContent'
import { useSettings } from './stores/settings'

beforeEach(() => {
  useSettings.setState({ language: 'ko' })
})

describe('translate', () => {
  it('keeps Korean and English behavior', () => {
    expect(translate('ko', 'Save', '저장')).toBe('저장')
    expect(translate('en', 'Save', '저장')).toBe('Save')
  })

  it('uses context keys for duplicate English labels', () => {
    expect(translate('ru', 'Light', '밝게', 'theme.light')).toBe('Светлая')
    expect(translate('ru', 'Light', '가볍게')).toBe('Лёгкий')
    expect(translate('ja', 'Light', '밝게', 'theme.light')).toBe('ライト')
  })

  it('falls back to English for unknown keys', () => {
    expect(translate('ja', 'Unknown key', '알 수 없음')).toBe('Unknown key')
    expect(translate('zh-CN', 'Unknown key', '알 수 없음')).toBe('Unknown key')
    expect(translate('ru', 'Unknown key', '알 수 없음')).toBe('Unknown key')
  })

  for (const language of ['ja', 'zh-CN', 'ru'] as const) {
    it(`translates every error message for ${language}`, () => {
      for (const [code, pair] of Object.entries(ERRORS)) {
        const value = translate(language, pair[0], pair[1])
        expect(value, code).toBeTruthy()
        expect(value, code).not.toBe(pair[0])
      }
    })

    it(`translates every help entry for ${language}`, () => {
      for (const section of SECTIONS) {
        expect(translate(language, ...section.title), section.title[0]).not.toBe(section.title[0])
        for (const bullet of section.bullets) {
          expect(translate(language, ...bullet), bullet[0]).not.toBe(bullet[0])
        }
      }
    })
  }

  it('switches errorMessage with the UI language', () => {
    useSettings.setState({ language: 'ja' })
    expect(errorMessage('no_key')).toBe(translate('ja', ERRORS.no_key[0], ERRORS.no_key[1]))
    useSettings.setState({ language: 'ru' })
    expect(errorMessage('no_key')).toBe(translate('ru', ERRORS.no_key[0], ERRORS.no_key[1]))
  })
})
