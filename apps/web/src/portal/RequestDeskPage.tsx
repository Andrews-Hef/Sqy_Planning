import { RequestsGate } from '../components/requests/RequestsGate'
import { Card } from '../components/ui/Card'
import { Masked } from '../components/ui/Masked'
import { useViewing } from '../store/useViewAsStore'
import { PortalRequests } from './requests/PortalRequests'

export function RequestDeskPage() {
  const viewing = useViewing()
  if (viewing) {
    return (
      <div className="space-y-5">
        <h1 className="text-3xl font-bold tracking-tight">Demandes</h1>
        <Card className="p-5">
          <Masked />
        </Card>
      </div>
    )
  }
  return <RequestsGate page="desk"><PortalRequests /></RequestsGate>
}
