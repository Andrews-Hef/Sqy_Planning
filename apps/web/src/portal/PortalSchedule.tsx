import { Card } from '../components/ui/Card'
import { ScheduleCard } from './ScheduleCard'
import { useMySchedule } from './useMySchedule'

export function PortalSchedule() {
  const { upcoming, past } = useMySchedule()
  const pending = upcoming.filter((x) => x.assignment.status === 'pending').length

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Mon planning</h1>
        <p className="mt-1 text-ink-soft">
          {pending > 0 ? `${pending} demande${pending > 1 ? 's' : ''} en attente de votre réponse.` : 'Vous avez répondu à toutes les demandes.'}
        </p>
      </div>

      <section>
        <h2 className="mb-3 font-semibold">À venir</h2>
        <div className="space-y-3">
          {upcoming.map((x) => (
            <ScheduleCard key={x.assignment.id} item={x} />
          ))}
          {upcoming.length === 0 && <Card className="px-4 py-6 text-center text-sm text-ink-soft">Aucun service prévu.</Card>}
        </div>
      </section>

      {past.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Déjà servis</h2>
          <div className="space-y-3 opacity-80">
            {past.slice(0, 6).map((x) => (
              <ScheduleCard key={x.assignment.id} item={x} readOnly />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
