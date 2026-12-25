import { describe, expect, it } from 'vitest'
import { answerGlyph } from './trayIcon'
import { CAMOUFLAGE_COMPONENTS } from './camouflage'
import { CAMOUFLAGE_SVGS } from './camouflageSvg'
import { CAMOUFLAGE_ICONS } from '../stores/settings'

describe('camouflage icons', () => {
  it('keeps the static tray markup in sync with the UI icons', () => {
    expect(Object.keys(CAMOUFLAGE_SVGS).sort()).toEqual(
      Object.keys(CAMOUFLAGE_COMPONENTS).sort(),
    )
  })

  it('offers the Cue logo and renderable icons for every choice', () => {
    expect(CAMOUFLAGE_ICONS).toContain('cue')
    for (const name of CAMOUFLAGE_ICONS) {
      if (name === 'alyac' || name === 'cue') continue
      expect(CAMOUFLAGE_COMPONENTS[name], name).toBeDefined()
      expect(CAMOUFLAGE_SVGS[name], name).toBeDefined()
    }
  })
})

describe('answerGlyph', () => {
  it('falls back to the answer text when the slot maps to char', () => {
    expect(answerGlyph('B', { byAnswer: { '2': 'char' } })).toEqual({ choice: 'B', glyph: null })
  })
  it('uses the mapped camouflage glyph for the answer slot', () => {
    expect(answerGlyph('B', { byAnswer: { '2': 'wifi' } })).toEqual({ choice: null, glyph: 'wifi' })
  })
  it('resolves circled digits to their slot', () => {
    expect(answerGlyph('③', { byAnswer: { '3': 'bell' } })).toEqual({ choice: null, glyph: 'bell' })
  })
  it('uses configured slots above five when the answer count allows them', () => {
    expect(answerGlyph('F', { byAnswer: { '6': 'wifi' }, count: 6 })).toEqual({ choice: null, glyph: 'wifi' })
    expect(answerGlyph('F', { byAnswer: { '6': 'wifi' }, count: 5 })).toEqual({ choice: 'F', glyph: null })
  })
  it('falls back to text for labels outside A-I/1-9', () => {
    expect(answerGlyph('?', { byAnswer: { '1': 'wifi' } })).toEqual({ choice: '?', glyph: null })
    expect(answerGlyph('J', { byAnswer: { '9': 'wifi' }, count: 9 })).toEqual({ choice: 'J', glyph: null })
  })
})
