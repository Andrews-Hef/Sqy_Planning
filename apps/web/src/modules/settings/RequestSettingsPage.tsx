import { RequestsGate } from '../../components/requests/RequestsGate'
import { useAppStore } from '../../store/useAppStore'
import { RequestSettingsEditor } from './requests/RequestSettingsEditor'

export function RequestSettingsPage() {
  const settings = useAppStore((s) => s.requestSettings)
  return <RequestsGate page="settings">{settings && <RequestSettingsEditor settings={settings} />}</RequestsGate>
}
