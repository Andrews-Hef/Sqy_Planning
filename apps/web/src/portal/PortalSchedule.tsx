import { Card, EmptyCard } from '../components/ui/Card'
import { plural } from '../lib/format'
import { ServicePreferences } from '../modules/services/ServicePreferences'
import { Unavailabilities } from '../modules/services/Unavailabilities'
import { useAppStore } from '../store/useAppStore'
import { MyParts } from './MyParts'
import { RemindersSection } from './RemindersSection'
import { CalendarSubscriptionCard } from './CalendarSubscriptionCard'
import { OpenPositions } from './OpenPositions'
import { ScheduleCard } from './ScheduleCard'
import { useMySchedule } from './useMySchedule'

export function PortalSchedule() {
  const { upcoming, past } = useMySchedule()
  const pending = upcoming.filter((x) => x.assignment.status === 'pending').length
  const me = useAppStore((s) => s.currentUserId)

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Mon planning</h1>
        <p className="mt-1 text-ink-soft">
          {pending > 0 ? `${plural(pending, 'demande')} en attente de votre réponse.` : 'Vous avez répondu à toutes les demandes.'}
        </p>
      </div>

      <section>
        <h2 className="mb-3 font-semibold">À venir</h2>
        <div className="space-y-3">
          {upcoming.map((x) => (
            <ScheduleCard key={x.assignment.id} item={x} />
          ))}
          {upcoming.length === 0 && <EmptyCard>Aucun service prévu.</EmptyCard>}
        </div>
      </section>

      <MyParts />

      <section>
        <h2 className="mb-3 font-semibold">Postes ouverts dans mes équipes</h2>
        <OpenPositions />
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Mes indisponibilités</h2>
        <Card className="p-4">
          <Unavailabilities personId={me} intro="Indiquez les jours où vous ne pouvez pas servir : les responsables le verront au moment de faire le planning." />
        </Card>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Mes préférences</h2>
        <Card className="p-4">
          <ServicePreferences personId={me} intro="Facultatif. Seuls vous, les administrateurs et les responsables du planning voient ces préférences, prises en compte quand un culte propose des bénévoles." />
        </Card>
      </section>

      <RemindersSection />

      <section>
        <h2 className="mb-3 font-semibold">Mon agenda externe</h2>
        <CalendarSubscriptionCard />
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
