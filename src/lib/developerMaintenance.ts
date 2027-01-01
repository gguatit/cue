import { defaults, useSettings } from '../stores/settings'

export { resetSettingsToDefaults } from './developerSettings'

export function resetDeveloperSettings(): void {
  useSettings.getState().setDeveloper(structuredClone(defaults.developer))
}
