import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  applyTrayMenuLabels: vi.fn(async () => {}),
  setShortcut: vi.fn(async () => {}),
  setFreeShortcut: vi.fn(async () => {}),
  setMouseTrigger: vi.fn(async () => {}),
  setPanicShortcut: vi.fn(async () => {}),
  setLastShortcuts: vi.fn(async () => {}),
  setContentProtection: vi.fn(async () => {}),
  setHideFromTaskbar: vi.fn(async () => {}),
  setGuard: vi.fn(async () => {}),
  setTrayForMode: vi.fn(async () => {}),
  blinkAnswer: vi.fn(async () => {}),
  blinkBrightness: vi.fn(async () => {}),
  cancelAnswer: vi.fn(async () => {}),
  captureAndAnswer: vi.fn(),
  clearClipboard: vi.fn(async () => {}),
  copyText: vi.fn(async () => {}),
  hideOverlay: vi.fn(async () => {}),
  meetingActive: vi.fn(async () => false),
  publishCueAir: vi.fn(async () => {}),
  showOverlay: vi.fn(async () => {}),
  setTrayAnswer: vi.fn(async () => {}),
  setTrayError: vi.fn(async () => {}),
  setTrayIdle: vi.fn(async () => {}),
  setTrayLoading: vi.fn(async () => {}),
  setTrayVisible: vi.fn(async () => {}),
}))

vi.mock('./tauri', () => ({
  blinkAnswer: mocks.blinkAnswer,
  blinkBrightness: mocks.blinkBrightness,
  cancelAnswer: mocks.cancelAnswer,
  captureAndAnswer: mocks.captureAndAnswer,
  clearClipboard: mocks.clearClipboard,
  copyText: mocks.copyText,
  devTraceClear: vi.fn(async () => {}),
  hideOverlay: mocks.hideOverlay,
  meetingActive: mocks.meetingActive,
  publishCueAir: mocks.publishCueAir,
  showOverlay: mocks.showOverlay,
  setShortcut: mocks.setShortcut,
  setFreeShortcut: mocks.setFreeShortcut,
  setMouseTrigger: mocks.setMouseTrigger,
  setPanicShortcut: mocks.setPanicShortcut,
  setLastShortcuts: mocks.setLastShortcuts,
  setContentProtection: mocks.setContentProtection,
  setHideFromTaskbar: mocks.setHideFromTaskbar,
  setGuard: mocks.setGuard,
}))
vi.mock('./trayDisplay', () => ({
  setTrayForMode: mocks.setTrayForMode,
  setTrayAnswer: mocks.setTrayAnswer,
  setTrayError: mocks.setTrayError,
  setTrayIdle: mocks.setTrayIdle,
  setTrayLoading: mocks.setTrayLoading,
  setTrayVisible: mocks.setTrayVisible,
}))
vi.mock('./startup', () => ({ applyTrayMenuLabels: mocks.applyTrayMenuLabels }))

import { defaults, mergeSettings, useSettings, type Settings } from '../stores/settings'
import { useAnswer } from '../stores/answer'
import { applySettingsPatch, needsApplyConfirm, validateAdminUnchanged } from './settingsApply'

const resolved = [
  mocks.applyTrayMenuLabels,
  mocks.setShortcut,
  mocks.setFreeShortcut,
  mocks.setMouseTrigger,
  mocks.setPanicShortcut,
  mocks.setLastShortcuts,
  mocks.setContentProtection,
  mocks.setHideFromTaskbar,
  mocks.setGuard,
  mocks.setTrayForMode,
]

function base(patch: (s: Settings) => void = () => {}): Settings {
  const s = structuredClone(defaults)
  patch(s)
  return s
}

function withDev(patch: (d: Settings['developer']) => void): Settings {
  return base((s) => patch(s.developer))
}

let logError: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  for (const fn of resolved) fn.mockReset().mockResolvedValue(undefined)
  useSettings.setState(structuredClone(defaults))
  useAnswer.setState({
    mode: { kind: 'idle' },
    meetingHidden: false,
    running: false,
    panicHidden: false,
    log: [],
    history: [],
    lastRequest: null,
  })
  logError = vi.spyOn(useAnswer.getState(), 'logError').mockResolvedValue(undefined)
})

