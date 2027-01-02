import { ArrowDown, ArrowUp, FileText, Heading, Music, Pencil, Plus, Trash2, Video } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Avatar } from '../../components/ui/Avatar'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { changesSince } from '../../lib/changes'
import { addMinutes, byLastName, cn, formatDuration, formatTime, fullName, normalize } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import type { Plan, PlanItem, PlanItemKind, Song } from '@rassemble/shared'
import { ItemNeeds } from './ItemNeeds'
import { ItemPartFields } from './ItemPartFields'
import { cleanPart, leadNames, planRoles, POSTURES, titleWithSong } from './planItems'
import { PlanRoles } from './PlanRoles'
import { itemOffsets, totalDuration } from './planUtils'
import { arrangementLabel, dayKeys, playedAs } from './songArrangements'

const KIND_META: Record<PlanItemKind, { label: string; icon: typeof Music; className: string }> = {
  header: { label: 'Section', icon: Heading, className: 'bg-(--accent)/8 text-ink-soft' },
  song: { label: 'Chant', icon: Music, className: 'bg-violet-50 text-violet-600' },
  item: { label: 'Élément', icon: FileText, className: 'bg-blue-50 text-blue-600' },
  media: { label: 'Média', icon: Video, className: 'bg-orange-50 text-orange-600' },
}

/** Minute-by-minute run sheet: computed start times, reorder, edit, add. */
export function OrderOfService({ plan }: { plan: Plan }) {
  const movePlanItem = useAppStore((s) => s.movePlanItem)
  const removePlanItem = useAppStore((s) => s.removePlanItem)
  const addPlanItem = useAppStore((s) => s.addPlanItem)
  const songs = useAppStore((s) => s.songs)
  const songsById = new Map(songs.map((x) => [x.id, x]))
  const peopleById = usePeopleById()
  const [editing, setEditing] = useState<PlanItem | null>(null)

  const offsets = itemOffsets(plan)
  const total = totalDuration(plan)

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div>
          <h2 className="font-semibold">Déroulé</h2>
          <p className="text-sm text-ink-soft">
            {formatTime(plan.date)} → {formatTime(addMinutes(plan.date, total))} · durée totale {formatDuration(total)}
          </p>
        </div>
      </div>
      <PlanRoles plan={plan} />

      <ol>
        {plan.items.map((it, i) => {
          const meta = KIND_META[it.kind]
          const person = it.personId ? peopleById.get(it.personId) : undefined
          const song = it.songId ? songsById.get(it.songId) : undefined
          const { arrangement, key } = playedAs(it, song)
          const names = leadNames(it, peopleById)
          const start = formatTime(addMinutes(plan.date, offsets[i]))
          const detail = [song && song.title !== it.title && song.title, key && `Tonalité : ${key}`, song && song.arrangements.length > 1 && arrangement?.name, it.description || song?.author].filter(Boolean).join(' · ')
          const actions = (
            <div className="ml-auto flex shrink-0 items-center opacity-60 transition group-hover:opacity-100 group-focus-within:opacity-100">
              <IconButton aria-label={`Monter « ${it.title} »`} disabled={i === 0} onClick={() => movePlanItem(plan.id, it.id, -1)}>
                <ArrowUp className="size-4" />
              </IconButton>
              <IconButton aria-label={`Descendre « ${it.title} »`} disabled={i === plan.items.length - 1} onClick={() => movePlanItem(plan.id, it.id, 1)}>
                <ArrowDown className="size-4" />
              </IconButton>
              <IconButton aria-label={`Modifier « ${it.title} »`} onClick={() => setEditing(it)}>
                <Pencil className="size-4" />
              </IconButton>
              <IconButton aria-label={`Supprimer « ${it.title} »`} className="hover:text-red-600" onClick={() => removePlanItem(plan.id, it.id)}>
                <Trash2 className="size-4" />
              </IconButton>
            </div>
          )

          if (it.kind === 'header') {
            return (
              <li key={it.id} className="group flex items-center gap-3 border-b border-line bg-(--accent)/5 px-5 py-2">
                <span className="w-12 shrink-0 text-right text-xs font-bold text-ink-soft tabular-nums">{start}</span>
                <span className="min-w-0 flex-1 text-sm font-bold">{it.title}</span>
                {actions}
              </li>
            )
          }

          return (
            <li key={it.id} className="group flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0 sm:flex-nowrap">
              <div className="w-12 shrink-0 text-right">
                <div className="text-sm font-semibold tabular-nums">{start}</div>
                <div className="text-xs text-ink-soft tabular-nums">{it.durationMin} min</div>
              </div>
              <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', meta.className)} title={meta.label}>
                <meta.icon className="size-4" />
              </span>
              {/* On a phone the title keeps this width, and the buttons go under it. */}
              <div className="min-w-0 flex-1 basis-28 sm:basis-0">
                <div className="font-medium break-words">
                  {it.title}
                  {it.posture && <span className="ml-2 text-xs font-normal whitespace-nowrap text-ink-soft">{POSTURES[it.posture]}</span>}
                </div>
                {detail && <div className="text-sm break-words whitespace-pre-line text-ink-soft">{detail}</div>}
                <ItemNeeds item={it} />
                {(names || it.role) && <div className={cn('text-sm break-words sm:hidden', names ? 'text-ink-soft' : 'text-amber-700')}>{names || `${it.role} : à choisir`}</div>}
              </div>
              {(names || it.role) && (
                <div className={cn('hidden max-w-44 items-center gap-2 text-sm sm:flex', names ? 'text-ink-soft' : 'text-amber-700')}>
                  {person && <Avatar person={person} size="sm" />}
                  <span className="min-w-0 break-words">{names || `${it.role} : à choisir`}</span>
                </div>
              )}
              {actions}
            </li>
          )
        })}
      </ol>

      <QuickAdd songs={songs} onAdd={(item, id) => addPlanItem(plan.id, item, id)} />

      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Modifier l’élément" size="lg">
        {editing && <ItemEditor plan={plan} item={editing} onDone={() => setEditing(null)} />}
      </Modal>
    </Card>
  )
}

