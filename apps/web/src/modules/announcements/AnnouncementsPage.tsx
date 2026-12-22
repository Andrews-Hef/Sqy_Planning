import type { Announcement } from '@rassemble/shared'
import { Check, Copy, Download, Megaphone, Pencil, Plus, Projector, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { RefuseModal } from '../../components/requests/RefuseModal'
import { RequestAuthor } from '../../components/requests/RequestAuthor'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { Tabs, type TabItem } from '../../components/ui/Tabs'
import { todayIn } from '../../lib/churchTime'
import { downloadBlob } from '../../lib/download'
import { plural } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { AnnouncementCard } from './AnnouncementCard'
import { AnnouncementForm } from './AnnouncementForm'
import { announcementText, projectionText } from './announcementUtils'

type Tab = 'pending' | 'current' | 'past' | 'rejected'

/** Admin: requests to review first, then accepted and refused announcements. */
export function AnnouncementsPage() {
  const announcements = useAppStore((s) => s.announcements)
  const addAnnouncement = useAppStore((s) => s.addAnnouncement)
  const timeZone = useAppStore((s) => s.timeZone)
  const [tab, setTab] = useState<Tab>('pending')
  const [creating, setCreating] = useState(false)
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
    { id: 'past', label: 'Passées', count: lists.past.length },
    { id: 'rejected', label: 'Refusées', count: lists.rejected.length },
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
        {list.length === 0 ? (
          <Card>
            <EmptyState icon={<Megaphone className="size-6" />} title={tab === 'pending' ? 'Tout est traité' : 'Aucune annonce ici'}>
              {tab === 'pending' && 'Les demandes envoyées depuis le portail apparaîtront ici.'}
            </EmptyState>
          </Card>
        ) : (
          <div className="space-y-3">
            <h2 className="sr-only">{tabs.find((t) => t.id === tab)?.label}</h2>
            {list.map((a) => (
              <AdminAnnouncement key={a.id} announcement={a} />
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
      {preparingProjection && (
        <ProjectionModal announcements={announcements} timeZone={timeZone} onClose={() => setPreparingProjection(false)} />
      )}
    </>
  )
}

function ProjectionModal({ announcements, timeZone, onClose }: { announcements: Announcement[]; timeZone: string; onClose: () => void }) {
  const [day, setDay] = useState(() => todayIn(timeZone))
  const text = projectionText(announcements, day)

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
        {text ? (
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

function AdminAnnouncement({ announcement: a }: { announcement: Announcement }) {
  const updateAnnouncement = useAppStore((s) => s.updateAnnouncement)
  const acceptAnnouncement = useAppStore((s) => s.acceptAnnouncement)
  const rejectAnnouncement = useAppStore((s) => s.rejectAnnouncement)
  const removeAnnouncement = useAppStore((s) => s.removeAnnouncement)
  const [editing, setEditing] = useState(false)
  const [refusing, setRefusing] = useState(false)

  return (
    <AnnouncementCard
      announcement={a}
      showStatus
      showChannels
      meta={<RequestAuthor request={a} />}
    >
      {a.status !== 'accepted' && (
        <Button size="sm" onClick={() => acceptAnnouncement(a.id)}>
          <Check className="size-4" /> Accepter
        </Button>
      )}
      {a.status !== 'rejected' && (
        <Button size="sm" variant="secondary" onClick={() => setRefusing(true)}>
          <X className="size-4" /> Refuser
        </Button>
      )}
      <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
        <Pencil className="size-4" /> Corriger
      </Button>
      <CopyButton text={announcementText(a, 'culte')} label="Copier pour le culte" />
      <CopyButton text={announcementText(a, 'site')} label="Copier pour le site" />
      <Button
        size="sm"
        variant="ghost"
        className="ml-auto"
        aria-label={`Supprimer « ${a.title} »`}
        onClick={() => confirm(`Supprimer définitivement « ${a.title} » ?`) && removeAnnouncement(a.id)}
      >
        <Trash2 className="size-4" />
      </Button>

      <Modal open={editing} onClose={() => setEditing(false)} title="Corriger l’annonce" size="lg">
        <AnnouncementForm
          announcement={a}
          submitLabel="Enregistrer"
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            await updateAnnouncement(a.id, input)
            setEditing(false)
          }}
        />
      </Modal>
      <RefuseModal open={refusing} title={a.title} onClose={() => setRefusing(false)} onRefuse={(reason) => rejectAnnouncement(a.id, reason)} />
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

function CopyButton({ text, label, disabled }: { text: string; label: string; disabled?: boolean }) {
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle')
  const copy = async () => {
    setState((await copyText(text)) ? 'done' : 'error')
    setTimeout(() => setState('idle'), 2000)
  }
  return (
    <Button size="sm" variant="secondary" onClick={copy} aria-live="polite" disabled={disabled}>
      {state === 'done' ? <Check className="size-4" /> : <Copy className="size-4" />}
      {state === 'done' ? 'Copié' : state === 'error' ? 'Copie impossible' : label}
    </Button>
  )
}