describe('validateAdminUnchanged', () => {
  it('accepts unchanged administrator mode', () => {
    expect(validateAdminUnchanged(base(), base())).toBe(true)
  })

  it('rejects administrator mode changes in both directions', () => {
    expect(validateAdminUnchanged(base(), base((s) => (s.stealth.admin = true)))).toBe(false)
    expect(
      validateAdminUnchanged(
        base((s) => (s.stealth.admin = true)),
        base(),
      ),
    ).toBe(false)
  })
})

describe('needsApplyConfirm', () => {
  it('is false for identical and normalized settings', () => {
    const current = mergeSettings({
      ...defaults,
      provider: { ...defaults.provider, preset: 'custom', baseUrl: 'http://127.0.0.1:11434/v1' },
      unknownTopLevel: 'drop',
    })
    const next = mergeSettings({ ...current, developer: { ...current.developer, unknown: 'drop' } })
    expect(needsApplyConfirm(current, next)).toBe(false)
    expect(needsApplyConfirm(base(), base())).toBe(false)
  })

  it('detects every provider and fallback profile change', () => {
    const providerCases: ((s: Settings) => void)[] = [
      (s) => (s.provider.preset = 'openai'),
      (s) => (s.provider.baseUrl = 'https://example.test/v1'),
      (s) => (s.provider.model = 'other-model'),
      (s) => (s.provider.answerType = 'text'),
      (s) => (s.provider.extraJson = '{"top_p":0.5}'),
      (s) => (s.provider.verifyModel = 'verifier'),
      (s) => (s.provider.fallbackModel = 'fallback'),
      (s) => (s.provider.fallbackProfile.preset = 'custom'),
      (s) => (s.provider.fallbackProfile.baseUrl = 'http://127.0.0.1:8000/v1'),
      (s) => (s.provider.fallbackProfile.model = 'fallback-profile-model'),
    ]
    for (const patch of providerCases) {
      expect(needsApplyConfirm(base(), base(patch))).toBe(true)
    }
  })

  it('requires confirmation for true-to-false privacy toggles only', () => {
    expect(needsApplyConfirm(base(), base((s) => (s.storage.history = false)))).toBe(true)
    expect(needsApplyConfirm(base((s) => (s.storage.history = false)), base())).toBe(false)
    expect(needsApplyConfirm(base(), base((s) => (s.stealth.contentProtection = false)))).toBe(true)
    expect(
      needsApplyConfirm(base((s) => (s.stealth.contentProtection = false)), base()),
    ).toBe(false)
    expect(needsApplyConfirm(base(), base((s) => (s.privacy.localOnly = true)))).toBe(false)
    expect(
      needsApplyConfirm(base((s) => (s.privacy.localOnly = true)), base((s) => (s.privacy.localOnly = false))),
    ).toBe(true)
  })

  it('requires confirmation for guard and administrator changes in both directions', () => {
    expect(needsApplyConfirm(base(), base((s) => (s.stealth.guard = true)))).toBe(true)
    expect(
      needsApplyConfirm(base((s) => (s.stealth.guard = true)), base()),
    ).toBe(true)
    expect(needsApplyConfirm(base(), base((s) => (s.stealth.admin = true)))).toBe(true)
    expect(
      needsApplyConfirm(base((s) => (s.stealth.admin = true)), base()),
    ).toBe(true)
  })

  it('requires confirmation only when effective Cue Air turns on', () => {
    expect(
      needsApplyConfirm(
        base(),
        base((s) => {
          s.experimental.enabled = true
          s.experimental.cueAir = true
        }),
      ),
    ).toBe(true)
    expect(
      needsApplyConfirm(
        base((s) => {
          s.experimental.enabled = true
        }),
        base((s) => {
          s.experimental.enabled = true
          s.experimental.cueAir = true
        }),
      ),
    ).toBe(true)
    expect(
      needsApplyConfirm(
        base((s) => {
          s.experimental.cueAir = true
        }),
        base((s) => {
          s.experimental.cueAir = true
        }),
      ),
    ).toBe(false)
    expect(
      needsApplyConfirm(
        base((s) => {
          s.experimental.enabled = true
          s.experimental.cueAir = true
        }),
        base((s) => {
          s.experimental.cueAir = true
        }),
      ),
    ).toBe(false)
  })

  it('requires confirmation when developer tools or raw logging turn on', () => {
    expect(needsApplyConfirm(base(), withDev((d) => (d.enabled = true)))).toBe(true)
    expect(needsApplyConfirm(withDev((d) => (d.enabled = true)), base())).toBe(false)
    expect(needsApplyConfirm(base(), withDev((d) => (d.rawLog.enabled = true)))).toBe(true)
    expect(needsApplyConfirm(withDev((d) => (d.rawLog.enabled = true)), base())).toBe(false)
    expect(needsApplyConfirm(base(), withDev((d) => (d.rawLog.includeScreenshots = true)))).toBe(true)
    expect(needsApplyConfirm(withDev((d) => (d.rawLog.includeScreenshots = true)), base())).toBe(false)
  })

  it('compares protocol overrides and prompt overrides by normalized value', () => {
    expect(needsApplyConfirm(base(), withDev((d) => (d.protocolOverride = 'responses')))).toBe(true)
    expect(
      needsApplyConfirm(base(), withDev((d) => (d.fallbackProtocolOverride = 'anthropic'))),
    ).toBe(true)
    expect(needsApplyConfirm(base(), withDev((d) => (d.extraInstruction = 'Answer briefly.')))).toBe(true)
    expect(needsApplyConfirm(base(), withDev((d) => (d.extraInstruction = '   ')))).toBe(false)
    expect(
      needsApplyConfirm(
        withDev((d) => (d.extraInstruction = 'Answer briefly.')),
        withDev((d) => (d.extraInstruction = '  Answer briefly.  ')),
      ),
    ).toBe(false)
    const keys: (keyof Settings['developer']['promptOverrides'])[] = [
      'choice',
      'choiceHighlight',
      'text',
      'free',
      'paraphrase',
      'repair',
    ]
    for (const key of keys) {
      expect(
        needsApplyConfirm(base(), withDev((d) => (d.promptOverrides[key] = 'Custom prompt'))),
      ).toBe(true)
      expect(
        needsApplyConfirm(
          withDev((d) => (d.promptOverrides[key] = 'Custom prompt')),
          withDev((d) => (d.promptOverrides[key] = '  Custom prompt \n')),
        ),
      ).toBe(false)
    }
  })

  it('compares clamped developer strings after mergeSettings normalization', () => {
    const current = mergeSettings({
      developer: { promptOverrides: { choice: 'x'.repeat(32001) } },
    })
    const next = mergeSettings({
      developer: { promptOverrides: { choice: 'x'.repeat(40000) } },
    })
    expect(needsApplyConfirm(current, next)).toBe(false)
    const currentExtra = mergeSettings({ developer: { extraInstruction: 'y'.repeat(4001) } })
    const nextExtra = mergeSettings({ developer: { extraInstruction: 'y'.repeat(5000) } })
    expect(needsApplyConfirm(currentExtra, nextExtra)).toBe(false)
  })

  it('ignores settings outside the confirmation list', () => {
    const next = base((s) => {
      s.language = 'en'
      s.display.tray = false
      s.provider.paraphrase = true
      s.provider.consensus = true
      s.provider.streaming = false
      s.answer.level = 'detailed'
      s.stealth.hideOnBlur = false
      s.storage.errors = false
      s.experimental.predictive = true
      s.developer.showWarnings = false
      s.developer.rawLog.maxEntries = 50
    })
    expect(needsApplyConfirm(base(), next)).toBe(false)
  })
})

