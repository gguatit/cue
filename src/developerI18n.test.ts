import { describe, expect, it } from 'vitest'
import ja from './locales/ja'
import zhCN from './locales/zh-CN'
import ru from './locales/ru'
import developerTab from './views/settings/DeveloperTab.tsx?raw'
import settingsHome from './views/settings/SettingsHome.tsx?raw'
import appTab from './views/settings/AppTab.tsx?raw'
import warningCallout from './components/WarningCallout.tsx?raw'

const developerSections = import.meta.glob(
  ['./views/settings/developer/*.ts', './views/settings/developer/*.tsx'],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

const jsonEditorFiles = import.meta.glob(
  ['./components/JsonEditor*.ts', './components/JsonEditor*.tsx'],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

const globbedSources = [developerSections, jsonEditorFiles].flatMap((group) =>
  Object.entries(group)
    .filter(([file]) => !file.includes('.test.'))
    .map(([file, source]) => [file, source] as const),
)

const SOURCES = [
  ...globbedSources,
  ['DeveloperTab.tsx', developerTab] as const,
  ['SettingsHome.tsx', settingsHome] as const,
  ['AppTab.tsx', appTab] as const,
  ['WarningCallout.tsx', warningCallout] as const,
]

// SettingsHome reads these through t(...LABELS[id]) / t(...DESCRIPTIONS[id]) spreads.
const EXPLICIT_KEYS = [
  'Developer',
  'Inspect requests and edit raw settings for debugging.',
  'Sample cursor/size used',
  'Image omitted',
  'Paraphrase adds an extra request',
  'No API key needed for loopback endpoint',
  'No API key stored; request will fail',
]

function decodeString(src: string, start: number): { value: string; end: number } | null {
  const quote = src[start]
  if (quote !== "'" && quote !== '"') return null
  let value = ''
  let i = start + 1
  while (i < src.length) {
    const char = src[i]
    if (char === quote) return { value, end: i + 1 }
    if (char !== '\\') {
      value += char
      i++
      continue
    }
    const next = src[i + 1]
    if (next === 'n') value += '\n'
    else if (next === 'r') value += '\r'
    else if (next === 't') value += '\t'
    else if (next === 'u') {
      value += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16))
      i += 4
    } else if (next === 'x') {
      value += String.fromCharCode(parseInt(src.slice(i + 2, i + 4), 16))
      i += 2
    } else {
      value += next
    }
    i += 2
  }
  return null
}

function collectKeys(source: string): string[] {
  const keys: string[] = []
  const call = /\bt\(/g
  let match: RegExpExecArray | null
  while ((match = call.exec(source))) {
    let i = match.index + match[0].length
    while (/\s/.test(source[i] ?? '')) i++
    const english = decodeString(source, i)
    if (!english) continue
    i = english.end
    while (/\s/.test(source[i] ?? '')) i++
    if (source[i] !== ',') continue
    i++
    while (/\s/.test(source[i] ?? '')) i++
    if (!decodeString(source, i)) continue
    keys.push(english.value)
  }
  return keys
}

const keys = new Set<string>(EXPLICIT_KEYS)
for (const [, source] of SOURCES) {
  for (const key of collectKeys(source)) keys.add(key)
}

const dictionaries: Array<[string, Record<string, string>]> = [
  ['ja', ja],
  ['zh-CN', zhCN],
  ['ru', ru],
]

describe('developer tab locale coverage', () => {
  it('collects a meaningful set of developer keys', () => {
    expect(keys.size).toBeGreaterThan(200)
    for (const key of EXPLICIT_KEYS) expect(keys.has(key), key).toBe(true)
  })

  for (const [language, dictionary] of dictionaries) {
    it(`has non-empty ${language} strings for every developer key`, () => {
      const missing = [...keys].filter((key) => {
        const value = dictionary[key]
        return typeof value !== 'string' || value.trim().length === 0
      })
      expect(missing, `missing ${language} translations`).toEqual([])
    })
  }
})
