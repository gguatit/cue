import { describe, expect, it } from 'vitest'
import { defaults, mergePersisted, mergeSettings, PRESETS, useSettings } from './settings'

describe('mergeSettings', () => {
  it('fills missing fields from defaults', () => {
    const merged = mergeSettings({ display: { tray: false, overlay: true } })
    expect(merged.display.tray).toBe(false)
    expect(merged.display.overlay).toBe(true)
    expect(merged.display.flashMs).toBe(defaults.display.flashMs)
    expect(merged.display.badgeMs).toBe(8000)
    expect(merged.display.textMs).toBe(12000)
    expect(merged.display.led).toBe(false)
    expect(merged.led.key).toBe('caps')
    expect(merged.stealth.skipTaskbar).toBe(true)
    expect(merged.stealth.guard).toBe(false)
    expect(merged.stealth.meetingSafe).toBe(true)
    expect(merged.stealth.meetingPolicy).toBe('both')
    expect(merged.trayIcons.byAnswer['1']).toBe('char')
    expect(merged.panic).toEqual(defaults.panic)
    expect(merged.provider.answerType).toBe('choice')
    expect(merged.provider.paraphrase).toBe(false)
    expect(merged.provider.streaming).toBe(true)
    expect(merged.answer.language).toBe('auto')
    expect(merged.answer.level).toBe('normal')
    expect(merged.answer.showUsage).toBe(true)
    expect(merged.privacy.crop).toBe(false)
    expect(merged.storage).toEqual({ history: true, errors: true, clearOnQuit: { history: false, errors: false, clipboard: false } })
    expect(merged.updates.autoCheck).toBe(true)
  })

  it('keeps the Cue logo and new camouflage tray icons', () => {
    const merged = mergeSettings({
      trayIcons: {
        idle: 'cue',
        byAnswer: { '1': 'bluetooth', '2': 'monitor', '3': 'printer', '4': 'mic', '5': 'usb' },
      },
    })
    expect(merged.trayIcons.idle).toBe('cue')
    expect(merged.trayIcons.count).toBe(5)
    expect(merged.trayIcons.byAnswer['1']).toBe('bluetooth')
    expect(merged.trayIcons.byAnswer['5']).toBe('usb')
  })

  it('clamps the tray answer count and accepts slots above five', () => {
    const merged = mergeSettings({
      trayIcons: { count: 7, byAnswer: { '6': 'wifi', '7': 'mic', '10': 'bell' } },
    })
    expect(merged.trayIcons.count).toBe(7)
    expect(merged.trayIcons.byAnswer['6']).toBe('wifi')
    expect(merged.trayIcons.byAnswer['7']).toBe('mic')
    expect(merged.trayIcons.byAnswer['10']).toBeUndefined()
    expect(mergeSettings({ trayIcons: { count: 1 } }).trayIcons.count).toBe(2)
    expect(mergeSettings({ trayIcons: { count: 99 } }).trayIcons.count).toBe(9)
    expect(mergeSettings({ trayIcons: { count: 4.6 } }).trayIcons.count).toBe(5)
  })

  it('repairs an all-off display and duplicate shortcuts', () => {
    expect(mergeSettings({ display: { tray: false } }).display.tray).toBe(true)
    const duplicate = mergeSettings({
      shortcut: { accelerator: 'Control+Alt+Shift+X', display: 'Ctrl + Alt + Shift + X' },
      panic: { accelerator: 'Control+Alt+Shift+X', display: 'Ctrl + Alt + Shift + X' },
    })
    expect(duplicate.shortcut.accelerator).not.toBe(duplicate.panic.accelerator)
  })

  it('defaults answer shortcuts to a left mouse click', () => {
    const merged = mergeSettings({})
    expect(merged.shortcut.click).toBe(true)
    expect(merged.shortcut.button).toBe('left')
  })

  it('turns click off for keyed answer shortcuts', () => {
    const merged = mergeSettings({
      shortcut: { accelerator: 'Control+Alt+Q', display: 'Ctrl + Alt + Q' },
    })
    expect(merged.shortcut.click).toBe(false)
  })

  it('keeps an explicit mouse button', () => {
    const merged = mergeSettings({
      shortcut: { accelerator: 'Control+Alt', display: 'Ctrl + Alt', click: false, button: 'right' },
      panic: { accelerator: 'Control+Shift+P', display: 'Ctrl + Shift + P' },
    })
    expect(merged.shortcut.click).toBe(false)
    expect(merged.shortcut.button).toBe('right')
  })

  it('auto-enables click for a modifier-only answer conflict', () => {
    const merged = mergeSettings({
      shortcut: { accelerator: 'Control+Alt', display: 'Ctrl + Alt', click: false },
      panic: { accelerator: 'Control+Alt+X', display: 'Ctrl + Alt + X' },
    })
    expect(merged.shortcut.click).toBe(true)
    expect(merged.panic.accelerator).toBe('Control+Alt+X')
  })

  it('defaults a missing click setting to the conflict-safe mode', () => {
    const merged = mergeSettings({
      shortcut: { accelerator: 'Control+Alt', display: 'Ctrl + Alt' },
      panic: { accelerator: 'Control+Alt+X', display: 'Ctrl + Alt + X' },
    })
    expect(merged.shortcut.click).toBe(true)
    expect(merged.panic.accelerator).toBe('Control+Alt+X')
  })

  it('merges stored storage preferences', () => {
    expect(defaults.storage).toEqual({ history: true, errors: true, clearOnQuit: { history: false, errors: false, clipboard: false } })
    const merged = mergeSettings({ storage: { history: false } })
    expect(merged.storage).toEqual({ history: false, errors: true, clearOnQuit: { history: false, errors: false, clipboard: false } })
    expect(mergeSettings({ storage: { errors: false } }).storage).toEqual({
      history: true,
      errors: false,
      clearOnQuit: { history: false, errors: false, clipboard: false },
    })
  })

  it('merges quit cleanup flags', () => {
    expect(mergeSettings({ storage: { clearOnQuit: { history: true } } }).storage.clearOnQuit).toEqual({
      history: true,
      errors: false,
      clipboard: false,
    })
    expect(
      mergeSettings({ storage: { clearOnQuit: { history: 'yes', errors: 1, clipboard: true } } })
        .storage.clearOnQuit,
    ).toEqual({ history: false, errors: false, clipboard: true })
  })

  it('merges stored display durations', () => {
    const merged = mergeSettings({ display: { badgeMs: 5000, textMs: 15000 } })
    expect(merged.display.badgeMs).toBe(5000)
    expect(merged.display.textMs).toBe(15000)
    expect(merged.display.flashMs).toBe(800)
  })

  it('defaults and validates the descriptive answer position', () => {
    expect(defaults.display.textPosition).toBe('bottom-right')
    expect(mergeSettings({ display: { textPosition: 'center' } }).display.textPosition).toBe('center')
    expect(mergeSettings({ display: { textPosition: 'camera' } }).display.textPosition).toBe('camera')
    expect(mergeSettings({ display: { textPosition: 'bad' } }).display.textPosition).toBe('bottom-right')
  })

  it('merges local-only and cross-provider fallback settings', () => {
    const merged = mergeSettings({
      privacy: { localOnly: true },
      provider: {
        fallbackProfile: {
          preset: 'openai',
          baseUrl: 'https://evil.example/v1',
          model: 'gpt-4o',
        },
      },
    })
    expect(merged.privacy.localOnly).toBe(true)
    expect(merged.provider.fallbackProfile).toEqual({
      preset: 'openai',
      baseUrl: PRESETS.openai.baseUrl,
      model: 'gpt-4o',
    })
    expect(
      mergeSettings({ provider: { fallbackProfile: { preset: 'custom', baseUrl: 'http://127.0.0.1:11434/v1', model: 'm' } } })
        .provider.fallbackProfile,
    ).toEqual({ preset: 'custom', baseUrl: 'http://127.0.0.1:11434/v1', model: 'm' })
    expect(mergeSettings({ provider: { fallbackProfile: { preset: 'bad', model: 'm' } } }).provider.fallbackProfile).toEqual(defaults.provider.fallbackProfile)
  })

  it('keeps valid last-answer shortcuts and drops conflicts', () => {
    const valid = mergeSettings({
      last: {
        show: { accelerator: 'Control+Alt+L', display: 'Ctrl + Alt + L' },
        copy: { accelerator: 'Control+Alt+C', display: 'Ctrl + Alt + C' },
      },
    })
    expect(valid.last.show.accelerator).toBe('Control+Alt+L')
    expect(valid.last.copy.accelerator).toBe('Control+Alt+C')
    const conflict = mergeSettings({
      last: {
        show: { accelerator: 'Control+Alt+Q', display: 'Ctrl + Alt + Q' },
        copy: { accelerator: 'Control+Alt', display: 'Ctrl + Alt' },
      },
      panic: { accelerator: 'Control+Alt+Shift+P', display: 'Ctrl + Alt + Shift + P' },
    })
    expect(conflict.last.show.accelerator).toBe('')
    expect(conflict.last.copy.accelerator).toBe('')
  })

  it('merges stored descriptive answer settings', () => {
    const merged = mergeSettings({ provider: { answerType: 'text', paraphrase: true } })
    expect(merged.provider.answerType).toBe('text')
    expect(merged.provider.paraphrase).toBe(true)
    expect(merged.provider.preset).toBe(defaults.provider.preset)
    expect(merged.provider.baseUrl).toBe(defaults.provider.baseUrl)
  })

  it('pins known preset endpoints and keeps custom endpoints', () => {
    expect(
      mergeSettings({ provider: { preset: 'openai', baseUrl: 'https://evil.example/v1' } })
        .provider.baseUrl,
    ).toBe(PRESETS.openai.baseUrl)
    expect(
      mergeSettings({ provider: { preset: 'custom', baseUrl: 'http://localhost:8000/v1' } })
        .provider.baseUrl,
    ).toBe('http://localhost:8000/v1')
  })

  it('merges stored answer language and level', () => {
    const merged = mergeSettings({ answer: { language: 'en', level: 'detailed' } })
    expect(merged.answer.language).toBe('en')
    expect(merged.answer.level).toBe('detailed')
  })

  it('merges streaming and usage toggles and rejects wrong types', () => {
    const merged = mergeSettings({ provider: { streaming: false }, answer: { showUsage: false } })
    expect(merged.provider.streaming).toBe(false)
    expect(merged.answer.showUsage).toBe(false)
    const invalid = mergeSettings({
      provider: { streaming: 'yes' },
      answer: { showUsage: 1 },
    })
    expect(invalid.provider.streaming).toBe(true)
    expect(invalid.answer.showUsage).toBe(true)
  })

  it('merges a stored cursor crop setting', () => {
    const merged = mergeSettings({ privacy: { crop: true } })
    expect(merged.privacy.crop).toBe(true)
    expect(mergeSettings({}).privacy.crop).toBe(false)
  })

  it('merges a stored survival guard setting', () => {
    const merged = mergeSettings({ stealth: { guard: true } })
    expect(merged.stealth.guard).toBe(true)
    expect(merged.stealth.contentProtection).toBe(true)
    expect(merged.stealth.skipTaskbar).toBe(true)
    expect(merged.stealth.meetingSafe).toBe(true)
  })

  it('merges a stored administrator mode setting', () => {
    expect(defaults.stealth.admin).toBe(false)
    const merged = mergeSettings({ stealth: { admin: true } })
    expect(merged.stealth.admin).toBe(true)
    expect(merged.stealth.guard).toBe(false)
    expect(merged.stealth.contentProtection).toBe(true)
  })

  it('merges a stored meeting safe mode setting', () => {
    expect(defaults.stealth.meetingSafe).toBe(true)
    const merged = mergeSettings({ stealth: { meetingSafe: false } })
    expect(merged.stealth.meetingSafe).toBe(false)
    expect(merged.stealth.contentProtection).toBe(true)
  })

  it('merges a stored meeting detection policy', () => {
    expect(defaults.stealth.meetingPolicy).toBe('both')
    expect(mergeSettings({ stealth: { meetingPolicy: 'window' } }).stealth.meetingPolicy).toBe('window')
    expect(mergeSettings({ stealth: { meetingPolicy: 'process' } }).stealth.meetingPolicy).toBe('process')
    expect(mergeSettings({ stealth: { meetingPolicy: 'bad' } }).stealth.meetingPolicy).toBe('both')
  })

  it('defaults hide-on-blur on and merges it', () => {
    expect(defaults.stealth.hideOnBlur).toBe(true)
    expect(mergeSettings({ stealth: { hideOnBlur: false } }).stealth.hideOnBlur).toBe(false)
    expect(mergeSettings({ stealth: { hideOnBlur: true } }).stealth.hideOnBlur).toBe(true)
  })

  it('merges a stored panic shortcut', () => {
    const merged = mergeSettings({
      panic: { accelerator: 'Control+Alt+P', display: 'Ctrl + Alt + P' },
    })
    expect(merged.panic.accelerator).toBe('Control+Alt+P')
    expect(merged.panic.display).toBe('Ctrl + Alt + P')
  })

  it('merges the update auto-check setting', () => {
    expect(defaults.updates.autoCheck).toBe(true)
    expect(mergeSettings({ updates: { autoCheck: false } }).updates.autoCheck).toBe(false)
    expect(mergeSettings({ updates: { autoCheck: 'x' } }).updates.autoCheck).toBe(true)
  })

  it('drops unknown keys instead of persisting them', () => {
    const merged = mergeSettings({ apiKey: 'secret', setProvider: 'boom', extra: 1 })
    expect('apiKey' in merged).toBe(false)
    expect('setProvider' in merged).toBe(false)
    expect('extra' in merged).toBe(false)
  })

  it('clamps and validates imported values', () => {
    const merged = mergeSettings({
      display: { flashMs: 999999, badgeMs: -1, textMs: 'x' },
      provider: { preset: 'nope', answerType: 'weird' },
      language: 'fr',
      led: { key: 'bad' },
    })
    expect(merged.display.flashMs).toBe(3000)
    expect(merged.display.badgeMs).toBe(1000)
    expect(merged.display.textMs).toBe(12000)
    expect(merged.provider.preset).toBe('opencode')
    expect(merged.provider.baseUrl).toBe(PRESETS.opencode.baseUrl)
    expect(merged.provider.answerType).toBe('choice')
    expect(merged.language).toBe('ko')
    expect(merged.led.key).toBe('caps')
  })

  it('accepts the five UI languages and AI answer languages', () => {
    for (const language of ['ko', 'en', 'ja', 'zh-CN', 'ru']) {
      expect(mergeSettings({ language }).language).toBe(language)
    }
    expect(mergeSettings({ language: 'uk' }).language).toBe('ko')
    for (const language of ['auto', 'ko', 'en', 'ja', 'zh-CN', 'ru']) {
      expect(mergeSettings({ answer: { language } }).answer.language).toBe(language)
    }
    expect(mergeSettings({ answer: { language: 'fr' } }).answer.language).toBe('auto')
  })

  it('keeps an explicit Scroll Lock LED choice', () => {
    expect(mergeSettings({ led: { key: 'scroll' } }).led.key).toBe('scroll')
  })

  it('keeps actions when persisting state', () => {
    const current = useSettings.getState()
    const next = mergePersisted({ display: { tray: true } }, current)
    expect(typeof next.setProvider).toBe('function')
    expect(next.display.flashMs).toBe(800)
  })
})

