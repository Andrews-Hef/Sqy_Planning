import type { Song } from '@rassemble/shared'
import { CheckCircle2, FileUp, Info } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Modal } from '../../components/ui/Modal'
import { plural } from '../../lib/format'
import { ConnectionError } from '../../lib/http'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { ImportSongRow } from './ImportSongRow'
import { checkImport, fitsInRequest, importPayload, MAX_FILE_BYTES, MAX_FILES, readSongFile, toFileDraft, type FileDraft } from './songImport'

/** Import of songs from text files: everything is read in the browser, checked here, then sent once. */
export function ImportSongsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const songs = useAppStore((s) => s.songs)
  const importSongs = useAppStore((s) => s.importSongs)
  const inputRef = useRef<HTMLInputElement>(null)
  const [drafts, setDrafts] = useState<FileDraft[]>([])
  const [unreadable, setUnreadable] = useState<{ id: string; fileName: string; error: string }[]>([])
  const [expanded, setExpanded] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const { error, setError, saving, save, renew } = useSave()
  /** The library when an import was sent without an answer: compared with it, the same songs are sent again, even if they are saved by now. */
  const [unanswered, setUnanswered] = useState<Song[] | null>(null)
  const [created, setCreated] = useState<number | null>(null)

  const busy = reading || saving
  const library = unanswered ?? songs
  const checks = useMemo(() => checkImport(drafts, library), [drafts, library])
  const count = checks.filter((c) => c.included).length
  const failed = checks.filter((c) => c.errors.length).length + unreadable.length
  const skipped = checks.filter((c) => !c.errors.length && !c.included).length

  const close = () => {
    if (busy) return
    const saved = unanswered ? 'Le dernier envoi est resté sans réponse : des chants sont peut-être enregistrés.' : 'Aucun chant n’a été enregistré.'
    if (drafts.length && created === null && !confirm(`Abandonner l’import ? ${saved}`)) return
    setDrafts([])
    setUnreadable([])
    setExpanded(null)
    setError('')
    setCreated(null)
    setUnanswered(null)
    renew()
    onClose()
  }

  const pick = async (list: FileList | null) => {
    const files = [...(list ?? [])]
    if (!files.length) return
    setError('')
    if (drafts.length + files.length > MAX_FILES) return setError(`${MAX_FILES} fichiers au maximum par import. Aucun fichier n’a été ajouté.`)
    files.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))
    setReading(true)
    const read = await Promise.all(
      files.map(async (f) => {
        const meta = { id: crypto.randomUUID(), fileName: f.name.normalize('NFC') }
        try {
          // One byte past the limit is enough to refuse a large file.
          return { ...meta, ...readSongFile(f.name, new Uint8Array(await f.slice(0, MAX_FILE_BYTES + 1).arrayBuffer())) }
        } catch {
          return { ...meta, error: 'Le fichier n’a pas pu être lu.' }
        }
      }),
    )
    setUnreadable((u) => [...u, ...read.flatMap((r) => ('error' in r ? r : []))])
    setDrafts((d) => [
      ...d,
      ...read.flatMap((r) => ('error' in r ? [] : toFileDraft(r))),
    ])
    setReading(false)
  }

  const update = (id: string, patch: Partial<FileDraft>) => setDrafts((d) => d.map((x) => (x.id === id ? { ...x, ...patch } : x)))

  const submit = async () => {
    const payload = importPayload(drafts, checks)
    await save(async (id) => {
      const request = { id, songs: payload }
      if (!fitsInRequest(request)) throw new Error('Ces chants dépassent 2 Mo au total. Importez-les en plusieurs fois.')
      try {
        setCreated((await importSongs(request)).created)
        setUnanswered(null)
      } catch (err) {
        setUnanswered(err instanceof ConnectionError ? library : null)
        throw err
      }
    })
  }

  const footer =
    created !== null ? (
      <Button onClick={close}>Fermer</Button>
    ) : (
      <>
        <Button variant="secondary" onClick={close} disabled={busy}>
          Annuler
        </Button>
        {drafts.length > 0 && (
          <Button onClick={() => void submit()} disabled={busy || count === 0}>
            <FileUp className="size-4" /> {count ? `Importer ${plural(count, 'chant', 'chants')}` : 'Importer'}
          </Button>
        )}
      </>
    )

  return (
    <Modal open={open} onClose={close} title="Importer des chants" size="lg" footer={footer}>
      {created !== null ? (
        <div className="flex flex-col items-center py-6 text-center" role="status">
          <CheckCircle2 className="mb-3 size-10 text-green-600" />
          <p className="text-lg font-semibold">{plural(created, 'chant importé', 'chants importés')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2 rounded-2xl bg-(--accent)/5 p-3 text-sm text-ink-soft">
            <Info className="mt-0.5 size-4 shrink-0" />
            <p>
              Un fichier texte (.txt) par chant, {MAX_FILES} fichiers et {MAX_FILE_BYTES / 1024} Ko chacun au maximum. Le nom du fichier donne le titre. Une ligne « Couplet 1 », « Refrain » ou « Pont »
              (ou « Verse », « Chorus », « Bridge »), même suivie de « (x2) » ou « (FR) », commence une section ; sans ces lignes, le texte est découpé aux lignes vides. Rien n’est enregistré avant la confirmation.
            </p>
          </div>

          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".txt,text/plain"
            className="hidden"
            aria-label="Fichiers de paroles"
            onChange={(e) => {
              void pick(e.target.files).finally(() => {
                // Lets the same file be picked again.
                if (inputRef.current) inputRef.current.value = ''
              })
            }}
          />
          <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={busy}>
            <FileUp className="size-4" /> {drafts.length || unreadable.length ? 'Ajouter des fichiers' : 'Choisir les fichiers'}
          </Button>

          {error && <ErrorMessage>{error}</ErrorMessage>}

          {(drafts.length > 0 || unreadable.length > 0) && (
            <p role="status" className="text-sm font-medium">
              {plural(count, 'chant à importer', 'chants à importer')}
              {skipped > 0 && ` · ${plural(skipped, 'ignoré', 'ignorés')}`}
              {failed > 0 && ` · ${failed} en erreur`}
            </p>
          )}

          {unreadable.length > 0 && (
            <ul className="divide-y divide-red-100 rounded-2xl border border-red-200 bg-red-50/50 text-sm" aria-label="Fichiers refusés">
              {unreadable.map((u) => (
                <li key={u.id} className="px-3 py-2">
                  <span className="font-medium break-all">{u.fileName}</span>
                  <p className="text-red-700">{u.error}</p>
                </li>
              ))}
            </ul>
          )}

          {drafts.length > 0 && (
            <ul className="space-y-3" aria-label="Chants lus">
              {drafts.map((d, i) => (
                <ImportSongRow key={d.id} draft={d} check={checks[i]} disabled={busy} expanded={expanded === d.id} onToggle={() => setExpanded(expanded === d.id ? null : d.id)} onChange={(patch) => update(d.id, patch)} />
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  )
}
