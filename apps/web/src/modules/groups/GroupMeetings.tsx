import type { Group, GroupMeeting } from '@rassemble/shared'
import { Ban, CalendarPlus, Clock, MapPin, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { cn, fullName } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { useAuthStore } from '../../store/useAuthStore'
import { MeetingFormModal } from './MeetingFormModal'
import { ANSWERS, countsLabel, formatMeetingDay, hasStarted, isPast, splitMeetings } from './meetingUtils'

/** Upcoming meetings shown before "Voir toutes". */
const SHORT_LIST = 3

/** Dated meetings of a group, with answers. Its leader and admins also manage them. */
export function GroupMeetings({ group, className }: { group: Group; className?: string }) {
  const meetings = useAppStore((s) => s.groupMeetings)
  const me = useAppStore((s) => s.currentUserId)
  const isAdmin = useAuthStore((s) => s.session?.user.role === 'admin')
  const canManage = isAdmin || group.leaderId === me
  const [showAll, setShowAll] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<GroupMeeting>()

  const { upcoming, past } = useMemo(() => splitMeetings(meetings.filter((m) => m.groupId === group.id)), [meetings, group.id])
  const shown = showAll ? upcoming : upcoming.slice(0, SHORT_LIST)
  const row = (m: GroupMeeting) => <MeetingRow key={m.id} meeting={m} group={group} canManage={canManage} onEdit={() => setEditing(m)} />

  return (
    <Card className={className}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="font-semibold">Prochaines rencontres</h2>
        {canManage && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <CalendarPlus className="size-4" /> Ajouter
          </Button>
        )}
      </div>
      <ul className="divide-y divide-line">
        {shown.map(row)}
        {upcoming.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-soft">Aucune rencontre prévue.</li>}
      </ul>
      {upcoming.length > SHORT_LIST && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="w-full border-t border-line px-5 py-3 text-sm font-semibold text-(--accent) hover:underline">
          {showAll ? 'Voir moins' : `Voir les ${upcoming.length} rencontres`}
        </button>
      )}
      {past.length > 0 && (
        <details className="border-t border-line">
          <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-ink-soft hover:text-ink">Rencontres passées ({past.length})</summary>
          <ul className="divide-y divide-line border-t border-line">{past.map(row)}</ul>
        </details>
      )}
      <MeetingFormModal open={creating} onClose={() => setCreating(false)} group={group} />
      <MeetingFormModal open={!!editing} onClose={() => setEditing(undefined)} group={group} meeting={editing} />
    </Card>
  )
}

function MeetingRow({ meeting: m, group, canManage, onEdit }: { meeting: GroupMeeting; group: Group; canManage: boolean; onEdit: () => void }) {
  const me = useAppStore((s) => s.currentUserId)
  const answer = useAppStore((s) => s.answerGroupMeeting)
  const cancel = useAppStore((s) => s.cancelGroupMeeting)
  const remove = useAppStore((s) => s.removeGroupMeeting)

  const day = formatMeetingDay(m.date)
  const started = hasStarted(m)
  const past = isPast(m)
  const canAnswer = group.memberIds.includes(me) && !m.cancelled && !started
  const mine = ANSWERS.find((a) => a.value === m.myAnswer)

  return (
    <li className="px-5 py-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={cn('font-semibold', m.cancelled && 'text-ink-soft line-through')}>{day}</h3>
            {m.cancelled && <Badge tone="red">Annulée</Badge>}
            {!m.cancelled && started && !past && <Badge tone="blue">En cours</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-4" /> {m.startTime} – {m.endTime}
            </span>
            {m.location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-4 shrink-0" /> {m.location}
              </span>
            )}
          </div>
          {m.note && <p className="mt-1 text-sm break-words whitespace-pre-line">{m.note}</p>}
        </div>
        {canManage && (
          <div className="flex shrink-0">
            <IconButton aria-label={`Modifier la rencontre : ${day}`} title="Modifier" onClick={onEdit}>
              <Pencil className="size-4" />
            </IconButton>
            {!past && (
              <IconButton
                aria-label={`${m.cancelled ? 'Rétablir' : 'Annuler'} la rencontre : ${day}`}
                title={m.cancelled ? 'Rétablir' : 'Annuler la rencontre'}
                onClick={() => cancel(m, !m.cancelled)}
              >
                {m.cancelled ? <RotateCcw className="size-4" /> : <Ban className="size-4" />}
              </IconButton>
            )}
            <IconButton
              aria-label={`Supprimer la rencontre : ${day}`}
              title="Supprimer"
              className="hover:text-red-600"
              onClick={() => confirm(`Supprimer la rencontre (${day}) et ses réponses ?`) && remove(m)}
            >
              <Trash2 className="size-4" />
            </IconButton>
          </div>
        )}
      </div>

      {canAnswer && (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Ma réponse : ${day}`}>
          {ANSWERS.map((a) => (
            <button
              key={a.value}
              type="button"
              aria-pressed={m.myAnswer === a.value}
              onClick={() => m.myAnswer !== a.value && answer(m, a.value)}
              className={cn(
                'h-10 rounded-full border px-4 text-sm font-semibold transition',
                m.myAnswer === a.value ? a.active : 'border-line bg-white text-ink-soft hover:border-slate-300 hover:text-ink',
              )}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}

      {!m.cancelled && (
        <p className="mt-2 text-sm text-ink-soft">
          {countsLabel(m.counts)}
          {!canAnswer && mine && ` · ma réponse : ${mine.label.toLowerCase()}`}
        </p>
      )}
      {!m.cancelled && m.responses && <ResponseNames meeting={m} group={group} past={past} />}
    </li>
  )
}

/** Who answered what (admins and the group's leader only: the API sends no names to the others). */
function ResponseNames({ meeting, group, past }: { meeting: GroupMeeting; group: Group; past: boolean }) {
  const peopleById = usePeopleById()
  const responses = meeting.responses ?? []
  const names = (ids: string[]) =>
    ids
      .map((id) => peopleById.get(id))
      .filter((p) => p !== undefined)
      .map(fullName)
      .sort((a, b) => a.localeCompare(b, 'fr'))
      .join(', ')
  const lines = [
    ...ANSWERS.map((a) => ({ label: a.label, ids: responses.filter((r) => r.answer === a.value).map((r) => r.personId) })),
    // The members of a past meeting may have changed since: only show who answered.
    { label: 'Sans réponse', ids: past ? [] : group.memberIds.filter((id) => !responses.some((r) => r.personId === id)) },
  ].filter((l) => l.ids.length > 0)
  if (lines.length === 0) return null

  return (
    <details className="mt-1 text-sm">
      <summary className="cursor-pointer font-semibold text-(--accent)">Voir les noms</summary>
      <dl className="mt-2 space-y-1">
        {lines.map((l) => (
          <div key={l.label}>
            <dt className="inline font-medium">{l.label} : </dt>
            <dd className="inline text-ink-soft">{names(l.ids)}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
