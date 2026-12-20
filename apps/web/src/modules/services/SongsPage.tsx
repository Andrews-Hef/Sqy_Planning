import type { Plan, Song } from '@rassemble/shared'
import { ExternalLink, Music, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { formatDateYear, isUpcoming, normalize } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { ServicesNav } from './ServicesNav'

type Usage = { plan: Plan; count: number }

/** Plans where each song is scheduled, most recent first. */
function useSongUsage() {
  const plans = useAppStore((s) => s.plans)
  return useMemo(() => {
    const bySong = new Map<string, Usage[]>()
    for (const plan of plans) {
      const counts = new Map<string, number>()
      for (const it of plan.items) if (it.songId) counts.set(it.songId, (counts.get(it.songId) ?? 0) + 1)
      for (const [songId, count] of counts) bySong.set(songId, [...(bySong.get(songId) ?? []), { plan, count }])
    }
    for (const list of bySong.values()) list.sort((a, b) => b.plan.date.localeCompare(a.plan.date))
    return bySong
  }, [plans])
}

const EMPTY: Omit<Song, 'id'> = { title: '', author: '', key: '', ccli: '', link: '', lyrics: '' }

export function SongsPage() {
  const songs = useAppStore((s) => s.songs)
  const usage = useSongUsage()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Song | 'new' | null>(null)

  const visible = useMemo(() => {
    const q = normalize(query.trim())
    return q ? songs.filter((x) => normalize(`${x.title} ${x.author}`).includes(q)) : songs
  }, [songs, query])

  return (
    <>
      <ServicesNav />
      <PageHeader
        title="Chants"
        subtitle="La bibliothèque des chants de l’église, et quand ils ont été joués"
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" /> Nouveau chant
          </Button>
        }
      />

      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <Input type="search" placeholder="Rechercher un titre ou un auteur…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" aria-label="Rechercher un chant" />
      </div>

      <Card>
        {visible.length === 0 ? (
          <EmptyState icon={<Music className="size-6" />} title={songs.length === 0 ? 'Aucun chant pour l’instant' : 'Aucun résultat'}>
            {songs.length === 0 && 'Ajoutez les chants de votre répertoire pour les retrouver dans les déroulés.'}
          </EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs tracking-wide text-ink-soft uppercase">
              <tr>
                <th className="px-5 py-3 font-semibold">Titre</th>
                <th className="hidden px-3 py-3 font-semibold sm:table-cell">Tonalité</th>
                <th className="hidden px-3 py-3 font-semibold md:table-cell">Dernière fois</th>
                <th className="px-5 py-3 text-right font-semibold">Joué</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((song) => {
                const uses = usage.get(song.id) ?? []
                const last = uses.find((u) => !isUpcoming(u.plan.date))
                const next = [...uses].reverse().find((u) => isUpcoming(u.plan.date))
                return (
                  <tr key={song.id} className="cursor-pointer transition hover:bg-slate-50" onClick={() => setEditing(song)}>
                    <td className="px-5 py-3">
                      <button type="button" className="text-left font-medium hover:underline" onClick={() => setEditing(song)}>
                        {song.title}
                      </button>
                      {song.author && <div className="text-xs text-ink-soft">{song.author}</div>}
                    </td>
                    <td className="hidden px-3 py-3 sm:table-cell">{song.key || '—'}</td>
                    <td className="hidden px-3 py-3 text-ink-soft md:table-cell">
                      {last ? formatDateYear(last.plan.date) : 'Jamais'}
                      {next && <div className="text-xs text-(--accent)">Prévu le {formatDateYear(next.plan.date)}</div>}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">{uses.filter((u) => !isUpcoming(u.plan.date)).length} fois</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Nouveau chant' : 'Chant'} size="lg">
        {editing && <SongForm song={editing === 'new' ? undefined : editing} uses={editing === 'new' ? [] : (usage.get(editing.id) ?? [])} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  )
}

function SongForm({ song, uses, onDone }: { song?: Song; uses: Usage[]; onDone: () => void }) {
  const addSong = useAppStore((s) => s.addSong)
  const updateSong = useAppStore((s) => s.updateSong)
  const removeSong = useAppStore((s) => s.removeSong)
  const [draft, setDraft] = useState<Omit<Song, 'id'>>(song ?? EMPTY)
  const set = (k: keyof typeof draft, v: string) => setDraft((d) => ({ ...d, [k]: v }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.title.trim()) return
    const clean = { ...draft, title: draft.title.trim(), author: draft.author.trim(), key: draft.key.trim(), ccli: draft.ccli.trim(), link: draft.link.trim() }
    if (song) updateSong(song.id, clean)
    else addSong(clean)
    onDone()
  }

  const remove = () => {
    if (!song) return
    const n = uses.length
    const warn = n ? ` Il est utilisé dans ${n} plan${n > 1 ? 's' : ''} : ces éléments garderont leur titre.` : ''
    if (!confirm(`Supprimer « ${song.title} » de la bibliothèque ?${warn}`)) return
    removeSong(song.id)
    onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Titre" className="sm:col-span-2">
          <Input autoFocus value={draft.title} onChange={(e) => set('title', e.target.value)} maxLength={200} required />
        </Field>
        <Field label="Tonalité">
          <Input value={draft.key} onChange={(e) => set('key', e.target.value)} maxLength={20} placeholder="Sol, Ré, La…" />
        </Field>
        <Field label="Auteur" className="sm:col-span-2">
          <Input value={draft.author} onChange={(e) => set('author', e.target.value)} maxLength={200} />
        </Field>
        <Field label="N° CCLI">
          <Input value={draft.ccli} onChange={(e) => set('ccli', e.target.value)} maxLength={20} inputMode="numeric" />
        </Field>
      </div>
      <Field label="Lien (vidéo, partition, enregistrement)">
        <div className="flex gap-2">
          <Input type="url" value={draft.link} onChange={(e) => set('link', e.target.value)} maxLength={500} placeholder="https://…" />
          {draft.link && /^https?:\/\//.test(draft.link) && (
            <a href={draft.link} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-lg border border-line px-3 text-ink-soft hover:text-ink" aria-label="Ouvrir le lien">
              <ExternalLink className="size-4" />
            </a>
          )}
        </div>
      </Field>
      <Field label="Paroles">
        <Textarea rows={8} value={draft.lyrics} onChange={(e) => set('lyrics', e.target.value)} maxLength={20_000} className="font-mono text-xs" />
      </Field>

      {song && (
        <div>
          <h3 className="mb-2 text-sm font-medium">Historique</h3>
          {uses.length === 0 ? (
            <p className="text-sm text-ink-soft">Ce chant n’a encore été prévu dans aucun plan.</p>
          ) : (
            <ul className="max-h-40 divide-y divide-line overflow-y-auto rounded-lg border border-line text-sm">
              {uses.map(({ plan, count }) => (
                <li key={plan.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <Link to={`/services/plans/${plan.id}`} className="truncate hover:underline">
                    {plan.title}
                  </Link>
                  <span className="shrink-0 text-ink-soft">
                    {formatDateYear(plan.date)}
                    {isUpcoming(plan.date) && ' (à venir)'}
                    {count > 1 && ` · ${count}×`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-line pt-4">
        {song ? (
          <Button variant="danger" onClick={remove}>
            <Trash2 className="size-4" /> Supprimer
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onDone}>
            Annuler
          </Button>
          <Button type="submit" disabled={!draft.title.trim()}>
            {song ? 'Enregistrer' : 'Ajouter'}
          </Button>
        </div>
      </div>
    </form>
  )
}
