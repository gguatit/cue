export type Lang = 'ko' | 'en' | 'ja' | 'zh-CN' | 'ru'

export function pickLanguage(saved: string | null, candidates: readonly string[]): Lang {
  if (saved === 'ko' || saved === 'en' || saved === 'ja' || saved === 'zh-CN' || saved === 'ru') {
    return saved
  }
  for (const raw of candidates) {
    const locale = raw.toLowerCase()
    if (locale.startsWith('ko')) return 'ko'
    if (locale.startsWith('ja')) return 'ja'
    if (locale.startsWith('zh')) return 'zh-CN'
    if (locale.startsWith('ru')) return 'ru'
    if (locale.startsWith('en')) return 'en'
  }
  return 'en'
}
