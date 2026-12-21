import type { Announcement } from '@rassemble/shared'
import { Check, Copy, Megaphone, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { cn, formatRelative, fullName } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { AnnouncementCard } from './AnnouncementCard'
import { AnnouncementForm } from './AnnouncementForm'
import { LIMITS, announcementText, localToday } from './announcementUtils'

type Tab = 'pending' | 'current' | 'past' | 'rejected'

/** Admin: requests to review first, then accepted and refused announcements. */
export function AnnouncementsPage() {
  const announcements = useAppStore((s) => s.announcements)
  const addAnnouncement = useAppStore((s) => s.addAnnouncement)
  const [tab, setTab] = useState<Tab>('pending')
  const [creating, setCreating] = useState(false)

  const lists = useMemo(() => {
    const today = localToday()
    const byStart = (a: Announcement, b: Announcement) => a.startDate.localeCompare(b.startDate)
    const accepted = announcements.filter((a) => a.status === 'accepted')
    return {
      pending: announcements.filter((a) => a.status === 'pending').sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')),
      current: accepted.filter((a) => a.endDate >= today).sort(byStart),
      past: accepted.filter((a) => a.endDate < today).sort((a, b) => b.endDate.localeCompare(a.endDate)),
      rejected: announcements.filter((a) => a.status === 'rejected').sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
    }
  }, [announcements])

  const tabs: { id: Tab; label: string }[] = [
    { id: 'pending', label: 'À traiter' },
    { id: 'current', label: 'En cours et à venir' },
    { id: 'past', label: 'Passées' },
    { id: 'rejected', label: 'Refusées' },
  ]
  const list = lists[tab]

  return (
    <>
      <PageHeader
        title="Annonces"
        subtitle={
          lists.pending.length > 0
            ? `${lists.pending.length} demande${lists.pending.length > 1 ? 's' : ''} à traiter`
            : 'Aucune demande en attente'
        }
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Nouvelle annonce
          </Button>
        }
      />

      <div role="tablist" aria-label="Annonces" className="mb-4 flex gap-1 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition',
              tab === t.id ? 'bg-(--accent) text-white' : 'text-ink-soft hover:bg-slate-100 hover:text-ink',
            )}
          >
            {t.label}
            <span className={cn('rounded-full px-1.5 text-xs tabular-nums', tab === t.id ? 'bg-white/25' : t.id === 'pending' && lists.pending.length ? 'bg-(--accent) text-white' : 'bg-slate-100')}>
              {lists[t.id].length}
            </span>
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<Megaphone className="size-6" />} title={tab === 'pending' ? 'Tout est traité' : 'Aucune annonce ici'}>
            {tab === 'pending' && 'Les demandes envoyées depuis le portail apparaîtront ici.'}
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-3">
          {list.map((a) => (
            <AdminAnnouncement key={a.id} announcement={a} />
          ))}
        </div>
      )}

      <Modal open={creating} onClose={() => setCreating(false)} title="Nouvelle annonce (acceptée)" size="lg">
        <AnnouncementForm
          submitLabel="Publier l’annonce"
          onCancel={() => setCreating(false)}
          onSubmit={(input) => {
            addAnnouncement(input)
            setCreating(false)
            setTab('current')
          }}
        />
      </Modal>
    </>
  )
}

function AdminAnnouncement({ announcement: a }: { announcement: Announcement }) {
  const peopleById = usePeopleById()
  const updateAnnouncement = useAppStore((s) => s.updateAnnouncement)
  const reviewAnnouncement = useAppStore((s) => s.reviewAnnouncement)
  const removeAnnouncement = useAppStore((s) => s.removeAnnouncement)
  const [editing, setEditing] = useState(false)
  const [refusing, setRefusing] = useState(false)
  const author = a.authorId ? peopleById.get(a.authorId) : undefined

  return (
    <AnnouncementCard
      announcement={a}
      showStatus
      showChannels
      meta={
        <span>
          Par {author ? fullName(author) : 'une personne retirée de l’annuaire'}
          {a.createdAt && `, ${formatRelative(a.createdAt)}`}
        </span>
      }
    >
      {a.status !== 'accepted' && (
        <Button size="sm" onClick={() => reviewAnnouncement(a.id, 'accepted')}>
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
          onSubmit={(input) => {
            updateAnnouncement(a.id, input)
            setEditing(false)
          }}
        />
      </Modal>
      <RefuseModal open={refusing} title={a.title} onClose={() => setRefusing(false)} onRefuse={(reason) => reviewAnnouncement(a.id, 'rejected', reason)} />
    </AnnouncementCard>
  )
}

function RefuseModal({ open, title, onClose, onRefuse }: { open: boolean; title: string; onClose: () => void; onRefuse: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!reason.trim()) return
    onRefuse(reason.trim())
    setReason('')
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={`Refuser « ${title} »`}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Motif (visible par la personne qui a fait la demande)">
          <Textarea autoFocus rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={LIMITS.reason} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={!reason.trim()}>
            Refuser la demande
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/** Clipboard API when allowed, else the older selection copy (plain HTTP, embedded views). */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle')
  const copy = async () => {
    setState((await copyText(text)) ? 'done' : 'error')
    setTimeout(() => setState('idle'), 2000)
  }
  return (
    <Button size="sm" variant="secondary" onClick={copy} aria-live="polite">
      {state === 'done' ? <Check className="size-4" /> : <Copy className="size-4" />}
      {state === 'done' ? 'Copié' : state === 'error' ? 'Copie impossible' : label}
    </Button>
  )
}
