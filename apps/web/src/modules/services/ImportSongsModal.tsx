import type { SongImportInput } from '@rassemble/shared'
import { CheckCircle2, ChevronDown, Copy, FileUp, Info } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { cn } from '../../lib/format'
import type { TextEncoding } from '../../lib/textFile'
import { useAppStore } from '../../store/useAppStore'
import { SongSectionsEditor } from './SongSectionsEditor'
import { canSplitMore, checkImport, MAX_FILE_BYTES, MAX_FILES, MAX_REQUEST_BYTES, readSongFile, splitSong, type ImportCheck } from './songImport'
import { fromDraft, hasText, sectionLabel, toDraft, type DraftSection } from './songText'

interface FileDraft {
  id: string
  fileName: string
  encoding: TextEncoding
  text: string
  title: string
  sections: DraftSection[]
  include?: boolean
  splitBlankLines: boolean
  canSplitMore: boolean
  /** Sections changed by hand: splitting again would lose the changes. */
  edited: boolean
}

const ENCODING_LABEL: Record<TextEncoding, string> = { 'utf-8': 'UTF-8', 'utf-16': 'UTF-16', 'windows-1252': 'Windows-1252' }

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`

/** Import of songs from text files: everything is read in the browser, checked here, then sent once. */
export function ImportSongsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const songs = useAppStore((s) => s.songs)
  const importSongs = useAppStore((s) => s.importSongs)
  const inputRef = useRef<HTMLInputElement>(null)
  const [drafts, setDrafts] = useState<FileDraft[]>([])
  const [unreadable, setUnreadable] = useState<{ id: string; fileName: string; error: string }[]>([])
  const [expanded, setExpanded] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<number | null>(null)

  const checks = useMemo(() => checkImport(drafts, songs), [drafts, songs])
  const count = checks.filter((c) => c.included).length
  const failed = checks.filter((c) => c.errors.length).length + unreadable.length
  const skipped = checks.filter((c) => !c.errors.length && !c.included).length

  const close = () => {
    if (busy) return
    if (drafts.length && created === null && !confirm('Abandonner l’import ? Aucun chant n’a été enregistré.')) return
    setDrafts([])
    setUnreadable([])
    setExpanded(null)
    setError('')
    setCreated(null)
    onClose()
  }

  const pick = async (list: FileList | null) => {
    const files = [...(list ?? [])]
    if (!files.length) return
    setError('')
    if (drafts.length + files.length > MAX_FILES) return setError(`${MAX_FILES} fichiers au maximum par import. Aucun fichier n’a été ajouté.`)
    files.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))
    setBusy(true)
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
      ...read.flatMap((r) => ('error' in r ? [] : { ...r, sections: splitSong(r.text).map(toDraft), splitBlankLines: false, canSplitMore: canSplitMore(r.text), edited: false })),
    ])
    setBusy(false)
  }

  const update = (id: string, patch: Partial<FileDraft>) => setDrafts((d) => d.map((x) => (x.id === id ? { ...x, ...patch } : x)))

  const submit = async () => {
    const payload: SongImportInput[] = drafts.flatMap((d, i) =>
      checks[i].included ? { title: d.title.trim(), sections: d.sections.filter(hasText).map(fromDraft), ...(checks[i].duplicates.length > 0 && { allowDuplicate: true }) } : [],
    )
    if (new TextEncoder().encode(JSON.stringify({ songs: payload })).length > MAX_REQUEST_BYTES) return setError('Ces chants dépassent 2 Mo au total. Importez-les en plusieurs fois.')
    setBusy(true)
    setError('')
    try {
      setCreated((await importSongs(payload)).created)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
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
          <div className="flex gap-2 rounded-xl bg-slate-50 p-3 text-sm text-ink-soft">
            <Info className="mt-0.5 size-4 shrink-0" />
            <p>
              Un fichier texte (.txt) par chant, {MAX_FILES} fichiers et {MAX_FILE_BYTES / 1024} Ko chacun au maximum. Le nom du fichier donne le titre. Une ligne « Couplet 1 », « Refrain » ou « Pont »
              (ou « Verse », « Chorus », « Bridge ») commence une section ; sans ces lignes, le texte est découpé aux lignes vides. Rien n’est enregistré avant la confirmation.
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

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          {(drafts.length > 0 || unreadable.length > 0) && (
            <p role="status" className="text-sm font-medium">
              {plural(count, 'chant à importer', 'chants à importer')}
              {skipped > 0 && ` · ${plural(skipped, 'ignoré', 'ignorés')}`}
              {failed > 0 && ` · ${failed} en erreur`}
            </p>
          )}

          {unreadable.length > 0 && (
            <ul className="divide-y divide-red-100 rounded-xl border border-red-200 bg-red-50/50 text-sm" aria-label="Fichiers refusés">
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
                <DraftRow key={d.id} draft={d} check={checks[i]} disabled={busy} expanded={expanded === d.id} onToggle={() => setExpanded(expanded === d.id ? null : d.id)} onChange={(patch) => update(d.id, patch)} />
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  )
}

function DraftRow({
  draft,
  check,
  disabled,
  expanded,
  onToggle,
  onChange,
}: {
  draft: FileDraft
  check: ImportCheck
  disabled: boolean
  expanded: boolean
  onToggle: () => void
  onChange: (patch: Partial<FileDraft>) => void
}) {
  const filled = draft.sections.filter(hasText)

  const split = (splitBlankLines: boolean) => {
    if (draft.edited && !confirm('Redécouper ce chant ? Vos corrections de sections seront perdues.')) return
    onChange({ splitBlankLines, sections: splitSong(draft.text, splitBlankLines).map(toDraft), edited: false })
  }

  return (
    <li className={cn('rounded-xl border p-3', check.errors.length ? 'border-red-200' : check.included ? 'border-line' : 'border-line bg-slate-50')}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-3 size-4 shrink-0 accent-(--accent)"
          aria-label={`Importer « ${draft.title || draft.fileName} »`}
          checked={check.included}
          disabled={disabled || check.errors.length > 0}
          onChange={(e) => onChange({ include: e.target.checked })}
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Input aria-label={`Titre du chant (${draft.fileName})`} value={draft.title} maxLength={200} disabled={disabled} onChange={(e) => onChange({ title: e.target.value })} className="font-medium" />
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
            <span className="break-all">{draft.fileName}</span>
            {draft.encoding !== 'utf-8' && <Badge>{ENCODING_LABEL[draft.encoding]}</Badge>}
          </p>
          {check.errors.map((e) => (
            <p key={e} className="text-sm text-red-700">
              {e}
            </p>
          ))}
          {check.duplicates.length > 0 && (
            <p className="flex items-start gap-1.5 text-sm text-amber-800">
              <Copy className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Doublon probable : {check.duplicates.map((x) => `« ${x.title} » (${x.inLibrary ? 'bibliothèque' : 'autre fichier'})`).join(', ')}.{' '}
                {check.included ? 'Un nouveau chant sera créé quand même.' : 'Ignoré, sauf si vous cochez la case.'}
              </span>
            </p>
          )}
          <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full items-start gap-1.5 py-1 text-left text-sm text-(--accent) hover:underline">
            <ChevronDown className={cn('mt-0.5 size-4 shrink-0 transition', expanded && 'rotate-180')} />
            <span>
              {plural(filled.length, 'section', 'sections')}
              {filled.length > 0 && ` : ${filled.slice(0, 8).map(sectionLabel).join(', ')}${filled.length > 8 ? '…' : ''}`}
            </span>
          </button>
        </div>
      </div>
      {expanded && (
        <fieldset disabled={disabled} className="mt-3 space-y-3 border-t border-line pt-3">
          <legend className="sr-only">Sections de {draft.title || draft.fileName}</legend>
          {draft.canSplitMore && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-(--accent)" checked={draft.splitBlankLines} onChange={(e) => split(e.target.checked)} />
              Couper aussi aux lignes vides
            </label>
          )}
          <SongSectionsEditor sections={draft.sections} onChange={(sections) => onChange({ sections, edited: true })} />
        </fieldset>
      )}
    </li>
  )
}
