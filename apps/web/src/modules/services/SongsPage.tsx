import { ReferenceLink } from '../../app/ReferenceLink'
import type { FullSong, Song, SongInput, SongSection } from '@rassemble/shared'
import { AlertTriangle, ClipboardList, Download, ExternalLink, FileUp, Music, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input } from '../../components/ui/Field'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { LinksEditor } from '../../components/ui/LinksEditor'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { SearchInput } from '../../components/ui/SearchInput'
import { changesSince } from '../../lib/changes'
import { downloadBlob } from '../../lib/download'
import { formatDateYear, isUpcoming, normalize, plural } from '../../lib/format'
import { cleanLinks, linkError, newLink, type LinkDraft } from '../../lib/links'
import { usePastPlans } from '../../lib/useHistory'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { keyError } from './chords'
import { ArrangementsPanel } from './ArrangementsPanel'
import { ImportSongsModal } from './ImportSongsModal'
import { ServicesNav } from './ServicesNav'
import { isWebLink, MAX_SONG_LINKS } from './songArrangements'
import { SongFiles } from './SongFiles'
import { SongLinks } from './SongLinks'
import { SongSectionsEditor } from './SongSectionsEditor'
import { fromDraft, hasText, lyricsFileName, sectionLabel, similarTitles, songToText, toDraft, type DraftSection } from './songText'
import { songUsage, type Usage } from './songUsage'
import { useSongLyrics } from './useSongLyrics'

type Draft = Omit<SongInput, 'sections' | 'links'> & { sections: DraftSection[]; links: LinkDraft[] }

const emptyDraft = (): Draft => ({ title: '', author: '', key: '', ccli: '', link: '', links: [], sections: [toDraft({ type: 'couplet', number: 1, text: '' })] })

/** "Paroles manquantes": songs saved before sections existed may have no lyrics. */
const MissingLyrics = () => (
  <Badge tone="amber">
    <AlertTriangle className="size-3" /> Paroles manquantes
  </Badge>
)

export function SongsPage() {
  const songs = useAppStore((s) => s.songs)
  const plans = useAppStore((s) => s.plans)
  const history = usePastPlans()
  const usage = useMemo(() => songUsage(plans), [plans])
  const [query, setQuery] = useState('')
  // The song sheet opens on reading; `edit`, the whole song as it is then, switches it to the form.
  const [open, setOpen] = useState<{ id: string | 'new'; edit?: FullSong } | null>(null)
  const current = open && open.id !== 'new' ? songs.find((x) => x.id === open.id) : undefined
  const lyrics = useSongLyrics(current?.id)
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
            <ButtonLink variant="secondary" to="/services/songs/report">
              <ClipboardList className="size-4" /> Rapport
            </ButtonLink>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              <FileUp className="size-4" /> Importer
            </Button>
            <Button onClick={() => setOpen({ id: 'new' })}>
              <Plus className="size-4" /> Nouveau chant
            </Button>
          </div>
        }
      />

      <SearchInput className="mb-4 max-w-md" placeholder="Rechercher un titre ou un auteur…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Rechercher un chant" />

      {history.error && <HistoryPending error={history.error} retry={history.retry} />}
      <Card>
        {visible.length === 0 ? (
          <EmptyState icon={<Music className="size-6" />} title={songs.length === 0 ? 'Aucun chant pour l’instant' : 'Aucun résultat'}>
            {songs.length === 0 && 'Ajoutez les chants de votre répertoire pour les retrouver dans les déroulés.'}
          </EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs text-ink-soft">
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
                  <tr key={song.id} className="cursor-pointer transition hover:bg-(--accent)/5" onClick={() => setOpen({ id: song.id })}>
                    <td className="px-5 py-3 wrap-anywhere">
                      <button type="button" className="text-left font-medium hover:underline" onClick={() => setOpen({ id: song.id })}>
                        {song.title}
                      </button>
                      {(song.author || !song.hasLyrics) && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                          {song.author}
                          {!song.hasLyrics && <MissingLyrics />}
                        </div>
                      )}
                    </td>
                    <td className="hidden px-3 py-3 sm:table-cell">{song.key || '—'}</td>
                    <td className="hidden px-3 py-3 text-ink-soft md:table-cell">
                      {!history.ready ? '…' : last ? formatDateYear(last.plan.date) : 'Jamais'}
                      {next && <div className="text-xs text-(--accent)">Prévu le {formatDateYear(next.plan.date)}</div>}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap tabular-nums">{history.ready ? `${uses.filter((u) => !isUpcoming(u.plan.date)).length} fois` : '…'}</td>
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
        {current && open?.edit && <SongForm song={current} opened={open.edit} songs={songs} uses={usage.get(current.id) ?? []} onDone={() => setOpen({ id: current.id })} onRemoved={history.ready ? close : undefined} />}
        {current && !open?.edit && <SongSheet song={current} uses={usage.get(current.id) ?? []} history={history} lyrics={lyrics} onEdit={(sections) => setOpen({ id: current.id, edit: { ...current, sections } })} />}
      </Modal>

      <ImportSongsModal open={importing} onClose={() => setImporting(false)} />
    </>
  )
}