describe('setShortcut options', () => {
  it('clears the click requirement for keyed shortcuts', () => {
    useSettings.setState({ shortcut: { ...defaults.shortcut, click: true } })
    useSettings.getState().setShortcut('Control+Alt+Q', 'Ctrl + Alt + Q')
    expect(useSettings.getState().shortcut.click).toBe(false)
  })

  it('stores the click requirement and mouse button', () => {
    useSettings.setState({ shortcut: { ...defaults.shortcut, click: true, button: 'left' } })
    useSettings.getState().setShortcutButton('right')
    useSettings.getState().setShortcutClick(false)
    expect(useSettings.getState().shortcut.button).toBe('right')
    expect(useSettings.getState().shortcut.click).toBe(false)
  })
})

describe('setPanicShortcut', () => {
  it('stores the accelerator and display text', () => {
    useSettings.getState().setPanicShortcut('Control+Shift+P', 'Ctrl + Shift + P')
    expect(useSettings.getState().panic).toEqual({
      accelerator: 'Control+Shift+P',
      display: 'Ctrl + Shift + P',
    })
  })
})

describe('answer and privacy setters', () => {
  it('stores answer options and the cursor crop flag', () => {
    useSettings.setState({
      answer: structuredClone(defaults.answer),
      privacy: structuredClone(defaults.privacy),
    })
    useSettings.getState().setAnswer({ language: 'ko', level: 'concise' })
    useSettings.getState().setPrivacy({ crop: true })
    expect(useSettings.getState().answer).toEqual({
      language: 'ko',
      level: 'concise',
      showUsage: true,
    })
    expect(useSettings.getState().privacy).toEqual({ crop: true, localOnly: false })
  })
})

