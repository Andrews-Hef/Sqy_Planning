import type { Announcement, AnnouncementChannel } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { changesSince } from '../../lib/changes'
import { todayIn } from '../../lib/churchTime'
import { cn } from '../../lib/format'
import type { AnnouncementInput } from '../../lib/api'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { CHANNELS, LIMITS } from './announcementUtils'

const EMPTY: AnnouncementInput = {
  title: '',
  body: '',
  startDate: '',
  endDate: '',
  contact: '',
  eventDate: undefined,
  eventTime: undefined,
  location: '',
  audience: '',
  link: '',
  channels: [],
}

const pick = (a: Announcement): AnnouncementInput => ({
  title: a.title,
  body: a.body,
  startDate: a.startDate,
  endDate: a.endDate,
  contact: a.contact,
  eventDate: a.eventDate,
  eventTime: a.eventTime,
  location: a.location,
  audience: a.audience,
  link: a.link,
  channels: a.channels,
})

/** What is wrong with the form, field by field (the API checks the same rules, and the link). */
function problems(d: AnnouncementInput, member: boolean, today: string) {
  const p: Partial<Record<keyof AnnouncementInput, string>> = {}
  if (!d.title.trim()) p.title = 'Le titre est obligatoire.'
  if (!d.body.trim()) p.body = 'Le texte est obligatoire.'
  if (!d.contact.trim()) p.contact = 'Indiquez qui contacter.'
  if (!d.startDate) p.startDate = 'Choisissez le premier jour.'
  if (!d.endDate) p.endDate = 'Choisissez le dernier jour.'
  else if (d.startDate && d.endDate < d.startDate) p.endDate = 'Le dernier jour doit être après le premier.'
  else if (member && d.endDate < today) p.endDate = 'Ce jour est déjà passé.'
  if (d.eventTime && !d.eventDate) p.eventDate = 'Indiquez la date avec l’heure.'
  if (d.channels.length === 0) p.channels = 'Choisissez au moins un lieu de diffusion.'
  return p
}

interface Props {
  announcement?: Announcement
  /** Members cannot pick an end date in the past. */
  member?: boolean
  submitLabel: string
  /** Rejects when the API refuses: the form stays open and says why. */
  onSubmit: (input: AnnouncementInput, id: string) => Promise<void>
  onCancel: () => void
}

