import type { Announcement } from '@rassemble/shared'
import { Check, Copy, Download, Megaphone, Pencil, Plus, Projector, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { RefuseModal } from '../../components/requests/RefuseModal'
import { RequestAuthor } from '../../components/requests/RequestAuthor'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { Tabs, type TabItem } from '../../components/ui/Tabs'
import { todayIn } from '../../lib/churchTime'
import { downloadBlob } from '../../lib/download'
import { plural } from '../../lib/format'
import { useHistory, type History } from '../../lib/useHistory'
import { useAppStore } from '../../store/useAppStore'
import { AnnouncementCard } from './AnnouncementCard'
import { AnnouncementForm, EditAnnouncementForm } from './AnnouncementForm'
import { announcementText, projectionText } from './announcementUtils'

type Tab = 'pending' | 'current' | 'past' | 'rejected'

/** Admin: requests to review first, then accepted and refused announcements. */
export function AnnouncementsPage() {
  const announcements = useAppStore((s) => s.announcements)
  // Without it, the past and refused ones are only the recent ones.
  const history = useHistory('announcements')
  const addAnnouncement = useAppStore((s) => s.addAnnouncement)
  const timeZone = useAppStore((s) => s.timeZone)
  const [tab, setTab] = useState<Tab>('pending')
  const [creating, setCreating] = useState(false)
  /** Here and not in its card: when somebody accepts it meanwhile, the card changes tab but the form stays. */
  const [editing, setEditing] = useState<Announcement | null>(null)
  /** Also here, with the announcement as it was read. Kept once closed: the reason typed is still there after reading it again. */
  const [refusal, setRefusal] = useState<{ read: Announcement; open: boolean } | null>(null)
  const rejectAnnouncement = useAppStore((s) => s.rejectAnnouncement)
  const [preparingProjection, setPreparingProjection] = useState(false)

  const lists = useMemo(() => {
    const today = todayIn(timeZone)
    const byStart = (a: Announcement, b: Announcement) => a.startDate.localeCompare(b.startDate)
    const accepted = announcements.filter((a) => a.status === 'accepted')
    return {
      pending: announcements.filter((a) => a.status === 'pending').sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')),
      current: accepted.filter((a) => a.endDate >= today).sort(byStart),
      past: accepted.filter((a) => a.endDate < today).sort((a, b) => b.endDate.localeCompare(a.endDate)),
      rejected: announcements.filter((a) => a.status === 'rejected').sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
    }
  }, [announcements, timeZone])

  const tabs: TabItem<Tab>[] = [
    { id: 'pending', label: 'À traiter', count: lists.pending.length, urgent: lists.pending.length > 0 },
    { id: 'current', label: 'En cours et à venir', count: lists.current.length },
    { id: 'past', label: 'Passées', count: history.ready ? lists.past.length : undefined },
    { id: 'rejected', label: 'Refusées', count: history.ready ? lists.rejected.length : undefined },
  ]
  const list = lists[tab]

  return (
    <>
      <PageHeader
        title="Annonces"
        subtitle={
          lists.pending.length > 0
            ? `${plural(lists.pending.length, 'demande')} à traiter`
            : 'Aucune demande en attente'
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setPreparingProjection(true)}>
              <Projector className="size-4" /> Préparer la projection
            </Button>
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" /> Nouvelle annonce
            </Button>
          </div>
        }
      />

      <Tabs label="Annonces" tabs={tabs} value={tab} onChange={setTab}>
        {!history.ready && (tab === 'past' || tab === 'rejected') ? (
          <Card>
            <HistoryPending error={history.error} retry={history.retry} />
          </Card>
        ) : list.length === 0 ? (
          <Card>
            <EmptyState icon={<Megaphone className="size-6" />} title={tab === 'pending' ? 'Tout est traité' : 'Aucune annonce ici'}>
              {tab === 'pending' && 'Les demandes envoyées depuis le portail apparaîtront ici.'}
            </EmptyState>
          </Card>
        ) : (
          <div className="space-y-3">
            <h2 className="sr-only">{tabs.find((t) => t.id === tab)?.label}</h2>
            {list.map((a) => (
              <AdminAnnouncement key={a.id} announcement={a} onEdit={() => setEditing(a)} onRefuse={() => setRefusal({ read: a, open: true })} />
            ))}
          </div>
        )}
      </Tabs>

      <Modal open={creating} onClose={() => setCreating(false)} title="Nouvelle annonce (acceptée)" size="lg">
        <AnnouncementForm
          submitLabel="Publier l’annonce"
          onCancel={() => setCreating(false)}
          onSubmit={async (input, id) => {
            await addAnnouncement(input, id)
            setCreating(false)
            setTab('current')
          }}
        />
      </Modal>
      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Corriger l’annonce" size="lg">
        {editing && <EditAnnouncementForm announcement={editing} onDone={() => setEditing(null)} />}
      </Modal>
      {refusal && (
        <RefuseModal
          key={refusal.read.id}
          open={refusal.open}
          title={refusal.read.title}
          onClose={() => setRefusal({ ...refusal, open: false })}
          onRefuse={(reason) => rejectAnnouncement(refusal.read, reason)}
        />
      )}
      {preparingProjection && (
        <ProjectionModal announcements={announcements} history={history} timeZone={timeZone} onClose={() => setPreparingProjection(false)} />
      )}
    </>
  )
}