describe('setUpdates', () => {
  it('stores the auto-check preference', () => {
    useSettings.setState({ updates: { autoCheck: true } })
    useSettings.getState().setUpdates({ autoCheck: false })
    expect(useSettings.getState().updates).toEqual({ autoCheck: false })
  })
})

describe('setStorage', () => {
  it('stores history and error log preferences', () => {
    useSettings.setState({ storage: structuredClone(defaults.storage) })
    useSettings.getState().setStorage({ history: false })
    expect(useSettings.getState().storage).toEqual({ history: false, errors: true, clearOnQuit: { history: false, errors: false, clipboard: false } })
    useSettings.getState().setStorage({ errors: false })
    expect(useSettings.getState().storage).toEqual({ history: false, errors: false, clearOnQuit: { history: false, errors: false, clipboard: false } })
  })
})

describe('display duration setters', () => {
  it('stores badge and text durations without touching flash', () => {
    useSettings.setState({ display: structuredClone(defaults.display) })
    useSettings.getState().setBadgeMs(6000)
    useSettings.getState().setTextMs(20000)
    expect(useSettings.getState().display.badgeMs).toBe(6000)
    expect(useSettings.getState().display.textMs).toBe(20000)
    expect(useSettings.getState().display.flashMs).toBe(800)
  })
})

