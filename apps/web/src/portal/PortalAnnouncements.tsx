import type { Announcement } from '@rassemble/shared'
import { CheckCircle2, Megaphone, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../components/ui/Button'
import { Card, EmptyCard } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'
import { todayIn } from '../lib/churchTime'
import { formatRelative } from '../lib/format'
import { AnnouncementCard } from '../modules/announcements/AnnouncementCard'
import { AnnouncementForm } from '../modules/announcements/AnnouncementForm'
import { isShownOn } from '../modules/announcements/announcementUtils'
import { useAppStore } from '../store/useAppStore'

/** Member view: propose an announcement, follow my requests, read what is announced now. */
export function PortalAnnouncements() {
  const announcements = useAppStore((s) => s.announcements)
  const me = useAppStore((s) => s.currentUserId)
  const proposeAnnouncement = useAppStore((s) => s.proposeAnnouncement)
  const [proposing, setProposing] = useState(false)
  const [sent, setSent] = useState(false)

  const today = todayIn(useAppStore((s) => s.timeZone))
  const mine = announcements.filter((a) => a.authorId === me).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  const current = announcements.filter((a) => isShownOn(a, today))

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Annonces</h1>
          <p className="mt-1 text-ink-soft">Proposez une annonce : les responsables la relisent avant de la diffuser.</p>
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

      <section>
        <h2 className="mb-3 font-semibold">Mes demandes</h2>
        {mine.length === 0 ? (
          <EmptyCard>Vous n’avez encore proposé aucune annonce.</EmptyCard>
        ) : (
          <div className="space-y-3">
            {mine.map((a) => (
              <MyRequest key={a.id} announcement={a} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-semibold">En ce moment</h2>
        {current.length === 0 ? (
          <EmptyCard>Aucune annonce pour le moment.</EmptyCard>
        ) : (
          <div className="space-y-3">
            {current.map((a) => (
              <AnnouncementCard key={a.id} announcement={a} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function MyRequest({ announcement: a }: { announcement: Announcement }) {
  const updateAnnouncement = useAppStore((s) => s.updateAnnouncement)
  const removeAnnouncement = useAppStore((s) => s.removeAnnouncement)
  const [editing, setEditing] = useState(false)
  const pending = a.status === 'pending'

  return (
    <AnnouncementCard announcement={a} showStatus showChannels meta={a.createdAt && <span>Envoyée {formatRelative(a.createdAt)}</span>}>
      {pending ? (
        <>
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            <Pencil className="size-4" /> Modifier
          </Button>
          <Button size="sm" variant="danger" onClick={() => confirm(`Retirer votre demande « ${a.title} » ?`) && removeAnnouncement(a.id)}>
            <Trash2 className="size-4" /> Retirer
          </Button>
          <span className="text-xs text-ink-soft">Modifiable tant qu’elle n’est pas traitée.</span>
        </>
      ) : (
        <span className="text-xs text-ink-soft">Demande traitée : elle ne peut plus être modifiée.</span>
      )}
      <Modal open={editing} onClose={() => setEditing(false)} title="Modifier ma demande" size="lg">
        <AnnouncementForm
          announcement={a}
          member
          submitLabel="Enregistrer"
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            await updateAnnouncement(a.id, input)
            setEditing(false)
          }}
        />
      </Modal>
    </AnnouncementCard>
  )
}
