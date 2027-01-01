import { useEffect } from 'react'
import { WarningCallout } from '../../components/WarningCallout'
import { useT } from '../../i18n'
import { clearUndo } from '../../lib/externalEditor'
import { devEditorRemove, isTauri } from '../../lib/tauri'
import { useSettings, type DeveloperSettings } from '../../stores/settings'
import { DeveloperGate } from './developer/DeveloperGate'
import DiagnosticsSection from './developer/DiagnosticsSection'
import MaintenanceSection from './developer/MaintenanceSection'
import PromptProtocolSection from './developer/PromptProtocolSection'
import RequestJsonSection from './developer/RequestJsonSection'
import RequestPreviewSection from './developer/RequestPreviewSection'
import SettingsJsonSection from './developer/SettingsJsonSection'
import TraceViewer from './developer/TraceViewer'

export function DeveloperPanels({
  developer,
  onChange,
}: {
  developer: DeveloperSettings
  onChange: (patch: Partial<DeveloperSettings>) => void
}) {
  return (
    <div className="space-y-4">
      <DeveloperGate developer={developer} onChange={onChange} />
      {developer.enabled && (
        <>
          <SettingsJsonSection />
          <RequestJsonSection />
          <PromptProtocolSection />
          <RequestPreviewSection />
          <TraceViewer />
          <DiagnosticsSection />
          <MaintenanceSection />
        </>
      )}
    </div>
  )
}

export function DeveloperTabView({
  developer,
  onChange,
  tauri = isTauri(),
}: {
  developer: DeveloperSettings
  onChange: (patch: Partial<DeveloperSettings>) => void
  tauri?: boolean
}) {
  const t = useT()
  if (!tauri) {
    return (
      <div className="space-y-4">
        <DeveloperGate developer={developer} onChange={onChange} />
        <WarningCallout tone="info" title={t('Run this in the Cue app', 'Cue 앱에서 실행하세요')}>
          {t(
            'Developer tools are available only in the Cue desktop app.',
            '개발자 도구는 Cue 데스크톱 앱에서만 사용할 수 있습니다.',
          )}
        </WarningCallout>
      </div>
    )
  }
  return <DeveloperPanels developer={developer} onChange={onChange} />
}

export default function DeveloperTab() {
  const developer = useSettings((s) => s.developer)
  const setDeveloper = useSettings((s) => s.setDeveloper)
  useEffect(() => {
    if (developer.enabled) return
    clearUndo()
    if (isTauri()) void devEditorRemove().catch(() => {})
  }, [developer.enabled])
  return <DeveloperTabView developer={developer} onChange={setDeveloper} />
}
