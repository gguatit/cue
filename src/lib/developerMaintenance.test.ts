import { beforeEach, describe, expect, it } from 'vitest'
import { defaults, mergeSettings, useSettings } from '../stores/settings'
import { resetDeveloperSettings, resetSettingsToDefaults } from './developerMaintenance'

beforeEach(() => {
  useSettings.setState(structuredClone(defaults))
})

describe('developerMaintenance', () => {
  it('resets developer settings to defaults and keeps other settings', () => {
    useSettings.setState(
      mergeSettings({
        provider: { preset: 'custom', baseUrl: 'http://127.0.0.1:11434/v1', model: 'local-model' },
        stealth: { guard: true, admin: true },
        onboarded: true,
        developer: {
          enabled: true,
          showWarnings: false,
          protocolOverride: 'responses',
          fallbackProtocolOverride: 'anthropic',
          rawLog: { enabled: true, includeScreenshots: true, maxEntries: 80 },
          promptOverrides: { choice: 'custom choice', repair: 'custom repair' },
          extraInstruction: 'be brief',
        },
      }),
    )

    resetDeveloperSettings()

    const state = useSettings.getState()
    expect(state.developer).toEqual(defaults.developer)
    expect(state.provider.preset).toBe('custom')
    expect(state.provider.model).toBe('local-model')
    expect(state.stealth.guard).toBe(true)
    expect(state.stealth.admin).toBe(true)
    expect(state.onboarded).toBe(true)
  })

  it('re-exports resetSettingsToDefaults preserving admin and onboarding', () => {
    const current = mergeSettings({
      onboarded: false,
      stealth: { guard: true, admin: true, contentProtection: false },
      experimental: { enabled: true, cueAir: true },
      developer: { enabled: true },
    })
    const next = resetSettingsToDefaults(current)
    expect(next.stealth.admin).toBe(true)
    expect(next.onboarded).toBe(true)
    expect(next.stealth.guard).toBe(defaults.stealth.guard)
    expect(next.stealth.contentProtection).toBe(defaults.stealth.contentProtection)
    expect(next.experimental.cueAir).toBe(defaults.experimental.cueAir)
    expect(next.developer).toEqual(defaults.developer)
  })
})
