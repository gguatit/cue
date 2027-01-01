import { beforeEach, describe, expect, it } from 'vitest'
import {
  CAPABILITIES_KEY,
  MAX_CAPABILITIES,
  capabilityKey,
  capabilityStale,
  clearCapabilities,
  getCapability,
  loadCapabilities,
  setVisionCapability,
} from './modelCapabilities'

beforeEach(() => {
  localStorage.clear()
})

describe('model capabilities', () => {
  it('normalizes the model and trailing slash in the cache key', () => {
    setVisionCapability('custom', 'http://127.0.0.1:11434/v1/', ' Qwen-VL ', true, 100)
    expect(getCapability('custom', 'http://127.0.0.1:11434/v1', 'qwen-vl')).toEqual({
      vision: true,
      checkedAt: 100,
    })
    expect(
      getCapability('custom', 'http://127.0.0.1:11434/v1', 'qwen-vl')?.vision,
    ).toBe(true)
  })

  it('stores failed vision checks separately from other models', () => {
    setVisionCapability('custom', 'http://127.0.0.1:11434/v1', 'text-only', false, 100)
    setVisionCapability('custom', 'http://127.0.0.1:11434/v1', 'vision-model', true, 200)
    expect(getCapability('custom', 'http://127.0.0.1:11434/v1', 'text-only')?.vision).toBe(false)
    expect(getCapability('custom', 'http://127.0.0.1:11434/v1', 'vision-model')?.vision).toBe(true)
  })

  it('ignores an empty model and malformed stored data', () => {
    setVisionCapability('custom', 'http://127.0.0.1:11434/v1', '  ', true)
    expect(localStorage.getItem(CAPABILITIES_KEY)).toBeNull()
    localStorage.setItem(CAPABILITIES_KEY, '{bad json')
    expect(loadCapabilities()).toEqual({})
  })

  it('keeps only the newest entries', () => {
    for (let i = 0; i < MAX_CAPABILITIES + 5; i++) {
      setVisionCapability('custom', 'http://127.0.0.1:11434/v1', `model-${i}`, true, 1000 + i)
    }
    const all = loadCapabilities()
    expect(Object.keys(all)).toHaveLength(MAX_CAPABILITIES)
    expect(getCapability('custom', 'http://127.0.0.1:11434/v1', 'model-0')).toBeNull()
    expect(
      getCapability('custom', 'http://127.0.0.1:11434/v1', `model-${MAX_CAPABILITIES + 4}`),
    ).not.toBeNull()
  })

  it('marks old capability checks as stale', () => {
    expect(capabilityStale({ vision: true, checkedAt: 0 }, 30 * 24 * 60 * 60 * 1000)).toBe(false)
    expect(capabilityStale({ vision: true, checkedAt: 0 }, 30 * 24 * 60 * 60 * 1000 + 1)).toBe(true)
  })

  it('uses separate keys for different presets and endpoints', () => {
    expect(capabilityKey('custom', 'http://a/v1', 'm')).not.toBe(
      capabilityKey('custom', 'http://b/v1', 'm'),
    )
    expect(capabilityKey('custom', 'http://a/v1', 'm')).not.toBe(
      capabilityKey('opencode', 'http://a/v1', 'm'),
    )
  })

  it('clears every stored capability', () => {
    setVisionCapability('custom', 'http://127.0.0.1:11434/v1', 'vision-model', true, 100)
    clearCapabilities()
    expect(loadCapabilities()).toEqual({})
    expect(localStorage.getItem(CAPABILITIES_KEY)).toBeNull()
  })

  it('ignores storage failures while clearing capabilities', () => {
    setVisionCapability('custom', 'http://127.0.0.1:11434/v1', 'vision-model', true, 100)
    const original = localStorage.removeItem
    localStorage.removeItem = () => {
      throw new Error('blocked')
    }
    try {
      expect(() => clearCapabilities()).not.toThrow()
    } finally {
      localStorage.removeItem = original
    }
  })
})
