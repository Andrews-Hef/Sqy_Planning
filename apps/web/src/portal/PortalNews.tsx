import { CheckCircle2, Plus } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Card, EmptyCard } from '../components/ui/Card'
import { Tabs } from '../components/ui/Tabs'
import { todayIn } from '../lib/churchTime'
import { useAppStore } from '../store/useAppStore'
import { MyProposals } from './MyProposals'
import { isAbout, NEWS_TOPICS, newsItems } from './news'
import { NewsItemCard } from './NewsItemCard'
import { NextServices } from './NextServices'
import { PastAnnouncements } from './PastAnnouncements'
import { ProposeModal } from './ProposeModal'

const AT_ONCE = 10

const EMPTY = {
  events: 'Aucun événement à venir.',
  infos: 'Aucune information en ce moment.',
  prayer: 'Aucun sujet de prière en ce moment.',
}

/** Member view: everything the church announces, events included, in one place. What I signed up for is in my agenda. */
export function PortalNews() {
  const announcements = useAppStore((s) => s.announcements)
  const events = useAppStore((s) => s.events)
  const timeZone = useAppStore((s) => s.timeZone)
  const [params, setParams] = useSearchParams()
  const topic = NEWS_TOPICS.find((t) => t.id === params.get('show'))?.id ?? 'all'
  const [proposing, setProposing] = useState(false)
  const [sent, setSent] = useState(false)
  const [showPast, setShowPast] = useState(false)
  const [shown, setShown] = useState(AT_ONCE)

  const today = todayIn(timeZone)
  const news = newsItems(announcements, events, timeZone)
  const infos = news.infos.filter((n) => isAbout(topic, n))
  const dated = news.dated.filter((n) => isAbout(topic, n))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Actualités</h1>
          <p className="mt-1 text-ink-soft">Les événements et les nouvelles de l’église.</p>
        </div>
        <Button
          onClick={() => {
            setProposing(true)
            setSent(false)
          }}
        >
          <Plus className="size-4" /> Proposer
        </Button>
      </div>

      {sent && (
        <Card className="flex items-center gap-2 border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800" role="status">
          <CheckCircle2 className="size-4 shrink-0" /> Demande envoyée. Vous verrez la réponse dans « Mes propositions », plus bas.
        </Card>
      )}
      {proposing && (
        <ProposeModal
          onClose={() => setProposing(false)}
          onSent={() => {
            setProposing(false)
            setSent(true)
          }}
        />
      )}

      <div>
        <Tabs
          label="Actualités"
          tabs={NEWS_TOPICS}
          value={topic}
          onChange={(id) => {
            setParams(id === 'all' ? {} : { show: id }, { replace: true })
            setShown(AT_ONCE)
          }}
        >
          <div className="space-y-8">
            {infos.length > 0 && (
              <section>
                <h2 className="mb-3 font-semibold">À savoir</h2>
                <div className="space-y-3">
                  {infos.map((n) => (
                    <NewsItemCard key={n.id} item={n} today={today} />
                  ))}
                </div>
              </section>
            )}
            {(dated.length > 0 || topic === 'all' || topic === 'events') && (
              <section>
                <h2 className="mb-3 font-semibold">À venir</h2>
                <div className="space-y-3">
                  {topic !== 'prayer' && <NextServices />}
                  {dated.slice(0, shown).map((n) => (
                    <NewsItemCard key={n.id} item={n} today={today} />
                  ))}
                  {dated.length > shown && (
                    <Button variant="secondary" size="sm" onClick={() => setShown((n) => n + AT_ONCE)}>
                      En afficher plus
                    </Button>
                  )}
                  {dated.length === 0 && <EmptyCard>{EMPTY.events}</EmptyCard>}
                </div>
              </section>
            )}
            {infos.length + dated.length === 0 && (topic === 'infos' || topic === 'prayer') && <EmptyCard>{EMPTY[topic]}</EmptyCard>}
          </div>
        </Tabs>
      </div>

      <MyProposals />

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Annonces passées</h2>
          <Button variant="secondary" size="sm" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
            {showPast ? 'Masquer' : 'Voir'}
            <span className="sr-only"> les annonces passées</span>
          </Button>
        </div>
        {showPast && <PastAnnouncements today={today} />}
      </section>
    </div>
  )
}
