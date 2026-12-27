export type LegalKind = 'privacy' | 'terms' | 'legal'

export type LegalItem = string | { strong: string; text: string }

export type LegalBlock =
  | { kind: 'p'; text: string; note?: boolean }
  | { kind: 'ul'; items: LegalItem[] }
  | { kind: 'table'; head: [string, string]; rows: [string, string][] }

export interface LegalSection {
  title: string
  blocks: LegalBlock[]
}

export interface LegalCopy {
  titles: Record<LegalKind, string>
  nav: Record<LegalKind, string>
  back: string
  updated: string
  footer: string
  testLab: string
  privacy: LegalSection[]
  terms: LegalSection[]
  legal: LegalSection[]
}