/** Library song whose title matches exactly (accents and case ignored). */
const findSong = (songs: Song[], title: string) => songs.find((x) => normalize(x.title) === normalize(title.trim()))

function QuickAdd({ songs, onAdd }: { songs: Song[]; onAdd: (item: Omit<PlanItem, 'id'>, id: string) => Promise<void> }) {
  const [kind, setKind] = useState<PlanItemKind>('item')
  const [title, setTitle] = useState('')
  const [duration, setDuration] = useState(5)
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || saving) return
    const song = kind === 'song' ? findSong(songs, title) : undefined
    const item = { kind, title: song?.title ?? title.trim(), durationMin: kind === 'header' ? 0 : Math.max(0, duration), ...(song && { songId: song.id }) }
    // What was typed meanwhile stays.
    if (await save((id) => onAdd(item, id))) setTitle((now) => (now === title ? '' : now))
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 rounded-b-2xl border-t border-line bg-(--accent)/5 px-5 py-3">
      <Select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as PlanItemKind)} className="w-auto">
        {Object.entries(KIND_META).map(([k, m]) => (
          <option key={k} value={k}>
            {m.label}
          </option>
        ))}
      </Select>
      <Input
        aria-label="Titre"
        placeholder={kind === 'song' ? 'Titre du chant (suggestions de la bibliothèque)…' : 'Ajouter un élément au déroulé…'}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        list={kind === 'song' ? 'song-library' : undefined}
        className="min-w-48 flex-1"
      />
      <datalist id="song-library">
        {songs.map((x) => (
          <option key={x.id} value={x.title}>
            {[x.author, x.key].filter(Boolean).join(' · ')}
          </option>
        ))}
      </datalist>
      {kind !== 'header' && (
        <div className="flex items-center gap-1.5">
          <Input
            aria-label="Durée en minutes"
            type="number"
            min={0}
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className="w-20 tabular-nums"
          />
          <span className="text-sm text-ink-soft">min</span>
        </div>
      )}
      <Button type="submit" disabled={!title.trim()}>
        <Plus className="size-4" /> Ajouter
      </Button>
      {error && <ErrorMessage className="w-full">{error}</ErrorMessage>}
    </form>
  )
}

/** A key is chosen for a song, and a section neither plays one nor lasts. */
const LINKED: (keyof Omit<PlanItem, 'id'>)[][] = [
  ['kind', 'songId', 'arrangementId', 'songKey'],
  ['kind', 'durationMin'],
]