function downloadLyrics(title: string, sections: SongSection[]) {
  downloadBlob(new Blob([songToText({ sections }) + '\n'], { type: 'text/plain;charset=utf-8' }), lyricsFileName(title))
}

function History({ uses, history }: { uses: Usage[]; history: ReturnType<typeof usePastPlans> }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">Historique</h3>
      {!history.ready ? (
        <HistoryPending error={history.error} retry={history.retry} />
      ) : uses.length === 0 ? (
        <p className="text-sm text-ink-soft">Ce chant n’a encore été prévu dans aucun plan.</p>
      ) : (
        <ul className="max-h-40 divide-y divide-line overflow-y-auto rounded-xl border border-line text-sm">
          {uses.map(({ plan, count }) => (
            <li key={plan.id} className="flex flex-wrap items-center justify-between gap-x-2 px-3 py-2">
              <ReferenceLink permission="planning" to={`/services/plans/${plan.id}`} className="min-w-0 break-words hover:underline">
                {plan.title}
              </ReferenceLink>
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

interface SongSheetProps {
  song: Song
  uses: Usage[]
  history: ReturnType<typeof usePastPlans>
  lyrics: ReturnType<typeof useSongLyrics>
  onEdit: (sections: SongSection[]) => void
}

/** Song sheet: details, lyrics by section, arrangements, download, history. Neither form nor file before the lyrics are there. */
export function SongSheet({ song, uses, history, lyrics, onEdit }: SongSheetProps) {
  const details = [song.author, song.ccli && `CCLI ${song.ccli}`].filter(Boolean)
  const { sections } = lyrics
  const shown = sections?.filter(hasText) ?? []
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
        {details.map((d) => (
          <span key={d} className="min-w-0">
            {d}
          </span>
        ))}
      </div>

      <SongLinks song={song} />

      {!sections ? (
        <HistoryPending error={lyrics.error} retry={lyrics.retry} />
      ) : shown.length === 0 ? (
        <div className="space-y-2 rounded-2xl border border-dashed border-amber-300 bg-amber-50/50 px-4 py-4 text-sm">
          <MissingLyrics />
          <p className="text-ink-soft">Ce chant a été enregistré sans paroles. Modifiez-le pour les ajouter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {shown.map((s, i) => (
            <section key={i}>
              <h3 className="mb-1 text-xs font-semibold text-(--accent)">{sectionLabel(s)}</h3>
              <p className="text-sm whitespace-pre-wrap">{s.text}</p>
            </section>
          ))}
        </div>
      )}

      <ArrangementsPanel song={song} />

      <SongFiles songId={song.id} canManage />

      <History uses={uses} history={history} />

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={() => downloadLyrics(song.title, shown)} disabled={shown.length === 0}>
          <Download className="size-4" /> Télécharger les paroles
        </Button>
        <Button onClick={() => sections && onEdit(sections)} disabled={!sections}>
          <Pencil className="size-4" /> Modifier
        </Button>
      </div>
    </div>
  )
}

/**
 * To change a song: `song` follows what others save meanwhile, `opened` is the same as it was when the form opened,
 * with its lyrics, and what is sent is compared with it. Neither for a new song.
 */
type Edited = { song: Song; opened: FullSong } | { song?: undefined; opened?: undefined }

type SongFormProps = Edited & {
  songs: Song[]
  uses: Usage[]
  onDone: () => void
  /** Without it, the song cannot be deleted (yet). */
  onRemoved?: () => void
}

/** The main link is checked by the API only, whose message is shown here. */
export function SongForm({ song, opened, songs, uses, onDone, onRemoved }: SongFormProps) {
  const addSong = useAppStore((s) => s.addSong)
  const updateSong = useAppStore((s) => s.updateSong)
  const removeSong = useAppStore((s) => s.removeSong)
  const [draft, setDraft] = useState<Draft>(() => (opened ? { ...opened, sections: opened.sections.map(toDraft), links: opened.links.map(newLink) } : emptyDraft()))
  const { error, setError, saving, save } = useSave()
  const set = (k: keyof Omit<Draft, 'sections' | 'links'>, v: string) => setDraft((d) => ({ ...d, [k]: v }))
  // A song saved before sections existed may stay without lyrics; any other song needs some (the API checks it too).
  const lyricsRequired = !song || song.hasLyrics
  // The key and the link are those of the default arrangement.
  const several = song !== undefined && song.arrangements.length > 1
  const similar = useMemo(() => similarTitles(draft.title, songs, song?.id), [draft.title, songs, song?.id])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft.title.trim()) return setError('Le titre est obligatoire.')
    const wrongKey = keyError(draft.key, opened?.key)
    if (wrongKey) return setError(wrongKey)
    if (draft.links.some((l) => linkError(l, false))) return setError('Corrigez les liens signalés, ou retirez-les.')
    const sections = draft.sections.filter(hasText).map(fromDraft)
    if (lyricsRequired && !sections.length) return setError('Ajoutez au moins une section avec des paroles.')
    const clean = { title: draft.title.trim(), author: draft.author.trim(), key: draft.key.trim(), ccli: draft.ccli.trim(), link: draft.link.trim(), links: cleanLinks(draft.links), sections }
    if (await save((id) => (opened ? updateSong(opened.id, changesSince(opened, clean)) : addSong(clean, id)))) onDone()
  }

  const remove = () => {
    if (!song) return
    const n = uses.length
    const warn = n ? ` Il est utilisé dans ${plural(n, 'plan')} : ces éléments garderont leur titre.` : ''
    if (!confirm(`Supprimer « ${song.title} » de la bibliothèque ?${warn}`)) return
    removeSong(song.id)
    onRemoved?.()
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Field label="Titre">
            <Input autoFocus value={draft.title} onChange={(e) => set('title', e.target.value)} maxLength={200} required aria-describedby={similar.length ? 'similar-titles' : undefined} />
          </Field>
          {similar.length > 0 && (
            <p id="similar-titles" role="status" className="mt-1.5 flex items-start gap-1.5 rounded-xl bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
              <AlertTriangle className="mt-px size-3.5 shrink-0" />
              <span className="min-w-0">
                Titre proche déjà dans la bibliothèque : {similar.map((x) => `« ${x.title} »`).join(', ')}. Vérifiez qu’il ne s’agit pas du même chant.
              </span>
            </p>
          )}
        </div>
        <Field label={several ? 'Tonalité par défaut' : 'Tonalité'}>
          <Input value={draft.key} onChange={(e) => set('key', e.target.value)} maxLength={20} placeholder="Sol, Ré, La…" />
        </Field>
        <Field label="Auteur" className="sm:col-span-2">
          <Input value={draft.author} onChange={(e) => set('author', e.target.value)} maxLength={200} />
        </Field>
        <Field label="N° CCLI">
          <Input value={draft.ccli} onChange={(e) => set('ccli', e.target.value)} maxLength={20} inputMode="numeric" />
        </Field>
      </div>
      <Field label={several ? 'Lien de l’arrangement par défaut' : 'Lien (vidéo, partition, enregistrement)'}>
        <div className="flex gap-2">
          <Input type="url" value={draft.link} onChange={(e) => set('link', e.target.value)} maxLength={500} placeholder="https://…" />
          {isWebLink(draft.link) && (
            <a href={draft.link} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-xl border border-line px-3 text-ink-soft hover:text-ink" aria-label="Ouvrir le lien">
              <ExternalLink className="size-4" />
            </a>
          )}
        </div>
      </Field>
      <LinksEditor legend="Autres liens" links={draft.links} onChange={(links) => setDraft((d) => ({ ...d, links }))} max={MAX_SONG_LINKS} placeholder="Partition, vidéo…" />

      {song && !song.hasLyrics && (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <MissingLyrics /> Vous pouvez enregistrer ce chant sans paroles, ou les ajouter ci-dessous.
        </p>
      )}
      <SongSectionsEditor sections={draft.sections} onChange={(sections) => setDraft((d) => ({ ...d, sections }))} />

      {error && <ErrorMessage>{error}</ErrorMessage>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        {song ? (
          <Button variant="danger" onClick={remove} disabled={!onRemoved}>
            <Trash2 className="size-4" /> Supprimer
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onDone}>
            Annuler
          </Button>
          <Button type="submit" disabled={saving}>{song ? 'Enregistrer' : 'Ajouter'}</Button>
        </div>
      </div>
    </form>
  )
}
