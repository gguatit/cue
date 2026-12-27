import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { ko, type SiteCopy } from './locales/ko'
import { en } from './locales/en'
import { ja } from './locales/ja'
import { zhCN } from './locales/zh-CN'
import { ru } from './locales/ru'
import { pickLanguage, type Lang } from './localeMatch'

export type { Lang }

export const LANGUAGES: { code: Lang; label: string }[] = [
  { code: 'ko', label: '한국어' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'zh-CN', label: '简体中文' },
  { code: 'ru', label: 'Русский' },
]

const COPY: Record<Lang, SiteCopy> = { ko, en, ja, 'zh-CN': zhCN, ru }
const STORAGE_KEY = 'cue-site-language'

export function detectSiteLanguage(): Lang {
  let saved: string | null = null
  try {
    saved = localStorage.getItem(STORAGE_KEY)
  } catch {
    // Storage can be unavailable in private mode.
  }
  const candidates =
    navigator.languages && navigator.languages.length
      ? navigator.languages
      : [navigator.language]
  return pickLanguage(saved, candidates)
}

interface SiteContextValue {
  lang: Lang
  setLang: (lang: Lang) => void
  c: SiteCopy
}

const SiteContext = createContext<SiteContextValue>({
  lang: 'en',
  setLang: () => {},
  c: COPY.en,
})

export function SiteProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectSiteLanguage)
  const setLang = (next: Lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Storage can be unavailable in private mode.
    }
    setLangState(next)
  }
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const value = useMemo(() => ({ lang, setLang, c: COPY[lang] }), [lang])
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>
}

export function useSite(): SiteContextValue {
  return useContext(SiteContext)
}
