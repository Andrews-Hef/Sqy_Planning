import type { Plan, Song } from '@rassemble/shared'
import { AlertTriangle, Download, ExternalLink, FileUp, Music, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field, Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { formatDateYear, isUpcoming, normalize } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { ImportSongsModal } from './ImportSongsModal'
import { ServicesNav } from './ServicesNav'
import { SongSectionsEditor } from './SongSectionsEditor'
import { fromDraft, hasLyrics, hasText, lyricsFileName, sectionLabel, similarTitles, songToText, toDraft, type DraftSection } from './songText'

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

type Draft = Omit<Song, 'id' | 'sections'> & { sections: DraftSection[] }

const emptyDraft = (): Draft => ({ title: '', author: '', key: '', ccli: '', link: '', sections: [toDraft({ type: 'couplet', number: 1, text: '' })] })

/** "Paroles manquantes": songs saved before sections existed may have no lyrics. */
const MissingLyrics = () => (
  <Badge tone="amber">
    <AlertTriangle className="size-3" /> Paroles manquantes
  </Badge>
)

export function SongsPage() {
  const songs = useAppStore((s) => s.songs)
  const usage = useSongUsage()
  const [query, setQuery] = useState('')
  // The song sheet opens on reading; `edit` switches it to the form.
  const [open, setOpen] = useState<{ id: string | 'new'; edit: boolean } | null>(null)
  const current = open && open.id !== 'new' ? songs.find((x) => x.id === open.id) : undefined
  const close = () => setOpen(null)
  const [importing, setImporting] = useState(false)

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
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setImporting(true)}>
              <FileUp className="size-4" /> Importer
            </Button>
            <Button onClick={() => setOpen({ id: 'new', edit: true })}>
              <Plus className="size-4" /> Nouveau chant
            </Button>
          </div>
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
                  <tr key={song.id} className="cursor-pointer transition hover:bg-slate-50" onClick={() => setOpen({ id: song.id, edit: false })}>
                    <td className="px-5 py-3">
                      <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen({ id: song.id, edit: false })}>
                        {song.title}
                      </button>
                      {(song.author || !hasLyrics(song)) && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                          {song.author}
                          {!hasLyrics(song) && <MissingLyrics />}
                        </div>
                      )}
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

      <Modal
        open={open !== null && (open.id === 'new' || current !== undefined)}
        onClose={close}
        title={open?.id === 'new' ? 'Nouveau chant' : open?.edit ? 'Modifier le chant' : (current?.title ?? 'Chant')}
        size="lg"
      >
        {open?.id === 'new' && <SongForm songs={songs} uses={[]} onDone={close} />}
        {current && open?.edit && <SongForm song={current} songs={songs} uses={usage.get(current.id) ?? []} onDone={() => setOpen({ id: current.id, edit: false })} onRemoved={close} />}
        {current && !open?.edit && <SongSheet song={current} uses={usage.get(current.id) ?? []} onEdit={() => setOpen({ id: current.id, edit: true })} />}
      </Modal>

      <ImportSongsModal open={importing} onClose={() => setImporting(false)} />
    </>
  )
}

function downloadLyrics(song: Song) {
  const blob = new Blob([songToText(song) + '\n'], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = lyricsFileName(song.title)
  a.click()
  URL.revokeObjectURL(url)
}

function History({ uses }: { uses: Usage[] }) {
  return (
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
  )
}

/** Read-only song sheet: details, lyrics by section, download, history. */
function SongSheet({ song, uses, onEdit }: { song: Song; uses: Usage[]; onEdit: () => void }) {
  const details = [song.author, song.key && `Tonalité : ${song.key}`, song.ccli && `CCLI ${song.ccli}`].filter(Boolean)
  const sections = song.sections.filter(hasText)
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
        {details.map((d) => (
          <span key={d}>{d}</span>
        ))}
        {song.link && /^https?:\/\//.test(song.link) && (
          <a href={song.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-(--accent) hover:underline">
            <ExternalLink className="size-3.5" /> Lien
          </a>
        )}
      </div>

      {sections.length === 0 ? (
        <div className="space-y-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/50 px-4 py-4 text-sm">
          <MissingLyrics />
          <p className="text-ink-soft">Ce chant a été enregistré sans paroles. Modifiez-le pour les ajouter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {sections.map((s, i) => (
            <section key={i}>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-(--accent) uppercase">{sectionLabel(s)}</h3>
              <p className="text-sm whitespace-pre-wrap">{s.text}</p>
            </section>
          ))}
        </div>
      )}

      <History uses={uses} />

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={() => downloadLyrics(song)} disabled={sections.length === 0}>
          <Download className="size-4" /> Télécharger les paroles
        </Button>
        <Button onClick={onEdit}>
          <Pencil className="size-4" /> Modifier
        </Button>
      </div>
    </div>
  )
}

function SongForm({ song, songs, uses, onDone, onRemoved }: { song?: Song; songs: Song[]; uses: Usage[]; onDone: () => void; onRemoved?: () => void }) {
  const addSong = useAppStore((s) => s.addSong)
  const updateSong = useAppStore((s) => s.updateSong)
  const removeSong = useAppStore((s) => s.removeSong)
  const [draft, setDraft] = useState<Draft>(() => (song ? { ...song, sections: song.sections.map(toDraft) } : emptyDraft()))
  const [error, setError] = useState('')
  const set = (k: keyof Omit<Draft, 'sections'>, v: string) => setDraft((d) => ({ ...d, [k]: v }))
  // A song saved before sections existed may stay without lyrics; any other song needs some (the API checks it too).
  const lyricsRequired = !song || hasLyrics(song)
  const similar = useMemo(() => similarTitles(draft.title, songs, song?.id), [draft.title, songs, song?.id])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.title.trim()) return setError('Le titre est obligatoire.')
    const sections = draft.sections.filter(hasText).map(fromDraft)
    if (lyricsRequired && !sections.length) return setError('Ajoutez au moins une section avec des paroles.')
    const clean = { title: draft.title.trim(), author: draft.author.trim(), key: draft.key.trim(), ccli: draft.ccli.trim(), link: draft.link.trim(), sections }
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
    onRemoved?.()
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Field label="Titre">
            <Input autoFocus value={draft.title} onChange={(e) => set('title', e.target.value)} maxLength={200} required aria-describedby={similar.length ? 'similar-titles' : undefined} />
          </Field>
          {similar.length > 0 && (
            <p id="similar-titles" role="status" className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
              <AlertTriangle className="mt-px size-3.5 shrink-0" />
              <span>
                Titre proche déjà dans la bibliothèque : {similar.map((x) => `« ${x.title} »`).join(', ')}. Vérifiez qu’il ne s’agit pas du même chant.
              </span>
            </p>
          )}
        </div>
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

      {song && !hasLyrics(song) && (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <MissingLyrics /> Vous pouvez enregistrer ce chant sans paroles, ou les ajouter ci-dessous.
        </p>
      )}
      <SongSectionsEditor sections={draft.sections} onChange={(sections) => setDraft((d) => ({ ...d, sections }))} />

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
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
          <Button type="submit">{song ? 'Enregistrer' : 'Ajouter'}</Button>
        </div>
      </div>
    </form>
  )
}