describe('applySettingsPatch', () => {
  it('sets state, resyncs native settings and refreshes the tray', async () => {
    const next = base((s) => {
      s.shortcut = { accelerator: 'Control+Alt+Q', display: 'Ctrl + Alt + Q', click: true, button: 'right' }
      s.free = { enabled: true, button: 'middle', instruction: 'Explain' }
      s.mouse.mode = 'shake'
      s.panic.accelerator = 'Control+Shift+P'
      s.last = {
        show: { accelerator: 'Control+Alt+L', display: 'Ctrl + Alt + L' },
        copy: { accelerator: 'Control+Alt+K', display: 'Ctrl + Alt + K' },
      }
      s.stealth.contentProtection = false
      s.stealth.skipTaskbar = false
      s.stealth.guard = true
      s.language = 'en'
      s.developer.enabled = true
    })
    const mode = { kind: 'answer' as const, answers: ['B'] }
    useAnswer.setState({ mode, meetingHidden: false })

    await expect(applySettingsPatch(next)).resolves.toBe(true)

    expect(useSettings.getState().language).toBe('en')
    expect(useSettings.getState().developer.enabled).toBe(true)
    expect(mocks.setShortcut).toHaveBeenCalledWith('Control+Alt+Q', true, 'right')
    expect(mocks.setFreeShortcut).toHaveBeenCalledWith(true, 'middle')
    expect(mocks.setMouseTrigger).toHaveBeenCalledWith(next.mouse)
    expect(mocks.setPanicShortcut).toHaveBeenCalledWith('Control+Shift+P')
    expect(mocks.setLastShortcuts).toHaveBeenCalledWith('Control+Alt+L', 'Control+Alt+K')
    expect(mocks.setContentProtection).toHaveBeenCalledWith(false)
    expect(mocks.setHideFromTaskbar).toHaveBeenCalledWith(false)
    expect(mocks.setGuard).toHaveBeenCalledWith(true)
    expect(mocks.applyTrayMenuLabels).toHaveBeenCalledTimes(1)
    expect(mocks.setTrayForMode).toHaveBeenCalledWith(mode)
    expect(logError).not.toHaveBeenCalled()
  })

  it('updates state before native resync and keeps the existing call order', async () => {
    const order: string[] = []
    const unsubscribe = useSettings.subscribe(() => order.push('state'))
    mocks.setShortcut.mockImplementation(async () => {
      order.push('shortcut')
    })
    mocks.setFreeShortcut.mockImplementation(async () => {
      order.push('free')
    })
    mocks.setMouseTrigger.mockImplementation(async () => {
      order.push('mouse')
    })
    mocks.setPanicShortcut.mockImplementation(async () => {
      order.push('panic')
    })
    mocks.setLastShortcuts.mockImplementation(async () => {
      order.push('last')
    })
    mocks.applyTrayMenuLabels.mockImplementation(async () => {
      order.push('labels')
    })
    mocks.setTrayForMode.mockImplementation(async () => {
      order.push('tray')
    })
    try {
      await applySettingsPatch(base((s) => (s.language = 'en')))
      await Promise.resolve()
    } finally {
      unsubscribe()
    }
    expect(order.slice(0, 7)).toEqual(['state', 'shortcut', 'free', 'mouse', 'panic', 'last', 'labels'])
    expect(order).toContain('tray')
  })

  it('logs error codes and returns false when native calls fail', async () => {
    mocks.setShortcut.mockRejectedValueOnce('shortcut_conflict_panic')
    mocks.setMouseTrigger.mockRejectedValueOnce('')
    mocks.setGuard.mockRejectedValueOnce(new Error('guard failed'))
    const next = base((s) => (s.language = 'en'))

    await expect(applySettingsPatch(next)).resolves.toBe(false)

    expect(useSettings.getState().language).toBe('en')
    expect(logError).toHaveBeenCalledWith('shortcut_conflict_panic')
    expect(logError).toHaveBeenCalledWith('gesture')
    expect(logError).toHaveBeenCalledWith('guard')
    expect(logError).toHaveBeenCalledTimes(3)
  })

  it('maps stealth failures to the stealth code', async () => {
    mocks.setContentProtection.mockRejectedValueOnce(new Error('x'))
    mocks.setHideFromTaskbar.mockRejectedValueOnce(new Error('y'))

    await expect(applySettingsPatch(base())).resolves.toBe(false)

    expect(logError).toHaveBeenCalledTimes(1)
    expect(logError).toHaveBeenCalledWith('stealth')
  })

  it('skips tray icon refresh while hidden for a meeting', async () => {
    useAnswer.setState({ meetingHidden: true })

    await expect(applySettingsPatch(base())).resolves.toBe(true)

    expect(mocks.setTrayForMode).not.toHaveBeenCalled()
    expect(mocks.applyTrayMenuLabels).toHaveBeenCalledTimes(1)
  })

  it('logs a tray failure without failing the settings apply', async () => {
    mocks.setTrayForMode.mockRejectedValueOnce('tray_broken')

    await expect(applySettingsPatch(base())).resolves.toBe(true)
    await Promise.resolve()

    expect(logError).toHaveBeenCalledTimes(1)
    expect(logError).toHaveBeenCalledWith('tray')
  })

  it('logs tray and native failures together and returns false', async () => {
    mocks.setShortcut.mockRejectedValueOnce(new Error('nope'))
    mocks.setTrayForMode.mockRejectedValueOnce('tray_broken')

    await expect(applySettingsPatch(base())).resolves.toBe(false)
    await Promise.resolve()

    expect(logError).toHaveBeenCalledWith('shortcut')
    expect(logError).toHaveBeenCalledWith('tray')
  })
})
