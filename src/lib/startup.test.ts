import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isTauri: vi.fn(() => true),
  listenEvent: vi.fn(async (_event: string, _cb?: (...args: unknown[]) => void) => () => {}),
  setShortcut: vi.fn(async () => {}),
  setFreeShortcut: vi.fn(async () => {}),
  setMouseTrigger: vi.fn(async () => {}),
  setPredictive: vi.fn(async () => {}),
  setCueAir: vi.fn(async () => {}),
  setOverlayPrewarm: vi.fn(async () => {}),
  setPanicShortcut: vi.fn(async () => {}),
  setLastShortcuts: vi.fn(async () => {}),
  hideMain: vi.fn(async () => {}),
  shortcutInstalled: vi.fn(async () => {}),
  takeRepairPending: vi.fn(async () => false),
  repairProtection: vi.fn(async () => {}),
  setTrayMenuLabels: vi.fn(async () => {}),
  setContentProtection: vi.fn(async () => {}),
  setHideFromTaskbar: vi.fn(async () => {}),
  setTrayIdle: vi.fn(async () => {}),
  setTrayError: vi.fn(async () => {}),
  setTrayVisible: vi.fn(async () => {}),
  quitApp: vi.fn(async () => {}),
  devTraceSetOptions: vi.fn(async () => {}),
  devTraceClear: vi.fn(async () => {}),
}))

vi.mock('./tauri', () => ({
  isTauri: mocks.isTauri,
  listenEvent: mocks.listenEvent,
  setShortcut: mocks.setShortcut,
  setFreeShortcut: mocks.setFreeShortcut,
  setMouseTrigger: mocks.setMouseTrigger,
  setPredictive: mocks.setPredictive,
  setCueAir: mocks.setCueAir,
  setOverlayPrewarm: mocks.setOverlayPrewarm,
  setPanicShortcut: mocks.setPanicShortcut,
  setLastShortcuts: mocks.setLastShortcuts,
  hideMain: mocks.hideMain,
  shortcutInstalled: mocks.shortcutInstalled,
  takeRepairPending: mocks.takeRepairPending,
  repairProtection: mocks.repairProtection,
  setTrayMenuLabels: mocks.setTrayMenuLabels,
  setContentProtection: mocks.setContentProtection,
  setHideFromTaskbar: mocks.setHideFromTaskbar,
  captureAndAnswer: vi.fn(),
  showOverlay: vi.fn(),
  hideOverlay: vi.fn(async () => {}),
  copyText: vi.fn(async () => {}),
  cancelAnswer: vi.fn(async () => {}),
  clearClipboard: vi.fn(async () => {}),
  devEditorRemove: vi.fn(async () => {}),
  publishCueAir: vi.fn(async () => {}),
  quitApp: mocks.quitApp,
  meetingActive: vi.fn(async () => false),
  devTraceSetOptions: mocks.devTraceSetOptions,
  devTraceClear: mocks.devTraceClear,
}))
vi.mock('./trayDisplay', () => ({
  setTrayIdle: mocks.setTrayIdle,
  setTrayError: mocks.setTrayError,
  setTrayVisible: mocks.setTrayVisible,
  setTrayLoading: vi.fn(),
  setTrayAnswer: vi.fn(),
}))