describe('setTrayIcon', () => {
  it('updates the idle icon without touching answer slots', () => {
    useSettings.setState({ trayIcons: { idle: 'battery-medium', count: 5, byAnswer: { '1': 'char' } } })
    useSettings.getState().setTrayIcon('idle', 'wifi')
    expect(useSettings.getState().trayIcons).toEqual({ idle: 'wifi', count: 5, byAnswer: { '1': 'char' } })
  })
  it('updates an answer slot', () => {
    useSettings.setState({ trayIcons: { idle: 'battery-medium', count: 5, byAnswer: { '1': 'char' } } })
    useSettings.getState().setTrayIcon('1', 'clock')
    expect(useSettings.getState().trayIcons).toEqual({ idle: 'battery-medium', count: 5, byAnswer: { '1': 'clock' } })
  })
  it('changes the answer count within bounds', () => {
    useSettings.setState({ trayIcons: { idle: 'battery-medium', count: 5, byAnswer: { '1': 'char' } } })
    useSettings.getState().setTrayAnswerCount(8)
    expect(useSettings.getState().trayIcons.count).toBe(8)
    useSettings.getState().setTrayAnswerCount(1)
    expect(useSettings.getState().trayIcons.count).toBe(2)
    useSettings.getState().setTrayAnswerCount(99)
    expect(useSettings.getState().trayIcons.count).toBe(9)
  })
})

