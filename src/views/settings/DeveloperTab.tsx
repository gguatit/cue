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

export default function DeveloperTab() {
  const developer = useSettings((s) => s.developer)
  const setDeveloper = useSettings((s) => s.setDeveloper)
  return <DeveloperPanels developer={developer} onChange={setDeveloper} />
}
