import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { syncOverlaySettings as SyncFn } from './settingsSync'
import type { defaults as DefaultsType, useSettings as UseSettingsType } from '../stores/settings'

type StorageListener = (event: Pick<StorageEvent, 'key'>) => void

function fakeTarget() {
  let listener: StorageListener | null = null
  return {
    target: {
      addEventListener: (type: string, fn: StorageListener) => {
        if (type === 'storage') listener = fn
      },
      removeEventListener: (type: string, fn: StorageListener) => {
        if (type === 'storage' && listener === fn) listener = null
      },
    } as unknown as Window,
    fire: (key: string | null) => listener?.({ key }),
    hasListener: () => listener !== null,
  }
}

let syncOverlaySettings: typeof SyncFn
let useSettings: typeof UseSettingsType
let defaults: typeof DefaultsType

beforeAll(async () => {
  ;(globalThis as unknown as { window: unknown }).window = {
    localStorage: globalThis.localStorage,
  }
  ;({ useSettings, defaults } = await import('../stores/settings'))
  ;({ syncOverlaySettings } = await import('./settingsSync'))
})

beforeEach(() => {
  localStorage.clear()
  useSettings.setState({
    language: 'ko',
    display: { ...defaults.display, textMs: 12000 },
  })
})

describe('overlay settings sync', () => {
  it('rehydrates when another window updates the persisted settings', async () => {
    const fake = fakeTarget()
    const stop = syncOverlaySettings(fake.target)
    const state = useSettings.getState()
    localStorage.setItem(
      'cue-settings',
      JSON.stringify({
        state: { ...state, language: 'en', display: { ...state.display, textMs: 5000 } },
        version: 32,
      }),
    )
    fake.fire('other-key')
    expect(useSettings.getState().display.textMs).toBe(12000)
    fake.fire('cue-settings')
    await Promise.resolve()
    expect(useSettings.getState().display.textMs).toBe(5000)
    expect(useSettings.getState().language).toBe('en')
    stop()
    expect(fake.hasListener()).toBe(false)
  })
})
