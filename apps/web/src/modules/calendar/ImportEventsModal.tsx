import type { EventImportPreview, EventImportRow, ImportResult } from '@rassemble/shared'
import { CheckCircle2, Copy, Download, FileUp, Info, RotateCw } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Modal } from '../../components/ui/Modal'
import { Tabs } from '../../components/ui/Tabs'
import { api } from '../../lib/api'
import { CSV_ACCEPT, readCsvFile } from '../../lib/csvFile'
import { downloadCsv } from '../../lib/download'
import { cn, formatLongDate, formatTimes, plural } from '../../lib/format'
import { ApiError } from '../../lib/http'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { EVENT_CATEGORIES } from './calendarUtils'

type Tab = EventImportRow['status']

const countOf = (rows: EventImportRow[], status: Tab) => rows.filter((r) => r.status === status).length

/** Import of events from a CSV file: preview, then one all-or-nothing write. */
export function ImportEventsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const importEvents = useAppStore((s) => s.importEvents)
  const inputRef = useRef<HTMLInputElement>(null)
  /** Id of the latest preview request. */
  const request = useRef(0)

  const [file, setFile] = useState<{ name: string; data: string } | null>(null)
  const [preview, setPreview] = useState<EventImportPreview | null>(null)
  /** The API did not answer: asking the same thing again may work. */
  const [canRetry, setCanRetry] = useState(false)
  const [include, setInclude] = useState<Set<number>>(new Set())
  const [tab, setTab] = useState<Tab>('ready')
  const [reading, setReading] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const { error, setError, saving, save, renew } = useSave()

  const reset = () => {
    request.current++
    setFile(null)
    setPreview(null)
    setCanRetry(false)
    setInclude(new Set())
    setReading(false)
    setResult(null)
    setError('')
    renew()
    // Lets the same file be picked again, once corrected.
    if (inputRef.current) inputRef.current.value = ''
  }

  const close = () => {
    // Its result would be lost.
    if (saving) return
    reset()
    onClose()
  }

  /** Only the latest answer is kept. */
  const runPreview = async (data: string) => {
    const id = ++request.current
    setReading(true)
    setCanRetry(false)
    setInclude(new Set())
    try {
      const received = await api.events.previewImport({ file: data })
      if (id !== request.current) return
      setPreview(received)
      setTab((['error', 'duplicate'] as const).find((s) => countOf(received.rows, s)) ?? 'ready')
    } catch (err) {
      if (id !== request.current) return
      setPreview(null)
      setError((err as Error).message)
      setCanRetry(!(err instanceof ApiError) || err.status >= 500)
    } finally {
      if (id === request.current) setReading(false)
    }
  }

  const pick = async (f: File | undefined) => {
    // Some browsers say so when the choice is cancelled.
    if (!f) return
    reset()
    const read = await readCsvFile(f)
    if ('error' in read) return setError(read.error)
    setFile({ name: f.name, data: read.data })
    await runPreview(read.data)
  }

  const submit = async () => {
    if (!file) return
    await save(async (id) => {
      try {
        setResult(await importEvents({ id, file: file.data, includeDuplicates: [...include] }))
      } catch (err) {
        // The calendar has changed since the preview, perhaps by a first try: look again, and tick again.
        if (err instanceof ApiError && err.status < 500) void runPreview(file.data)
        throw err
      }
    })
  }

  const template = async () => {
    try {
      downloadCsv(await api.events.importTemplate(), 'modele-import-evenements.csv')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const toggle = (line: number, checked: boolean) =>
    setInclude((s) => {
      const next = new Set(s)
      if (checked) next.add(line)
      else next.delete(line)
      return next
    })

  const all = preview?.rows ?? []
  const errors = countOf(all, 'error')
  const toCheck = all.filter((r) => r.status === 'ready' && r.warnings.length).length
  const toImport = countOf(all, 'ready') + include.size
  const rows = all.filter((r) => r.status === tab)

  const footer = result ? (
    <Button onClick={close}>Fermer</Button>
  ) : (
    <>
      <Button variant="secondary" onClick={close} disabled={saving}>
        Annuler
      </Button>
      {file && (
        <Button onClick={() => void submit()} disabled={errors > 0 || toImport === 0 || reading || saving}>
          <FileUp className="size-4" /> {toImport ? `Créer ${plural(toImport, 'événement')}` : 'Créer les événements'}
        </Button>
      )}
    </>
  )

  return (
    <Modal open={open} onClose={close} title="Importer des événements" size="lg" footer={footer}>
      {result ? (
        <div className="flex flex-col items-center py-6 text-center" role="status">
          <CheckCircle2 className="mb-3 size-10 text-green-600" />
          <p className="text-lg font-semibold">{plural(result.created, 'événement créé', 'événements créés')}</p>
          {result.skippedDuplicates > 0 && <p className="mt-1 text-sm text-ink-soft">{plural(result.skippedDuplicates, 'doublon probable ignoré', 'doublons probables ignorés')}.</p>}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex gap-2 rounded-2xl bg-(--accent)/5 p-3 text-sm text-ink-soft">
            <Info className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 space-y-2">
              <p>
                Remplissez le modèle dans un tableur, une ligne par événement, puis enregistrez-le en CSV. <strong className="font-semibold text-ink">Titre, date et heure de début sont obligatoires.</strong> Pour un événement de
                plusieurs jours, mettez une ligne par jour.
              </p>
              <p>
                Dates : 16/01/2027. Heures : 19:30 ou 19h30. Catégories : {Object.values(EVENT_CATEGORIES).map((c) => c.label).join(', ')}.
              </p>
              <p>L’import ne réserve aucune salle et n’ouvre aucune inscription : complétez ensuite chaque événement si besoin. Rien n’est enregistré avant la confirmation.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input ref={inputRef} type="file" accept={CSV_ACCEPT} hidden aria-label="Fichier d’événements" onChange={(e) => void pick(e.target.files?.[0])} />
            <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={saving}>
              <FileUp className="size-4" /> {file ? 'Choisir un autre fichier' : 'Choisir un fichier'}
            </Button>
            <Button variant="ghost" onClick={() => void template()}>
              <Download className="size-4" /> Télécharger le modèle
            </Button>
          </div>

          {file && (
            <p role="status" className="text-sm wrap-anywhere text-ink-soft">
              <span className="font-medium text-ink">{file.name}</span>
              {reading ? ' · lecture…' : preview && ` · ${plural(all.length, 'ligne')}`}
            </p>
          )}

          {error && <ErrorMessage>{error}</ErrorMessage>}
          {canRetry && file && (
            <Button
              variant="secondary"
              onClick={() => {
                setError('')
                void runPreview(file.data)
              }}
              disabled={reading}
            >
              <RotateCw className="size-4" /> Réessayer
            </Button>
          )}

          {preview && (
            <fieldset disabled={saving} className="min-w-0" aria-labelledby="import-events-preview">
              <h3 id="import-events-preview" className="mb-2 font-semibold">
                Aperçu
              </h3>
              {preview.notices.map((n) => (
                <p key={n} className="mb-3 text-sm wrap-anywhere text-amber-800">
                  {n}
                </p>
              ))}
              {errors > 0 && <p className="mb-3 text-sm text-red-700">Corrigez le fichier puis choisissez-le à nouveau : rien n’est créé tant qu’une ligne est en erreur.</p>}
              {errors === 0 && toCheck > 0 && <p className="mb-3 text-sm text-amber-800">{plural(toCheck, 'ligne prête est à vérifier', 'lignes prêtes sont à vérifier')} : une remarque est écrite dessous.</p>}
              <Tabs
                label="Lignes du fichier"
                tabs={[
                  { id: 'ready', label: 'Prêtes', count: countOf(all, 'ready'), activeClassName: 'bg-green-600' },
                  { id: 'error', label: 'En erreur', count: errors, activeClassName: 'bg-red-600' },
                  { id: 'duplicate', label: 'Doublons probables', count: countOf(all, 'duplicate'), activeClassName: 'bg-amber-500' },
                ]}
                value={tab}
                onChange={setTab}
              >
                {tab === 'duplicate' && rows.length > 0 && (
                  <p className="mb-3 text-sm text-ink-soft">Ignorés par défaut. Cochez une ligne pour créer quand même l’événement ; celui qui existe n’est jamais modifié.</p>
                )}
                <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-2xl border border-line">
                  {rows.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-soft">Aucune ligne.</li>}
                  {rows.map((r) => (
                    <PreviewRow key={r.line} row={r} checked={include.has(r.line)} onToggle={(checked) => toggle(r.line, checked)} />
                  ))}
                </ul>
              </Tabs>
            </fieldset>
          )}
        </div>
      )}
    </Modal>
  )
}

function PreviewRow({ row: { line, status, event, errors, warnings, duplicateOf }, checked, onToggle }: { row: EventImportRow; checked: boolean; onToggle: (checked: boolean) => void }) {
  const category = event.category && EVENT_CATEGORIES[event.category]
  return (
    <li className="flex items-start gap-3 px-3 py-2.5 text-sm">
      {status === 'duplicate' && <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-(--accent)" aria-label={`Créer quand même la ligne ${line}`} checked={checked} onChange={(e) => onToggle(e.target.checked)} />}
      <div className="min-w-0 flex-1 wrap-anywhere">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-xs text-ink-soft">Ligne {line}</span>
          <span className="font-semibold">{event.title || 'Sans titre'}</span>
          {category && <span className={cn('rounded-full border px-2 py-0.5 text-xs font-semibold', category.chip)}>{category.label}</span>}
        </div>
        {event.start && (
          <p className="text-ink-soft">
            {formatLongDate(event.start)} · {formatTimes(event.start, event.durationMin ?? 0)}
            {event.location && ` · ${event.location}`}
          </p>
        )}
        {[...errors.map((text) => ({ text, color: 'text-red-700' })), ...warnings.map((text) => ({ text, color: 'text-amber-800' }))].map(({ text, color }) => (
          <p key={text} className={cn('mt-1', color)}>
            {text}
          </p>
        ))}
        {duplicateOf && (
          <p className="mt-1 flex items-center gap-1.5 text-amber-700">
            <Copy className="size-3.5 shrink-0" />
            Même titre et même horaire {duplicateOf.line ? `que la ligne ${duplicateOf.line} du fichier` : 'qu’un événement de l’agenda'}
          </p>
        )}
      </div>
    </li>
  )
}
