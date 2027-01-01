import type { Announcement } from '@rassemble/shared'
import { CheckCircle2, Megaphone, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../components/ui/Button'
import { Card, EmptyCard } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'
import { todayIn } from '../lib/churchTime'
import { formatDayMonth, formatRelative } from '../lib/format'
import { AnnouncementCard } from '../modules/announcements/AnnouncementCard'
import { AnnouncementForm, EditAnnouncementForm } from '../modules/announcements/AnnouncementForm'
import { announcementsByPhase } from '../modules/announcements/announcementUtils'
import { useAppStore } from '../store/useAppStore'
import { PastAnnouncements } from './PastAnnouncements'
import { RemindersSection } from './RemindersSection'

/** Member view: what is announced now and to come, what is over on demand; propose an announcement, follow my requests. */
export function PortalAnnouncements() {
  const announcements = useAppStore((s) => s.announcements)
  const me = useAppStore((s) => s.currentUserId)
  const proposeAnnouncement = useAppStore((s) => s.proposeAnnouncement)
  const [proposing, setProposing] = useState(false)
  const [sent, setSent] = useState(false)
  const [showPast, setShowPast] = useState(false)

  const today = todayIn(useAppStore((s) => s.timeZone))
  const mine = announcements.filter((a) => a.authorId === me).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  const { current, upcoming } = announcementsByPhase(announcements, today)

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Annonces</h1>
          <p className="mt-1 text-ink-soft">Ce qui se passe et ce qui arrive. Vous pouvez aussi proposer une annonce : les responsables la relisent.</p>
        </div>
        {!proposing && (
          <Button
            onClick={() => {
              setProposing(true)
              setSent(false)
            }}
          >
            <Megaphone className="size-4" /> Proposer une annonce
          </Button>
        )}
      </div>

      {sent && (
        <Card className="flex items-center gap-2 border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800" role="status">
          <CheckCircle2 className="size-4 shrink-0" /> Demande envoyée. Vous verrez ici quand elle sera traitée.
        </Card>
      )}

      {proposing && (
        <Card className="p-4">
          <h2 className="mb-3 font-semibold">Nouvelle demande</h2>
          <AnnouncementForm
            member
            submitLabel="Envoyer la demande"
            onCancel={() => setProposing(false)}
            onSubmit={async (input, id) => {
              await proposeAnnouncement(input, id)
              setProposing(false)
              setSent(true)
            }}
          />
        </Card>
      )}

      <AnnouncementList title="En ce moment" announcements={current} empty="Aucune annonce en ce moment." />
      <AnnouncementList title="À venir" announcements={upcoming} empty="Rien d’annoncé pour la suite." upcoming />

      <RemindersSection />

      {mine.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Mes demandes</h2>
          <div className="space-y-3">
            {mine.map((a) => (
              <MyRequest key={a.id} announcement={a} />
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Passées</h2>
          <Button variant="secondary" size="sm" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
            {showPast ? 'Masquer les annonces passées' : 'Voir les annonces passées'}
          </Button>
        </div>
        {showPast && <PastAnnouncements today={today} />}
      </section>
    </div>
  )
}

function AnnouncementList({ title, announcements, empty, upcoming }: { title: string; announcements: Announcement[]; empty: string; upcoming?: boolean }) {
  return (
    <section>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {announcements.length === 0 ? (
        <EmptyCard>{empty}</EmptyCard>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <AnnouncementCard key={a.id} announcement={a} showNews meta={upcoming && !a.eventDate && <span>À partir du {formatDayMonth(a.startDate)}</span>} />
          ))}
        </div>
      )}
    </section>
  )
}

function MyRequest({ announcement: a }: { announcement: Announcement }) {
  const removeAnnouncement = useAppStore((s) => s.removeAnnouncement)
  const [editing, setEditing] = useState(false)
  const pending = a.status === 'pending'

  return (
    <AnnouncementCard announcement={a} showStatus showChannels meta={a.createdAt && <span>Envoyée {formatRelative(a.createdAt)}</span>}>
      {pending ? (
        <>
          <Button size="sm" variant="secondary" aria-label={`Modifier « ${a.title} »`} onClick={() => setEditing(true)}>
            <Pencil className="size-4" /> Modifier
          </Button>
          <Button size="sm" variant="danger" aria-label={`Retirer « ${a.title} »`} onClick={() => confirm(`Retirer votre demande « ${a.title} » ?`) && removeAnnouncement(a.id)}>
            <Trash2 className="size-4" /> Retirer
          </Button>
          <span className="text-xs text-ink-soft">Modifiable tant qu’elle n’est pas traitée.</span>
        </>
      ) : (
        <span className="text-xs text-ink-soft">Demande traitée : elle ne peut plus être modifiée.</span>
      )}
      <Modal open={editing} onClose={() => setEditing(false)} title="Modifier ma demande" size="lg">
        <EditAnnouncementForm announcement={a} member onDone={() => setEditing(false)} />
      </Modal>
    </AnnouncementCard>
  )
}