/** The announcement form, for members (proposal) and admins (direct creation or correction). */
export function AnnouncementForm({ announcement, member = false, submitLabel, onSubmit, onCancel }: Props) {
  const [draft, setDraft] = useState<AnnouncementInput>(announcement ? pick(announcement) : EMPTY)
  const [tried, setTried] = useState(false)
  const { error, setError, saving, save } = useSave()
  const set = <K extends keyof AnnouncementInput>(k: K, v: AnnouncementInput[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const today = todayIn(useAppStore((s) => s.timeZone))
  const errors = problems(draft, member, today)
  const show = (k: keyof AnnouncementInput) => (tried ? errors[k] : undefined)

  const toggle = (c: AnnouncementChannel) => set('channels', draft.channels.includes(c) ? draft.channels.filter((x) => x !== c) : [...draft.channels, c])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    setError('')
    if (Object.keys(errors).length) return
    const input = {
      ...draft,
      title: draft.title.trim(),
      body: draft.body.trim(),
      contact: draft.contact.trim(),
      location: draft.location.trim(),
      audience: draft.audience.trim(),
      link: draft.link.trim(),
      eventDate: draft.eventDate || undefined,
      eventTime: draft.eventDate && draft.eventTime ? draft.eventTime : undefined,
      channels: CHANNELS.map((c) => c.id).filter((c) => draft.channels.includes(c)),
    }
    await save((id) => onSubmit(input, id))
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Titre *" error={show('title')}>
        <Input value={draft.title} onChange={(e) => set('title', e.target.value)} maxLength={LIMITS.title} autoFocus />
      </Field>
      <Field label="Texte de l’annonce *" error={show('body')}>
        <Textarea rows={5} value={draft.body} onChange={(e) => set('body', e.target.value)} maxLength={LIMITS.body} />
        <span className="mt-1 block text-right text-xs text-ink-soft">
          {draft.body.length} / {LIMITS.body}
        </span>
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Période de diffusion * (premier et dernier jour compris)</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Du" error={show('startDate')}>
            <Input type="date" value={draft.startDate} onChange={(e) => set('startDate', e.target.value)} />
          </Field>
          <Field label="Au" error={show('endDate')}>
            <Input type="date" value={draft.endDate} min={draft.startDate || undefined} onChange={(e) => set('endDate', e.target.value)} />
          </Field>
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Où la diffuser ? *</legend>
        <div className="flex flex-wrap gap-2">
          {CHANNELS.map((c) => {
            const on = draft.channels.includes(c.id)
            return (
              <label
                key={c.id}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition',
                  on ? 'border-(--accent) bg-(--accent)/10 text-ink' : 'border-line text-ink-soft hover:bg-slate-50',
                )}
              >
                <input type="checkbox" checked={on} onChange={() => toggle(c.id)} className="accent-(--accent)" />
                {c.label}
              </label>
            )
          })}
        </div>
        {show('channels') && <span role="alert" className="mt-1 block text-xs text-red-600">{show('channels')}</span>}
      </fieldset>

      <Field label="Personne à contacter * (affichée avec l’annonce)" error={show('contact')}>
        <Input value={draft.contact} onChange={(e) => set('contact', e.target.value)} maxLength={LIMITS.contact} placeholder="Ex. Claire, à l’accueil après le culte" />
      </Field>

      <details className="rounded-xl border border-line px-4 py-3" open={Boolean(announcement?.eventDate || announcement?.location || announcement?.audience || announcement?.link)}>
        <summary className="cursor-pointer text-sm font-medium">Détails facultatifs : événement, public, lien</summary>
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date de l’événement" error={show('eventDate')}>
              <Input type="date" value={draft.eventDate ?? ''} onChange={(e) => set('eventDate', e.target.value || undefined)} />
            </Field>
            <Field label="Heure">
              <Input type="time" value={draft.eventTime ?? ''} onChange={(e) => set('eventTime', e.target.value || undefined)} />
            </Field>
          </div>
          <Field label="Lieu">
            <Input value={draft.location} onChange={(e) => set('location', e.target.value)} maxLength={LIMITS.location} />
          </Field>
          <Field label="Public concerné">
            <Input value={draft.audience} onChange={(e) => set('audience', e.target.value)} maxLength={LIMITS.audience} placeholder="Ex. Jeunes de 15 à 25 ans" />
          </Field>
          <Field label="Lien (https:// uniquement)">
            <Input type="url" value={draft.link} onChange={(e) => set('link', e.target.value)} maxLength={LIMITS.link} placeholder="https://…" />
          </Field>
        </div>
      </details>

      {tried && Object.keys(errors).length > 0 && <p className="text-sm text-red-600">Vérifiez les champs signalés.</p>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>{submitLabel}</Button>
      </div>
    </form>
  )
}

/** The first and last day, then the event's day and time: each pair only makes sense together. */
const LINKED: (keyof AnnouncementInput)[][] = [
  ['startDate', 'endDate'],
  ['eventDate', 'eventTime'],
]

/** Corrects an announcement, by its author or by whoever manages them. */
export function EditAnnouncementForm({ announcement, member, onDone }: { announcement: Announcement; member?: boolean; onDone: () => void }) {
  /** As it was when the form opened: `announcement` follows what others save meanwhile. */
  const [opened] = useState(() => pick(announcement))
  const updateAnnouncement = useAppStore((s) => s.updateAnnouncement)
  return (
    <AnnouncementForm
      announcement={announcement}
      member={member}
      submitLabel="Enregistrer"
      onCancel={onDone}
      onSubmit={async (input) => {
        await updateAnnouncement(announcement.id, changesSince(opened, input, LINKED))
        onDone()
      }}
    />
  )
}