function ProjectionModal({ announcements, history, timeZone, onClose }: { announcements: Announcement[]; history: History; timeZone: string; onClose: () => void }) {
  const [day, setDay] = useState(() => todayIn(timeZone))
  /** The announcements of a past day may not all be here yet. */
  const pending = !history.ready && !!day && day < todayIn(timeZone)
  const text = pending ? '' : projectionText(announcements, day)

  const download = () => {
    downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), `annonces-${day}.txt`)
  }

  return (
    <Modal open onClose={onClose} title="Préparer la projection" size="lg">
      <div className="space-y-4">
        <Field label="Date du culte">
          <Input type="date" autoFocus required value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <p className="text-sm text-ink-soft">
          Seules les annonces acceptées pour ce culte sont incluses. Les champs Contact et Lien sont masqués. Vérifiez le texte avant de le projeter.
        </p>
        {pending ? (
          <HistoryPending error={history.error} retry={history.retry} />
        ) : text ? (
          <Field label="Aperçu du texte à projeter">
            <Textarea value={text} readOnly rows={12} />
          </Field>
        ) : (
          <p role="status" className="rounded-lg border border-line p-4 text-sm text-ink-soft">
            {day ? 'Aucune annonce à projeter à cette date.' : 'Sélectionnez la date du culte.'}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <CopyButton key={day} text={text} label="Copier le texte" disabled={!text} />
          <Button size="sm" disabled={!text} onClick={download}>
            <Download className="size-4" /> Télécharger (.txt)
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function AdminAnnouncement({ announcement: a, onEdit, onRefuse }: { announcement: Announcement; onEdit: () => void; onRefuse: () => void }) {
  const acceptAnnouncement = useAppStore((s) => s.acceptAnnouncement)
  const removeAnnouncement = useAppStore((s) => s.removeAnnouncement)

  return (
    <AnnouncementCard
      announcement={a}
      showStatus
      showChannels
      meta={<RequestAuthor request={a} />}
    >
      {a.status !== 'accepted' && (
        <Button size="sm" aria-label={`Accepter « ${a.title} »`} onClick={() => acceptAnnouncement(a)}>
          <Check className="size-4" /> Accepter
        </Button>
      )}
      {a.status !== 'rejected' && (
        <Button size="sm" variant="secondary" aria-label={`Refuser « ${a.title} »`} onClick={onRefuse}>
          <X className="size-4" /> Refuser
        </Button>
      )}
      <Button size="sm" variant="secondary" aria-label={`Corriger « ${a.title} »`} onClick={onEdit}>
        <Pencil className="size-4" /> Corriger
      </Button>
      <CopyButton text={announcementText(a, 'culte')} label="Copier pour le culte" about={a.title} />
      <CopyButton text={announcementText(a, 'site')} label="Copier pour le site" about={a.title} />
      <Button
        size="sm"
        variant="ghost"
        className="ml-auto"
        aria-label={`Supprimer « ${a.title} »`}
        onClick={() => confirm(`Supprimer définitivement « ${a.title} » ?`) && removeAnnouncement(a.id)}
      >
        <Trash2 className="size-4" />
      </Button>
    </AnnouncementCard>
  )
}

/** Clipboard API when allowed, else the older selection copy (plain HTTP, embedded views). */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const active = document.activeElement
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    const container = active?.closest('[role=dialog]') ?? document.body
    container.appendChild(area)
    try {
      area.select()
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      area.remove()
      if (active instanceof HTMLElement) active.focus({ preventScroll: true })
    }
  }
}

/** `about`: what is copied, for a screen reader, when several buttons share a label. */
function CopyButton({ text, label, about, disabled }: { text: string; label: string; about?: string; disabled?: boolean }) {
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle')
  const copy = async () => {
    setState((await copyText(text)) ? 'done' : 'error')
    setTimeout(() => setState('idle'), 2000)
  }
  const shown = state === 'done' ? 'Copié' : state === 'error' ? 'Copie impossible' : label
  return (
    <Button size="sm" variant="secondary" onClick={copy} aria-live="polite" aria-label={about && `${shown} : ${about}`} disabled={disabled}>
      {state === 'done' ? <Check className="size-4" /> : <Copy className="size-4" />}
      {shown}
    </Button>
  )
}
