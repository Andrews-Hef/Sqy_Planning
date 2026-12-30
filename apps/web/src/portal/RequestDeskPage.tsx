import { RequestsGate } from '../components/requests/RequestsGate'
import { PortalRequests } from './requests/PortalRequests'

export function RequestDeskPage() {
  return <RequestsGate page="desk"><PortalRequests /></RequestsGate>
}