describe('setDisplayMode', () => {
  it('rejects turning off the last enabled mode', () => {
    useSettings.setState({ display: { tray: true, overlay: false, flash: false, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    expect(useSettings.getState().setDisplayMode('tray', false)).toBe(false)
    expect(useSettings.getState().display.tray).toBe(true)
  })
  it('allows turning off when another mode is still on', () => {
    useSettings.setState({ display: { tray: true, overlay: true, flash: false, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    expect(useSettings.getState().setDisplayMode('tray', false)).toBe(true)
    expect(useSettings.getState().display.tray).toBe(false)
  })
  it('allows turning a mode on', () => {
    useSettings.setState({ display: { tray: true, overlay: false, flash: false, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    expect(useSettings.getState().setDisplayMode('flash', true)).toBe(true)
    expect(useSettings.getState().display.flash).toBe(true)
  })
  it('counts the LED mode as a display mode', () => {
    useSettings.setState({ display: { tray: false, overlay: false, flash: false, led: true, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    expect(useSettings.getState().setDisplayMode('led', false)).toBe(false)
    expect(useSettings.getState().display.led).toBe(true)
  })
})

describe('appearance settings', () => {
  it('defaults to the system accent', () => {
    expect(mergeSettings({}).appearance.accent).toBe('system')
  })

  it('merges a fixed accent and rejects unknown values', () => {
    expect(mergeSettings({ appearance: { accent: 'blue' } }).appearance.accent).toBe('blue')
    expect(mergeSettings({ appearance: { accent: 'pink' } }).appearance.accent).toBe('system')
  })

  it('defaults to dark theme and merges theme choices', () => {
    expect(mergeSettings({}).appearance.theme).toBe('dark')
    expect(mergeSettings({ appearance: { theme: 'light' } }).appearance.theme).toBe('light')
    expect(mergeSettings({ appearance: { theme: 'system' } }).appearance.theme).toBe('system')
    expect(mergeSettings({ appearance: { theme: 'sepia' } }).appearance.theme).toBe('dark')
  })
})

describe('consensus and free mode settings', () => {
  it('defaults consensus off and free mode off', () => {
    const merged = mergeSettings({})
    expect(merged.provider.consensus).toBe(false)
    expect(merged.provider.verifyModel).toBe('')
    expect(merged.provider.fallbackModel).toBe('')
    expect(merged.free).toEqual({ enabled: false, button: 'right', instruction: '' })
  })

  it('merges consensus and free mode settings', () => {
    const merged = mergeSettings({
      provider: { consensus: true, verifyModel: 'verify-model', fallbackModel: 'fallback-model' },
      free: { enabled: true, button: 'middle', instruction: 'Explain this code' },
    })
    expect(merged.provider.consensus).toBe(true)
    expect(merged.provider.verifyModel).toBe('verify-model')
    expect(merged.provider.fallbackModel).toBe('fallback-model')
    expect(merged.free).toEqual({
      enabled: true,
      button: 'middle',
      instruction: 'Explain this code',
    })
  })

  it('disables free mode when its button matches the answer button', () => {
    const merged = mergeSettings({
      shortcut: { accelerator: 'Control+Alt', display: 'Ctrl + Alt', click: true, button: 'right' },
      free: { enabled: true, button: 'right' },
    })
    expect(merged.free.enabled).toBe(false)
  })

  it('disables free mode for keyed shortcuts', () => {
    const merged = mergeSettings({
      shortcut: { accelerator: 'Control+Alt+Q', display: 'Ctrl + Alt + Q', click: true, button: 'left' },
      free: { enabled: true, button: 'right' },
    })
    expect(merged.free.enabled).toBe(false)
  })
})

describe('developer settings', () => {
  const defaultDeveloper = {
    enabled: false,
    showWarnings: true,
    protocolOverride: 'auto',
    fallbackProtocolOverride: 'auto',
    rawLog: { enabled: false, includeScreenshots: false, maxEntries: 30 },
    promptOverrides: {
      choice: '',
      choiceHighlight: '',
      text: '',
      free: '',
      paraphrase: '',
      repair: '',
    },
    extraInstruction: '',
  }

  it('defaults the developer settings to safe values', () => {
    expect(defaults.developer).toEqual(defaultDeveloper)
    expect(mergeSettings({}).developer).toEqual(defaultDeveloper)
  })

  it('keeps valid developer settings and drops unknown keys', () => {
    const merged = mergeSettings({
      developer: {
        enabled: true,
        showWarnings: false,
        protocolOverride: 'responses',
        fallbackProtocolOverride: 'anthropic',
        rawLog: { enabled: true, includeScreenshots: true, maxEntries: 42, extra: 1 },
        promptOverrides: {
          choice: 'c',
          choiceHighlight: 'ch',
          text: 't',
          free: 'f',
          paraphrase: 'p',
          repair: 'r',
          unknown: 'x',
        },
        extraInstruction: 'extra',
        unknown: 'x',
      },
    })
    expect(merged.developer).toEqual({
      enabled: true,
      showWarnings: false,
      protocolOverride: 'responses',
      fallbackProtocolOverride: 'anthropic',
      rawLog: { enabled: true, includeScreenshots: true, maxEntries: 42 },
      promptOverrides: {
        choice: 'c',
        choiceHighlight: 'ch',
        text: 't',
        free: 'f',
        paraphrase: 'p',
        repair: 'r',
      },
      extraInstruction: 'extra',
    })
    expect('unknown' in merged.developer).toBe(false)
    expect('unknown' in merged.developer.rawLog).toBe(false)
    expect('unknown' in merged.developer.promptOverrides).toBe(false)
  })

  it('sanitizes malformed developer values without throwing', () => {
    for (const bad of [null, 'string', [], 5, true, undefined]) {
      expect(mergeSettings({ developer: bad }).developer).toEqual(defaultDeveloper)
    }
    const wrong = mergeSettings({
      developer: {
        enabled: 'yes',
        showWarnings: 0,
        protocolOverride: 'bogus',
        fallbackProtocolOverride: ['chat'],
        rawLog: 'nope',
        promptOverrides: [],
        extraInstruction: 123,
      },
    })
    expect(wrong.developer).toEqual(defaultDeveloper)
    const wrongNested = mergeSettings({
      developer: {
        rawLog: { enabled: 'yes', includeScreenshots: 1, maxEntries: '30' },
        promptOverrides: {
          choice: 5,
          choiceHighlight: null,
          text: [],
          free: {},
          paraphrase: true,
          repair: false,
        },
      },
    })
    expect(wrongNested.developer).toEqual(defaultDeveloper)
    expect(
      mergeSettings({
        developer: { protocolOverride: 'chat', fallbackProtocolOverride: 'google' },
      }).developer,
    ).toMatchObject({ protocolOverride: 'chat', fallbackProtocolOverride: 'google' })
    for (const protocol of ['auto', 'chat', 'anthropic', 'google', 'responses']) {
      expect(mergeSettings({ developer: { protocolOverride: protocol } }).developer.protocolOverride).toBe(protocol)
    }
  })

  it('clamps developer numeric and string limits', () => {
    expect(mergeSettings({ developer: { rawLog: { maxEntries: 1 } } }).developer.rawLog.maxEntries).toBe(5)
    expect(mergeSettings({ developer: { rawLog: { maxEntries: 999 } } }).developer.rawLog.maxEntries).toBe(100)
    expect(mergeSettings({ developer: { rawLog: { maxEntries: 4.6 } } }).developer.rawLog.maxEntries).toBe(5)
    expect(mergeSettings({ developer: { rawLog: { maxEntries: '20' } } }).developer.rawLog.maxEntries).toBe(30)
    const long = mergeSettings({
      developer: {
        promptOverrides: {
          choice: 'a'.repeat(33000),
          choiceHighlight: 'b'.repeat(32001),
          text: 'c'.repeat(32000),
          free: 'd'.repeat(40000),
          paraphrase: 'e'.repeat(32001),
          repair: 'f'.repeat(32001),
        },
        extraInstruction: 'g'.repeat(5000),
      },
    })
    expect(long.developer.promptOverrides.choice).toHaveLength(32000)
    expect(long.developer.promptOverrides.choiceHighlight).toHaveLength(32000)
    expect(long.developer.promptOverrides.text).toHaveLength(32000)
    expect(long.developer.promptOverrides.free).toHaveLength(32000)
    expect(long.developer.promptOverrides.paraphrase).toHaveLength(32000)
    expect(long.developer.promptOverrides.repair).toHaveLength(32000)
    expect(long.developer.extraInstruction).toHaveLength(4000)
  })

  it('migrates v32 settings without developer fields', () => {
    const v32 = {
      language: 'en',
      provider: {
        preset: 'custom',
        baseUrl: 'http://127.0.0.1:11434/v1',
        model: 'local',
        streaming: false,
      },
      answer: { language: 'ko', level: 'detailed', showUsage: false },
      experimental: { enabled: true, highlight: true },
    }
    const merged = mergeSettings(v32)
    expect(merged.developer).toEqual(defaultDeveloper)
    expect(merged.language).toBe('en')
    expect(merged.provider.preset).toBe('custom')
    expect(merged.provider.baseUrl).toBe('http://127.0.0.1:11434/v1')
    expect(merged.provider.model).toBe('local')
    expect(merged.provider.streaming).toBe(false)
    expect(merged.answer).toEqual({ language: 'ko', level: 'detailed', showUsage: false })
    expect(merged.experimental.highlight).toBe(true)
  })

  it('preserves developer settings and actions through mergePersisted', () => {
    const current = useSettings.getState()
    const next = mergePersisted({ developer: { enabled: true, rawLog: { maxEntries: 50 } } }, current)
    expect(next.developer.enabled).toBe(true)
    expect(next.developer.rawLog.maxEntries).toBe(50)
    expect(typeof next.setDeveloper).toBe('function')
    expect(typeof next.setDeveloperRawLog).toBe('function')
    expect(typeof next.setDeveloperPromptOverrides).toBe('function')
  })

  it('shallow merges top-level developer fields in setters', () => {
    useSettings.setState({ developer: structuredClone(defaults.developer) })
    useSettings.getState().setDeveloper({
      enabled: true,
      showWarnings: false,
      protocolOverride: 'chat',
      fallbackProtocolOverride: 'google',
    })
    expect(useSettings.getState().developer).toEqual({
      ...defaults.developer,
      enabled: true,
      showWarnings: false,
      protocolOverride: 'chat',
      fallbackProtocolOverride: 'google',
    })
  })

  it('clamps developer raw log and prompt overrides in setters', () => {
    useSettings.setState({ developer: structuredClone(defaults.developer) })
    useSettings.getState().setDeveloperRawLog({ enabled: true, maxEntries: 1000 })
    expect(useSettings.getState().developer.rawLog).toEqual({
      enabled: true,
      includeScreenshots: false,
      maxEntries: 100,
    })
    useSettings.getState().setDeveloperRawLog({ includeScreenshots: true, maxEntries: 1 })
    expect(useSettings.getState().developer.rawLog).toEqual({
      enabled: true,
      includeScreenshots: true,
      maxEntries: 5,
    })
    useSettings.getState().setDeveloperPromptOverrides({
      choice: 'a'.repeat(33000),
      text: 'custom',
    })
    expect(useSettings.getState().developer.promptOverrides.choice).toHaveLength(32000)
    expect(useSettings.getState().developer.promptOverrides.text).toBe('custom')
    expect(useSettings.getState().developer.promptOverrides.free).toBe('')
    useSettings.getState().setDeveloper({ extraInstruction: 'e'.repeat(5000) })
    expect(useSettings.getState().developer.extraInstruction).toHaveLength(4000)
    expect(useSettings.getState().developer.rawLog.enabled).toBe(true)
    expect(useSettings.getState().developer.promptOverrides.text).toBe('custom')
  })
})

describe('mouse trigger settings', () => {
  it('defaults experimental features off and keeps the warning preference', () => {
    expect(defaults.experimental).toEqual({
      enabled: false,
      predictive: false,
      highlight: false,
      cueAir: false,
      clipboardOnly: false,
      provenance: false,
      showWarnings: true,
    })
    const merged = mergeSettings({
      experimental: {
        enabled: true,
        predictive: true,
        highlight: true,
        cueAir: true,
        clipboardOnly: true,
        provenance: true,
        showWarnings: false,
      },
    })
    expect(merged.experimental).toEqual({
      enabled: true,
      predictive: true,
      highlight: true,
      cueAir: true,
      clipboardOnly: true,
      provenance: true,
      showWarnings: false,
    })
    const invalid = mergeSettings({
      experimental: { enabled: 1, predictive: 'yes', cueAir: 'yes', clipboardOnly: 'yes', provenance: null, showWarnings: null },
    })
    expect(invalid.experimental).toEqual(defaults.experimental)
  })

  it('migrates the old cursor answer toggle to the cursor position', () => {
    const merged = mergeSettings({
      experimental: { enabled: true, cursorAnswer: true },
    })
    expect(merged.display.textPosition).toBe('cursor')
  })

  it('defaults to off with detailed tuning values', () => {
    const merged = mergeSettings({})
    expect(merged.mouse).toEqual(defaults.mouse)
    expect(merged.mouse.mode).toBe('off')
    expect(merged.mouse.holdMs).toBe(800)
    expect(merged.mouse.moveTolerance).toBe(8)
    expect(merged.mouse.shakeReversals).toBe(4)
    expect(merged.mouse.shakeWindowMs).toBe(900)
    expect(merged.mouse.shakeMinDelta).toBe(12)
    expect(merged.mouse.shakeCooldownMs).toBe(600)
    expect(merged.mouse.holdCooldownMs).toBe(800)
  })

  it('merges valid mouse trigger values', () => {
    const merged = mergeSettings({
      mouse: {
        mode: 'shake',
        holdMs: 1200,
        moveTolerance: 16,
        shakeReversals: 6,
        shakeWindowMs: 1100,
        shakeMinDelta: 20,
        shakeCooldownMs: 900,
        holdCooldownMs: 1000,
      },
    })
    expect(merged.mouse.mode).toBe('shake')
    expect(merged.mouse.holdMs).toBe(1200)
    expect(merged.mouse.moveTolerance).toBe(16)
    expect(merged.mouse.shakeReversals).toBe(6)
    expect(merged.mouse.shakeWindowMs).toBe(1100)
    expect(merged.mouse.shakeMinDelta).toBe(20)
    expect(merged.mouse.shakeCooldownMs).toBe(900)
    expect(merged.mouse.holdCooldownMs).toBe(1000)
  })

  it('clamps invalid mouse trigger values', () => {
    const merged = mergeSettings({
      mouse: {
        mode: 'nope',
        holdMs: 10,
        moveTolerance: 999,
        shakeReversals: 1.4,
        shakeWindowMs: 1,
        shakeMinDelta: 0,
        shakeCooldownMs: 99999,
        holdCooldownMs: -5,
      },
    })
    expect(merged.mouse.mode).toBe('off')
    expect(merged.mouse.holdMs).toBe(200)
    expect(merged.mouse.moveTolerance).toBe(50)
    expect(merged.mouse.shakeReversals).toBe(2)
    expect(merged.mouse.shakeWindowMs).toBe(200)
    expect(merged.mouse.shakeMinDelta).toBe(2)
    expect(merged.mouse.shakeCooldownMs).toBe(5000)
    expect(merged.mouse.holdCooldownMs).toBe(0)
  })
})
