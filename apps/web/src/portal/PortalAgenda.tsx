import { useState } from 'react'
import { Link } from 'react-router-dom'
import { colorOf } from '../app/modules'
import { AccentZone } from '../components/ui/AccentZone'
import { Card, EmptyCard } from '../components/ui/Card'
import { Masked } from '../components/ui/Masked'
import { Tabs } from '../components/ui/Tabs'
import { plural } from '../lib/format'
import { ServicePreferences } from '../modules/services/ServicePreferences'
import { Unavailabilities } from '../modules/services/Unavailabilities'
import { useAppStore } from '../store/useAppStore'
import { useViewing } from '../store/useViewAsStore'
import { AgendaItemCard } from './AgendaItemCard'
import { CalendarSubscriptionCard } from './CalendarSubscriptionCard'
import { MyParts } from './MyParts'
import { OpenPositions } from './OpenPositions'
import { RemindersSection } from './RemindersSection'
import { ScheduleCard } from './ScheduleCard'
import { useMyAgenda } from './useMyAgenda'

const TABS = [
  { id: 'coming', label: 'Ce qui m’attend' },
  { id: 'serving', label: 'Servir' },
] as const

/** Member view: everything I said I would come to, then what concerns serving. */
export function PortalAgenda() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('coming')
  const { toAnswer } = useMyAgenda()
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Mon agenda</h1>
        <p className="mt-1 text-ink-soft" aria-live="polite">
          {toAnswer.length > 0 ? `${plural(toAnswer.length, 'service attend', 'services attendent')} votre réponse.` : 'Mes services, mes inscriptions et mes rencontres de groupe.'}
        </p>
      </div>
      <div>
        <Tabs label="Mon agenda" tabs={TABS} value={tab} onChange={setTab}>
          {tab === 'coming' ? <Coming /> : <Serving />}
        </Tabs>
      </div>
    </div>
  )
}

function Coming() {
  const viewing = useViewing()
  const { items, toAnswer } = useMyAgenda()
  return (
    <div className="space-y-8">
      {toAnswer.length > 0 && (
        <AccentZone color={colorOf('services')}>
          <section>
            <h2 className="mb-3 font-semibold">À vous de répondre</h2>
            <div className="space-y-3">
              {toAnswer.map((x) => (
                <ScheduleCard key={x.assignment.id} item={x} />
              ))}
            </div>
          </section>
        </AccentZone>
      )}

      <AccentZone color={colorOf('services')} className="empty:hidden">
        <MyParts />
      </AccentZone>

      <section>
        <h2 className="mb-3 font-semibold">Prévu</h2>
        <div className="space-y-3">
          {items.map((item) => (
            <AgendaItemCard key={item.id} item={item} />
          ))}
          {items.length === 0 && (
            <EmptyCard>
              Rien de prévu. Ce à quoi vous vous inscrivez apparaîtra ici.{' '}
              <Link to="/portal/news?show=events" className="font-semibold text-(--accent) hover:underline">
                Voir les événements
              </Link>
            </EmptyCard>
          )}
        </div>
      </section>

      {viewing ? (
        <section>
          <h2 className="mb-3 font-semibold">Mes notifications</h2>
          <Card className="p-4">
            <Masked />
          </Card>
        </section>
      ) : (
        <RemindersSection />
      )}

      <section>
        <h2 className="mb-3 font-semibold">Dans l’agenda de mon téléphone</h2>
        {viewing ? (
          <Card className="p-4">
            <Masked />
          </Card>
        ) : (
          <CalendarSubscriptionCard />
        )}
      </section>
    </div>
  )
}

function Serving() {
  const me = useAppStore((s) => s.currentUserId)
  const { declined, served } = useMyAgenda()
  return (
    <AccentZone color={colorOf('services')} className="space-y-8">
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

      {declined.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Services refusés</h2>
          <div className="space-y-3">
            {declined.map((x) => (
              <ScheduleCard key={x.assignment.id} item={x} />
            ))}
          </div>
        </section>
      )}

      {served.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Déjà servis</h2>
          <div className="space-y-3 opacity-80">
            {served.slice(0, 6).map((x) => (
              <ScheduleCard key={x.assignment.id} item={x} readOnly />
            ))}
          </div>
        </section>
      )}
    </AccentZone>
  )
}