import { runStartup } from './startup'
import { useAnswer } from '../stores/answer'
import { defaults, useSettings } from '../stores/settings'

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllTimers()
  vi.clearAllMocks()
  mocks.listenEvent.mockImplementation(async (_event: string, _cb?: (...args: unknown[]) => void) => () => {})
  useAnswer.setState({ mode: { kind: 'idle' }, running: false, log: [], history: [] })
  useSettings.setState({ display: { tray: true, overlay: false, flash: false, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
})

describe('runStartup shortcut check', () => {
  it('logs the exact hook error when the hook did not install', async () => {
    mocks.shortcutInstalled.mockRejectedValue('shortcut_keyboard_hook')
    await runStartup()
    expect(useAnswer.getState().log[0].code).toBe('shortcut_keyboard_hook')
    expect(mocks.setTrayError).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(3000)
    expect(mocks.setTrayIdle).toHaveBeenCalledTimes(2)
  })

  it('does not log when the hook installed', async () => {
    mocks.shortcutInstalled.mockResolvedValue(undefined)
    await runStartup()
    expect(useAnswer.getState().log).toEqual([])
    expect(mocks.setTrayError).not.toHaveBeenCalled()
    expect(mocks.setShortcut).toHaveBeenCalledWith('Control+Alt+Super', true, 'left')
    expect(mocks.setFreeShortcut).toHaveBeenCalledWith(false, 'right')
    expect(mocks.setMouseTrigger).toHaveBeenCalledWith(useSettings.getState().mouse)
    expect(mocks.setPredictive).toHaveBeenCalledWith(false, false)
    expect(mocks.setOverlayPrewarm).toHaveBeenCalledWith(false)
  })

  it('logs a rejected hook check code', async () => {
    mocks.shortcutInstalled.mockRejectedValue('shortcut_unavailable')
    await runStartup()
    expect(useAnswer.getState().log[0].code).toBe('shortcut_unavailable')
  })

  it('logs but leaves the tray alone when tray display is off', async () => {
    useSettings.setState({ display: { tray: false, overlay: true, flash: false, led: false, brightness: false, flashMs: 800, badgeMs: 8000, textMs: 12000, textPosition: 'bottom-right' } })
    mocks.shortcutInstalled.mockRejectedValue('shortcut_keyboard_hook')
    await runStartup()
    expect(useAnswer.getState().log[0].code).toBe('shortcut_keyboard_hook')
    expect(mocks.setTrayError).not.toHaveBeenCalled()
  })

  it('registers panic first and clears state, history and log on the event', async () => {
    const events: string[] = []
    let panicHandler: ((...args: unknown[]) => void) | undefined
    mocks.listenEvent.mockImplementation(async (event: string, cb?: (...args: unknown[]) => void) => {
      events.push(event)
      if (event === 'panic') panicHandler = cb
      return () => {}
    })
    await runStartup()
    expect(events[0]).toBe('panic')
    expect(mocks.setPanicShortcut).toHaveBeenCalledWith('Control+Alt+Shift+X')
    useAnswer.setState({
      mode: { kind: 'answer', answers: ['B'] },
      history: [{ ts: 1, answers: ['B'] }],
      log: [{ ts: 1, code: 'parse' }],
    })
    panicHandler!()
    expect(useAnswer.getState().mode.kind).toBe('idle')
    expect(useAnswer.getState().history).toEqual([])
    expect(useAnswer.getState().log).toEqual([])
    expect(mocks.hideMain).toHaveBeenCalledTimes(1)
  })
})

describe('runStartup tray menu', () => {
  it('applies six localized labels', async () => {
    useSettings.setState({ language: 'en' })
    await runStartup()
    expect(mocks.setTrayMenuLabels).toHaveBeenCalledWith(
      'Open…',
      'Help',
      'Show',
      'Copy',
      'Clear',
      'Quit',
    )
  })

  it('clears the panic-hidden flag when the main window is shown', async () => {
    let handler: ((...args: unknown[]) => void) | undefined
    mocks.listenEvent.mockImplementation(async (event: string, cb?: (...args: unknown[]) => void) => {
      if (event === 'main-shown') handler = cb
      return () => {}
    })
    await runStartup()
    useAnswer.setState({ panicHidden: true })
    handler!()
    expect(useAnswer.getState().panicHidden).toBe(false)
  })

  it('hides the main window on blur when the setting is on', async () => {
    let handler: ((...args: unknown[]) => void) | undefined
    mocks.listenEvent.mockImplementation(async (event: string, cb?: (...args: unknown[]) => void) => {
      if (event === 'main-blurred') handler = cb
      return () => {}
    })
    useSettings.setState({ stealth: { ...useSettings.getState().stealth, hideOnBlur: true } })
    await runStartup()
    handler!()
    expect(mocks.hideMain).toHaveBeenCalledTimes(1)
  })

  it('keeps the main window on blur when the setting is off', async () => {
    let handler: ((...args: unknown[]) => void) | undefined
    mocks.listenEvent.mockImplementation(async (event: string, cb?: (...args: unknown[]) => void) => {
      if (event === 'main-blurred') handler = cb
      return () => {}
    })
    useSettings.setState({ stealth: { ...useSettings.getState().stealth, hideOnBlur: false } })
    await runStartup()
    handler!()
    expect(mocks.hideMain).not.toHaveBeenCalled()
  })

  it('copies the last answer on copy-last', async () => {
    let copyHandler: ((...args: unknown[]) => void) | undefined
    mocks.listenEvent.mockImplementation(async (event: string, cb?: (...args: unknown[]) => void) => {
      if (event === 'copy-last') copyHandler = cb
      return () => {}
    })
    await runStartup()
    const copyLast = vi.spyOn(useAnswer.getState(), 'copyLast').mockResolvedValue(undefined)
    copyHandler!()
    expect(copyLast).toHaveBeenCalledTimes(1)
  })

  it('clears the current answer on tray-clear', async () => {
    let clearHandler: ((...args: unknown[]) => void) | undefined
    mocks.listenEvent.mockImplementation(async (event: string, cb?: (...args: unknown[]) => void) => {
      if (event === 'tray-clear') clearHandler = cb
      return () => {}
    })
    await runStartup()
    const clearAnswer = vi.spyOn(useAnswer.getState(), 'clearAnswer')
    clearHandler!()
    expect(clearAnswer).toHaveBeenCalledTimes(1)
  })

  it('cleans up and quits on quit-requested', async () => {
    let handler: ((...args: unknown[]) => void) | undefined
    mocks.listenEvent.mockImplementation(async (event: string, cb?: (...args: unknown[]) => void) => {
      if (event === 'quit-requested') handler = cb
      return () => {}
    })
    await runStartup()
    const clear = vi.spyOn(useAnswer.getState(), 'clearForQuit').mockResolvedValue(undefined)
    handler!()
    await Promise.resolve()
    await Promise.resolve()
    expect(clear).toHaveBeenCalledTimes(1)
    expect(mocks.quitApp).toHaveBeenCalledTimes(1)
  })

  it('continues a pending protection repair after startup', async () => {
    mocks.takeRepairPending.mockResolvedValueOnce(true)
    await runStartup()
    expect(mocks.repairProtection).toHaveBeenCalledOnce()
  })
})

describe('developer trace sync', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
    useSettings.setState({ developer: structuredClone(defaults.developer) })
    mocks.devTraceSetOptions.mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('syncs effective options on startup and only on changes', async () => {
    vi.stubGlobal('document', { documentElement: { dataset: { view: 'overlay' } } })
    const dev = {
      ...useSettings.getState().developer,
      enabled: true,
      rawLog: { enabled: true, includeScreenshots: true, maxEntries: 42 },
    }
    useSettings.setState({ developer: dev })
    vi.unstubAllGlobals()
    await runStartup()
    expect(mocks.devTraceSetOptions).toHaveBeenCalledTimes(1)
    expect(mocks.devTraceSetOptions).toHaveBeenCalledWith(true, true, 42)

    mocks.devTraceSetOptions.mockClear()
    useSettings.setState({ language: 'en' })
    expect(mocks.devTraceSetOptions).not.toHaveBeenCalled()

    useSettings.setState({
      developer: { ...dev, rawLog: { ...dev.rawLog, maxEntries: 43 } },
    })
    expect(mocks.devTraceSetOptions).toHaveBeenCalledTimes(1)
    expect(mocks.devTraceSetOptions).toHaveBeenCalledWith(true, true, 43)

    mocks.devTraceSetOptions.mockClear()
    useSettings.setState({
      developer: { ...dev, enabled: false, rawLog: { ...dev.rawLog, maxEntries: 43 } },
    })
    expect(mocks.devTraceSetOptions).toHaveBeenCalledTimes(1)
    expect(mocks.devTraceSetOptions).toHaveBeenCalledWith(false, false, 43)
  })

  it('uses effective flags when developer or rawLog is off', () => {
    const dev = useSettings.getState().developer
    useSettings.setState({
      developer: {
        ...dev,
        enabled: true,
        rawLog: { enabled: false, includeScreenshots: true, maxEntries: 44 },
      },
    })
    expect(mocks.devTraceSetOptions).toHaveBeenLastCalledWith(false, true, 44)
    mocks.devTraceSetOptions.mockClear()
    useSettings.setState({
      developer: {
        ...dev,
        enabled: false,
        rawLog: { enabled: true, includeScreenshots: true, maxEntries: 44 },
      },
    })
    expect(mocks.devTraceSetOptions).toHaveBeenLastCalledWith(false, false, 44)
    mocks.devTraceSetOptions.mockClear()
    useSettings.setState({
      developer: {
        ...dev,
        enabled: false,
        rawLog: { enabled: true, includeScreenshots: false, maxEntries: 44 },
      },
    })
    expect(mocks.devTraceSetOptions).not.toHaveBeenCalled()
  })

  it('skips subscription sync in overlay view', () => {
    vi.stubGlobal('document', { documentElement: { dataset: { view: 'overlay' } } })
    const dev = useSettings.getState().developer
    useSettings.setState({
      developer: {
        ...dev,
        enabled: true,
        rawLog: { enabled: true, includeScreenshots: false, maxEntries: 51 },
      },
    })
    expect(mocks.devTraceSetOptions).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
    useSettings.setState({
      developer: {
        ...dev,
        enabled: true,
        rawLog: { enabled: true, includeScreenshots: false, maxEntries: 52 },
      },
    })
    expect(mocks.devTraceSetOptions).toHaveBeenCalledTimes(1)
    expect(mocks.devTraceSetOptions).toHaveBeenCalledWith(true, false, 52)
  })

  it('ignores trace sync errors', async () => {
    mocks.devTraceSetOptions.mockRejectedValueOnce('config')
    const dev = useSettings.getState().developer
    useSettings.setState({
      developer: {
        ...dev,
        enabled: true,
        rawLog: { enabled: true, includeScreenshots: false, maxEntries: 61 },
      },
    })
    await Promise.resolve()
    expect(useAnswer.getState().log).toEqual([])
  })
})
