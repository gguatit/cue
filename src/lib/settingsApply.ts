import { applyTrayMenuLabels } from './startup'
import {
  setContentProtection,
  setFreeShortcut,
  setGuard,
  setHideFromTaskbar,
  setLastShortcuts,
  setMouseTrigger,
  setPanicShortcut,
  setShortcut,
} from './tauri'
import { setTrayForMode } from './trayDisplay'
import { useAnswer } from '../stores/answer'
import { useSettings, type Settings } from '../stores/settings'

const PROMPT_KEYS = ['choice', 'choiceHighlight', 'text', 'free', 'paraphrase', 'repair'] as const

function developerBehaviorChanged(current: Settings, next: Settings): boolean {
  const a = current.developer
  const b = next.developer
  if (a.protocolOverride !== b.protocolOverride) return true
  if (a.fallbackProtocolOverride !== b.fallbackProtocolOverride) return true
  if (a.extraInstruction.trim() !== b.extraInstruction.trim()) return true
  return PROMPT_KEYS.some(
    (key) => a.promptOverrides[key].trim() !== b.promptOverrides[key].trim(),
  )
}

export function needsApplyConfirm(current: Settings, next: Settings): boolean {
  return (
    current.provider.preset !== next.provider.preset ||
    current.provider.baseUrl !== next.provider.baseUrl ||
    current.provider.model !== next.provider.model ||
    current.provider.answerType !== next.provider.answerType ||
    current.provider.extraJson !== next.provider.extraJson ||
    current.provider.verifyModel !== next.provider.verifyModel ||
    current.provider.fallbackModel !== next.provider.fallbackModel ||
    current.provider.fallbackProfile.preset !== next.provider.fallbackProfile.preset ||
    current.provider.fallbackProfile.baseUrl !== next.provider.fallbackProfile.baseUrl ||
    current.provider.fallbackProfile.model !== next.provider.fallbackProfile.model ||
    (current.storage.history && !next.storage.history) ||
    current.stealth.guard !== next.stealth.guard ||
    current.stealth.admin !== next.stealth.admin ||
    (current.stealth.contentProtection && !next.stealth.contentProtection) ||
    (current.privacy.localOnly && !next.privacy.localOnly) ||
    (!(current.experimental.enabled && current.experimental.cueAir) &&
      next.experimental.enabled &&
      next.experimental.cueAir) ||
    (!current.developer.enabled && next.developer.enabled) ||
    (!current.developer.rawLog.enabled && next.developer.rawLog.enabled) ||
    (!current.developer.rawLog.includeScreenshots &&
      next.developer.rawLog.includeScreenshots) ||
    developerBehaviorChanged(current, next)
  )
}

export function validateAdminUnchanged(current: Settings, next: Settings): boolean {
  return current.stealth.admin === next.stealth.admin
}

export async function applySettingsPatch(next: Settings): Promise<boolean> {
  const failures = new Set<string>()
  const logError = (code: string) => void useAnswer.getState().logError(code)
  const attempt = async (run: () => Promise<unknown>, code: string) => {
    try {
      await run()
    } catch (error) {
      failures.add(typeof error === 'string' && error ? error : code)
    }
  }
  // Persist the intent first so a failed registration cannot leave the app
  // showing old settings while Windows uses new ones. Startup re-applies.
  useSettings.setState(next)
  await attempt(
    () => setShortcut(next.shortcut.accelerator, next.shortcut.click, next.shortcut.button),
    'shortcut',
  )
  await attempt(() => setFreeShortcut(next.free.enabled, next.free.button), 'shortcut')
  await attempt(() => setMouseTrigger(next.mouse), 'gesture')
  await attempt(() => setPanicShortcut(next.panic.accelerator), 'shortcut')
  await attempt(
    () => setLastShortcuts(next.last.show.accelerator, next.last.copy.accelerator),
    'shortcut',
  )
  await Promise.all([
    attempt(() => setContentProtection(next.stealth.contentProtection), 'stealth'),
    attempt(() => setHideFromTaskbar(next.stealth.skipTaskbar), 'stealth'),
    attempt(() => setGuard(next.stealth.guard), 'guard'),
  ])
  void applyTrayMenuLabels()
  if (!useAnswer.getState().meetingHidden) {
    void setTrayForMode(useAnswer.getState().mode).catch(() => {
      void useAnswer.getState().logError('tray')
    })
  }
  if (failures.size > 0) {
    failures.forEach(logError)
    return false
  }
  return true
}
