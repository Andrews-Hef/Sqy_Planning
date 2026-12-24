import type { Announcement, AnnouncementChannel } from '@rassemble/shared'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { Field, Select, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { addDays, mondayOf, todayIn } from '../../lib/churchTime'
import { formatDateYear, formatLongDate, plural } from '../../lib/format'
import { announcementDigest, CHANNELS } from './announcementUtils'
import { CopyButton } from './CopyButton'

export function WeeklyAnnouncements({ announcements, timeZone, onClose }: { announcements: Announcement[]; timeZone: string; onClose: () => void }) {
  const current = mondayOf(todayIn(timeZone))
  const [monday, setMonday] = useState(current)
  const [offset, setOffset] = useState('')
  const [channel, setChannel] = useState<AnnouncementChannel | ''>('')
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const day = offset === '' ? undefined : days[Number(offset)]
  const { text, count, pending } = announcementDigest(announcements, day ?? monday, day ?? days[6], channel)

  return (
    <Modal open onClose={onClose} title="Préparer la semaine" size="lg">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <IconButton aria-label="Semaine précédente" onClick={() => setMonday(addDays(monday, -7))}><ChevronLeft className="size-5" /></IconButton>
          <div className="text-center text-sm font-semibold">
            <p>Du {formatDateYear(monday)} au {formatDateYear(days[6])}</p>
            <Button size="sm" variant="ghost" onClick={() => { setMonday(current); setOffset('') }}>Cette semaine</Button>
          </div>
          <IconButton aria-label="Semaine suivante" onClick={() => setMonday(addDays(monday, 7))}><ChevronRight className="size-5" /></IconButton>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Jour de diffusion">
            <Select value={offset} onChange={(e) => setOffset(e.target.value)}>
              <option value="">Toute la semaine</option>
              {days.map((date, i) => <option value={i} key={date}>{formatLongDate(date)}</option>)}
            </Select>
          </Field>
          <Field label="Support">
            <Select value={channel} onChange={(e) => setChannel(e.target.value as AnnouncementChannel | '')}>
              <option value="">Tous les supports</option>
              {CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </Select>
          </Field>
        </div>
        {pending.length > 0 && (
          <details className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
            <summary className="cursor-pointer font-medium">{plural(pending.length, 'annonce')} à relire, hors synthèse</summary>
            <ul className="mt-2 list-inside list-disc">{pending.map((a) => <li key={a.id} className="break-words">{a.title}</li>)}</ul>
          </details>
        )}
        {text ? <Field label={`Synthèse · ${plural(count, 'annonce')}`}><Textarea readOnly rows={10} value={text} /></Field>
          : <p role="status" className="text-sm text-ink-soft">Aucune annonce acceptée pour cette sélection.</p>}
        <p className="text-sm text-ink-soft">Les champs Contact et Lien sont exclus. Relisez le texte avant de le partager. La copie ne déclenche aucune publication.</p>
        <div className="flex justify-end"><CopyButton key={text} text={text} label="Copier la synthèse" disabled={!text} /></div>
      </div>
    </Modal>
  )
}
