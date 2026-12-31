import {
  devTraceSetOptions,
  hideMain,
  isTauri,
  listenEvent,
  setContentProtection,
  setCueAir,
  setFreeShortcut,
  setGuard,
  setHideFromTaskbar,
  setLastShortcuts,
  setMouseTrigger,
  setOverlayPrewarm,
  setPanicShortcut,
  setPredictive,
  setShortcut,
  setTrayMenuLabels,
  quitApp,
  repairProtection,
  shortcutInstalled,
  takeRepairPending,
} from './tauri'
import { trayMenuLabels } from '../i18n'
import { setTrayIdle } from './trayDisplay'
import { isBlurGuarded } from './blurGuard'
import { useAnswer } from '../stores/answer'
import { useSettings } from '../stores/settings'
import { useUi } from '../stores/ui'

export async function applyTrayMenuLabels(): Promise<void> {
  const l = trayMenuLabels()
  await setTrayMenuLabels(l.open, l.help, l.last, l.copy, l.clear, l.quit).catch(() => {})
}

function wantsOverlayPrewarm(s: ReturnType<typeof useSettings.getState>): boolean {
  return s.display.overlay || s.display.flash || s.provider.answerType === 'text' || s.free.enabled
}

const errorCode = (error: unknown, fallback: string) =>
  typeof error === 'string' && error ? error : fallback

type TraceSync = [boolean, boolean, number]

function effectiveDevTrace(s: ReturnType<typeof useSettings.getState>): TraceSync {
  return [
    s.developer.enabled && s.developer.rawLog.enabled,
    s.developer.enabled && s.developer.rawLog.includeScreenshots,
    s.developer.rawLog.maxEntries,
  ]
}

let syncedDevTrace: TraceSync | null = null

function syncDevTrace(s: ReturnType<typeof useSettings.getState>): void {
  const next = effectiveDevTrace(s)
  if (
    syncedDevTrace &&
    syncedDevTrace[0] === next[0] &&
    syncedDevTrace[1] === next[1] &&
    syncedDevTrace[2] === next[2]
  ) {
    return
  }
  syncedDevTrace = next
  void devTraceSetOptions(next[0], next[1], next[2]).catch(() => {})
}

function inOverlayView(): boolean {
  return typeof document !== 'undefined' && document.documentElement?.dataset.view === 'overlay'
}

export async function runStartup(): Promise<void> {
  if (!isTauri()) return
  // Listeners first: a later settings failure must not leave the hotkey dead.
  await listenEvent('panic', () => {
    useAnswer.getState().panicClear()
    void hideMain().catch(() => {})
  }).catch(() => {})
  await Promise.all([
    listenEvent<{ sample: boolean; mode?: 'exam' | 'free' }>('trigger-answer', (e) => {
      void useAnswer.getState().run(e.payload.sample, e.payload.mode)
    }).catch(() => {}),
    listenEvent('show-last', () => {
      void useAnswer.getState().showLast()
    }).catch(() => {}),
    listenEvent('copy-last', () => {
      void useAnswer.getState().copyLast()
    }).catch(() => {}),
    listenEvent('tray-clear', () => {
      useAnswer.getState().clearAnswer()
    }).catch(() => {}),
    listenEvent('open-help', () => {
      useUi.getState().setTab('info')
    }).catch(() => {}),
    listenEvent('main-shown', () => {
      useAnswer.setState({ panicHidden: false })
    }).catch(() => {}),
    listenEvent('main-blurred', () => {
      if (isBlurGuarded() || !useSettings.getState().stealth.hideOnBlur) return
      void hideMain().catch(() => {})
    }).catch(() => {}),
    listenEvent('quit-requested', () => {
      void useAnswer
        .getState()
        .clearForQuit()
        .catch(() => {})
        .then(() => quitApp().catch(() => {}))
    }).catch(() => {}),
  ])

  const s = useSettings.getState()
  syncDevTrace(s)
  const peripheral = (async () => {
    await applyTrayMenuLabels()
    await setTrayIdle().catch(() => useAnswer.getState().logError('tray'))
    await setContentProtection(s.stealth.contentProtection).catch(() =>
      useAnswer.getState().logError('stealth'),
    )
    await setHideFromTaskbar(s.stealth.skipTaskbar).catch(() =>
      useAnswer.getState().logError('stealth'),
    )
    if (s.stealth.guard) {
      // Guard repair spawns `sc`/`schtasks`; let the window paint first.
      setTimeout(() => {
        void setGuard(true).catch(() => useAnswer.getState().logError('guard'))
      }, 2000)
    }
  })()
  // Shortcut registration stays ordered: each call validates against the others.
  await setShortcut(s.shortcut.accelerator, s.shortcut.click, s.shortcut.button).catch((error) =>
    useAnswer.getState().logError(errorCode(error, 'shortcut')),
  )
  await setFreeShortcut(s.free.enabled, s.free.button).catch((error) =>
    useAnswer.getState().logError(errorCode(error, 'shortcut')),
  )
  await setMouseTrigger(s.mouse).catch((error) =>
    useAnswer.getState().logError(errorCode(error, 'gesture')),
  )
  await setPredictive(
    s.experimental.enabled && s.experimental.predictive,
    s.privacy.crop,
  ).catch((error) => useAnswer.getState().logError(errorCode(error, 'gesture')))
  await setCueAir(s.experimental.enabled && s.experimental.cueAir).catch((error) =>
    useAnswer.getState().logError(errorCode(error, 'air')),
  )
  await setOverlayPrewarm(wantsOverlayPrewarm(s)).catch((error) =>
    useAnswer.getState().logError(errorCode(error, 'shortcut')),
  )
  await setPanicShortcut(s.panic.accelerator).catch((error) =>
    useAnswer.getState().logError(errorCode(error, 'shortcut')),
  )
  await setLastShortcuts(s.last.show.accelerator, s.last.copy.accelerator).catch((error) =>
    useAnswer.getState().logError(errorCode(error, 'shortcut')),
  )
  await peripheral
  await shortcutInstalled().catch((error) =>
    useAnswer.getState().logError(errorCode(error, 'shortcut')),
  )
  if (await takeRepairPending().catch(() => false)) {
    await repairProtection().catch(() => useAnswer.getState().logError('guard'))
  }
}

useSettings.subscribe((state, prev) => {
  if (!isTauri()) return
  if (!inOverlayView()) syncDevTrace(state)
  const next = wantsOverlayPrewarm(state)
  if (next !== wantsOverlayPrewarm(prev)) {
    void setOverlayPrewarm(next).catch(() => {})
  }
  const predictive = state.experimental.enabled && state.experimental.predictive
  const prevPredictive = prev.experimental.enabled && prev.experimental.predictive
  const cropChanged = predictive && state.privacy.crop !== prev.privacy.crop
  if (predictive !== prevPredictive || cropChanged) {
    void setPredictive(predictive, state.privacy.crop).catch(() => {})
  }
  const cueAir = state.experimental.enabled && state.experimental.cueAir
  const prevCueAir = prev.experimental.enabled && prev.experimental.cueAir
  if (cueAir !== prevCueAir) void setCueAir(cueAir).catch(() => {})
})
