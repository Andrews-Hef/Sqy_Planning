import { Flag } from 'lucide-react'
import { ButtonLink } from '../../../components/ui/Button'
import { Card, CardHeader } from '../../../components/ui/Card'
import { plural } from '../../../lib/format'
import { useAppStore } from '../../../store/useAppStore'

/** The way to the reported messages. */
export function PrivateReportsCard() {
  const waiting = useAppStore((s) => s.privateReports)
  return (
    <Card>
      <CardHeader title="Messages signalés" subtitle="Les messages privés qu’une personne a choisi de montrer aux administrateurs. Les autres ne se lisent nulle part." />
      <div className="p-5">
        <ButtonLink to="/settings/reports" variant="secondary">
          <Flag className="size-4" aria-hidden /> {waiting ? `Voir ${plural(waiting, 'signalement', 'signalements')} à traiter` : 'Voir les signalements'}
        </ButtonLink>
      </div>
    </Card>
  )
}