/** `item`: as it was when the form opened. */
export function ItemEditor({ plan, item, onDone }: { plan: Plan; item: PlanItem; onDone: () => void }) {
  const updatePlanItem = useAppStore((s) => s.updatePlanItem)
  const people = useAppStore((s) => s.people)
  const songs = useAppStore((s) => s.songs)
  const [draft, setDraft] = useState(item)
  const { error, saving, save } = useSave()

  const song = songs.find((x) => x.id === draft.songId)
  const arrangementKey = playedAs({ arrangementId: draft.arrangementId }, song).key

  /** Picking a library song sets the item title unless it has its own, and forgets the previous song's arrangement and key. */
  const pickSong = (songId: string) => {
    const picked = songs.find((x) => x.id === songId)
    setDraft({ ...draft, songId: picked?.id, title: titleWithSong(draft.title, picked, song), arrangementId: undefined, songKey: undefined })
  }

  // Suggest people serving on this plan first.
  const serving = new Set(plan.assignments.map((a) => a.personId))
  const sorted = [...people].sort((a, b) => Number(serving.has(b.id)) - Number(serving.has(a.id)) || byLastName(a, b))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft.title.trim()) return
    const { id: _id, ...patch } = draft
    const next = {
      ...patch,
      ...cleanPart(draft),
      role: draft.role?.trim() || undefined,
      leadName: draft.leadName?.trim() || undefined,
      title: draft.title.trim(),
      durationMin: draft.kind === 'header' ? 0 : draft.durationMin,
      ...(draft.kind === 'header' && { posture: undefined, role: undefined, personId: undefined, leadName: undefined, description: undefined, needs: undefined, technicalNotes: undefined, media: undefined }),
      // Only songs link to the library.
      ...(draft.kind !== 'song' && { songId: undefined, arrangementId: undefined, songKey: undefined }),
    }
    if (await save(() => updatePlanItem(plan.id, item.id, changesSince<Omit<PlanItem, 'id'>>(item, next, LINKED)))) onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <Field label="Type">
          <Select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as PlanItemKind })}>
            {Object.entries(KIND_META).map(([k, m]) => (
              <option key={k} value={k}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Titre" className="col-span-2">
          <Input autoFocus value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </Field>
      </div>
      {draft.kind === 'song' && (
        <Field label="Chant de la bibliothèque">
          <Select value={draft.songId ?? ''} onChange={(e) => pickSong(e.target.value)}>
            <option value="">— Aucun (titre libre) —</option>
            {songs.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
                {x.author ? ` — ${x.author}` : ''}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {draft.kind === 'song' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {song && (
            <Field label="Arrangement ce jour-là">
              <Select value={draft.arrangementId ?? ''} onChange={(e) => setDraft({ ...draft, arrangementId: e.target.value || undefined })}>
                <option value="">Par défaut ({song.arrangements[0]?.name})</option>
                {song.arrangements.map((a) => (
                  <option key={a.id} value={a.id}>
                    {arrangementLabel(a)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Tonalité ce jour-là">
            <Select value={draft.songKey ?? ''} onChange={(e) => setDraft({ ...draft, songKey: e.target.value || undefined })}>
              <option value="">{arrangementKey ? `Celle de l’arrangement (${arrangementKey})` : '— Non précisée —'}</option>
              {dayKeys(arrangementKey, draft.songKey).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}
      {draft.kind !== 'header' && (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Durée (min)">
              <Input type="number" min={0} value={draft.durationMin} onChange={(e) => setDraft({ ...draft, durationMin: Math.max(0, Number(e.target.value)) })} />
            </Field>
            <Field label="Posture">
              <Select value={draft.posture ?? ''} onChange={(e) => setDraft({ ...draft, posture: (e.target.value || undefined) as PlanItem['posture'] })}>
                <option value="">— Non précisée —</option>
                {Object.entries(POSTURES).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Responsable" className="col-span-2 sm:col-span-1">
              <Select value={draft.personId ?? ''} onChange={(e) => setDraft({ ...draft, personId: e.target.value || undefined })}>
                <option value="">— Aucun —</option>
                {sorted.map((p) => (
                  <option key={p.id} value={p.id}>
                    {fullName(p)}
                    {serving.has(p.id) ? ' (en service)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Autre nom (invité, plusieurs personnes)" className="col-span-2 sm:col-span-1">
              <Input maxLength={200} value={draft.leadName ?? ''} onChange={(e) => setDraft({ ...draft, leadName: e.target.value })} />
            </Field>
            <Field label="Rôle" className="col-span-2">
              <Input maxLength={80} list="plan-roles" autoComplete="off" value={draft.role ?? ''} onChange={(e) => setDraft({ ...draft, role: e.target.value })} placeholder="Prédicateur, Chantres…" />
              <datalist id="plan-roles">
                {planRoles(plan.items).map(({ role }) => (
                  <option key={role} value={role} />
                ))}
              </datalist>
            </Field>
          </div>
          <ItemPartFields part={draft} kind={draft.kind} onChange={(part) => setDraft({ ...draft, ...part })} />
        </>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          Enregistrer
        </Button>
      </div>
    </form>
  )
}
