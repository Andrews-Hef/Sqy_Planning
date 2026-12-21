import type { ImportField, ImportMapping, ImportPreview, ImportResult, ImportRow } from '@rassemble/shared'
import { AlertTriangle, CheckCircle2, Copy, Download, FileUp, Info } from 'lucide-react'
import { useRef, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Field, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { api } from '../../lib/api'
import { downloadCsv } from '../../lib/download'
import { cn } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'

const MAX_BYTES = 1024 * 1024

const FIELDS: { field: ImportField; label: string }[] = [
  { field: 'firstName', label: 'Prénom *' },
  { field: 'lastName', label: 'Nom *' },
  { field: 'gender', label: 'Genre' },
  { field: 'email', label: 'E-mail' },
  { field: 'phone', label: 'Téléphone' },
  { field: 'address', label: 'Adresse' },
  { field: 'city', label: 'Ville' },
  { field: 'birthdate', label: 'Date de naissance' },
  { field: 'status', label: 'Statut' },
  { field: 'tags', label: 'Tags' },
  { field: 'joinedAt', label: 'Arrivé(e) le' },
  { field: 'notes', label: 'Notes' },
]

const ENCODING_LABEL: Record<ImportPreview['encoding'], string> = { 'utf-8': 'UTF-8', 'windows-1252': 'Windows-1252', 'utf-16': 'UTF-16' }

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

type Tab = ImportRow['status']

/** Import of fiches from a CSV file: mapping, preview, then one all-or-nothing write. */
export function ImportPeopleModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const importPeople = useAppStore((s) => s.importPeople)
  const inputRef = useRef<HTMLInputElement>(null)
  /** Id of the latest preview request. */
  const request = useRef(0)

  const [file, setFile] = useState<{ name: string; data: string } | null>(null)
  const [mapping, setMapping] = useState<ImportMapping | undefined>()
  const [defaultGender, setDefaultGender] = useState<'' | 'F' | 'M'>('')
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [include, setInclude] = useState<Set<number>>(new Set())
  const [tab, setTab] = useState<Tab>('ready')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)

  const reset = () => {
    request.current++
    setBusy(false)
    setFile(null)
    setMapping(undefined)
    setDefaultGender('')
    setPreview(null)
    setInclude(new Set())
    setError('')
    setResult(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const close = () => {
    reset()
    onClose()
  }

  /** Ask the API for the preview; only the latest answer is kept. */
  const runPreview = (next: { file: { name: string; data: string }; mapping?: ImportMapping; defaultGender: '' | 'F' | 'M' }) => {
    const id = ++request.current
    setBusy(true)
    api.people
      .previewImport({ file: next.file.data, mapping: next.mapping, ...(next.defaultGender && { defaultGender: next.defaultGender }) })
      .then((p) => {
        if (id !== request.current) return
        setPreview(p)
        setError('')
        setMapping(p.mapping)
        setTab(p.counts.error ? 'error' : p.counts.duplicate ? 'duplicate' : 'ready')
      })
      .catch((err: Error) => {
        if (id !== request.current) return
        setPreview(null)
        setError(err.message)
      })
      .finally(() => id === request.current && setBusy(false))
  }

  const pick = async (f: File | undefined) => {
    reset()
    if (!f) return
    if (f.size > MAX_BYTES) return setError('Le fichier dépasse 1 Mo. Découpez-le en plusieurs fichiers.')
    const next = { name: f.name, data: toBase64(await f.arrayBuffer()) }
    setFile(next)
    runPreview({ file: next, defaultGender: '' })
  }

  const setColumn = (field: ImportField, value: string) => {
    if (!file) return
    const next = { ...mapping, [field]: value === '' ? null : Number(value) }
    setInclude(new Set())
    setMapping(next)
    runPreview({ file, mapping: next, defaultGender })
  }

  const changeDefaultGender = (value: '' | 'F' | 'M') => {
    setDefaultGender(value)
    if (file) runPreview({ file, mapping, defaultGender: value })
  }

  const toImport = preview ? preview.counts.ready + preview.rows.filter((r) => r.status === 'duplicate' && include.has(r.line)).length : 0
  const mapped = mapping?.firstName != null && mapping?.lastName != null
  const canImport = !!preview && mapped && preview.counts.error === 0 && toImport > 0 && !busy

  const submit = async () => {
    if (!file || !mapping) return
    setBusy(true)
    setError('')
    try {
      setResult(await importPeople({ file: file.data, mapping, ...(defaultGender && { defaultGender }), includeDuplicates: [...include] }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const template = async () => {
    try {
      downloadCsv(await api.people.importTemplate(), 'modele-import-personnes.csv')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const footer = result ? (
    <Button onClick={close}>Fermer</Button>
  ) : (
    <>
      <Button variant="secondary" onClick={close}>
        Annuler
      </Button>
      {file && (
        <Button onClick={submit} disabled={!canImport}>
          <FileUp className="size-4" /> {toImport > 1 ? `Créer ${toImport} fiches` : toImport === 1 ? 'Créer 1 fiche' : 'Créer les fiches'}
        </Button>
      )}
    </>
  )

  const rows = preview?.rows.filter((r) => r.status === tab) ?? []

  return (
    <Modal open={open} onClose={close} title="Importer des personnes" size="lg" footer={footer}>
      {result ? (
        <div className="flex flex-col items-center py-6 text-center" role="status">
          <CheckCircle2 className="mb-3 size-10 text-green-600" />
          <p className="text-lg font-semibold">
            {result.created} fiche{result.created > 1 ? 's' : ''} créée{result.created > 1 ? 's' : ''}
          </p>
          {result.skippedDuplicates > 0 && (
            <p className="mt-1 text-sm text-ink-soft">
              {result.skippedDuplicates} doublon{result.skippedDuplicates > 1 ? 's' : ''} probable{result.skippedDuplicates > 1 ? 's' : ''} ignoré{result.skippedDuplicates > 1 ? 's' : ''}.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex gap-2 rounded-xl bg-slate-50 p-3 text-sm text-ink-soft">
            <Info className="mt-0.5 size-4 shrink-0" />
            <p>
              Fichier CSV (virgules ou points-virgules), 1 000 lignes et 1 Mo au maximum. Dates au format JJ/MM/AAAA ou AAAA-MM-JJ. L’import crée seulement des fiches : aucun accès à
              l’application, aucune invitation. Rien n’est enregistré avant la confirmation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input ref={inputRef} type="file" accept=".csv,text/csv" className="sr-only" id="import-file" onChange={(e) => void pick(e.target.files?.[0])} />
            <Button variant="secondary" onClick={() => inputRef.current?.click()}>
              <FileUp className="size-4" /> {file ? 'Choisir un autre fichier' : 'Choisir un fichier'}
            </Button>
            <Button variant="ghost" onClick={template}>
              <Download className="size-4" /> Télécharger le modèle
            </Button>
          </div>

          {file && (
            <p className="text-sm text-ink-soft">
              <span className="font-medium text-ink">{file.name}</span>
              {preview && ` · ${preview.rows.length || '—'} ligne${preview.rows.length > 1 ? 's' : ''} · ${ENCODING_LABEL[preview.encoding]} · séparateur « ${preview.delimiter} »`}
            </p>
          )}

          {error && (
            <p role="alert" className="flex gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
            </p>
          )}

          {preview && mapping && (
            <section aria-labelledby="import-mapping">
              <h3 id="import-mapping" className="mb-2 font-semibold">
                Correspondance des colonnes
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {FIELDS.map(({ field, label }) => (
                  <Field key={field} label={label}>
                    <Select aria-label={`Colonne pour ${label.replace(' *', '')}`} value={mapping[field] ?? ''} onChange={(e) => setColumn(field, e.target.value)}>
                      <option value="">— Ne pas importer —</option>
                      {preview.headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `Colonne ${i + 1}`}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ))}
                <Field label="Genre si non renseigné">
                  <Select value={defaultGender} onChange={(e) => changeDefaultGender(e.target.value as '' | 'F' | 'M')}>
                    <option value="">— Aucun (ligne en erreur) —</option>
                    <option value="F">Femme</option>
                    <option value="M">Homme</option>
                  </Select>
                </Field>
              </div>
              {!mapped && <p className="mt-2 text-sm text-red-600">Associez une colonne au prénom et une au nom.</p>}
            </section>
          )}

          {preview && mapped && (
            <section aria-labelledby="import-preview">
              <h3 id="import-preview" className="mb-2 font-semibold">
                Aperçu
              </h3>
              <div role="tablist" aria-label="Lignes du fichier" className="mb-3 flex flex-wrap gap-2">
                {(
                  [
                    ['ready', 'Prêtes', preview.counts.ready, 'border-green-600 bg-green-600'],
                    ['error', 'En erreur', preview.counts.error, 'border-red-600 bg-red-600'],
                    ['duplicate', 'Doublons probables', preview.counts.duplicate, 'border-amber-500 bg-amber-500'],
                  ] as const
                ).map(([key, label, count, on]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-sm font-semibold transition',
                      tab === key ? cn(on, 'text-white') : 'border-line bg-white text-ink-soft hover:border-slate-300',
                    )}
                  >
                    {label} <span className="ml-1 text-xs opacity-80">{count}</span>
                  </button>
                ))}
              </div>

              {preview.counts.error > 0 && (
                <p className="mb-3 text-sm text-red-700">Corrigez le fichier (ou la correspondance) puis choisissez-le à nouveau : rien n’est créé tant qu’une ligne est en erreur.</p>
              )}
              {tab === 'duplicate' && rows.length > 0 && (
                <p className="mb-3 text-sm text-ink-soft">Ignorés par défaut. Cochez une ligne pour créer quand même une nouvelle fiche ; la fiche existante n’est jamais modifiée.</p>
              )}

              <ul role="tabpanel" className="max-h-80 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {rows.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-soft">Aucune ligne.</li>}
                {rows.map((r) => (
                  <li key={r.line} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                    {r.status === 'duplicate' && (
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-(--accent)"
                        aria-label={`Créer quand même la ligne ${r.line}`}
                        checked={include.has(r.line)}
                        onChange={(e) =>
                          setInclude((s) => {
                            const next = new Set(s)
                            if (e.target.checked) next.add(r.line)
                            else next.delete(r.line)
                            return next
                          })
                        }
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="text-xs text-slate-400">Ligne {r.line}</span>
                        <span className="font-semibold">{[r.person.firstName, r.person.lastName].filter(Boolean).join(' ') || 'Sans nom'}</span>
                        {r.person.email && <span className="truncate text-ink-soft">{r.person.email}</span>}
                      </div>
                      {r.errors.length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-red-700">
                          {r.errors.map((e) => (
                            <li key={e}>{e}</li>
                          ))}
                        </ul>
                      )}
                      {r.duplicateOf && (
                        <p className="mt-1 flex items-center gap-1.5 text-amber-700">
                          <Copy className="size-3.5" />
                          {r.duplicateOf.reason === 'email' ? 'Même e-mail que' : 'Même nom que'} {r.duplicateOf.name}
                          {r.duplicateOf.line ? ` (ligne ${r.duplicateOf.line} du fichier)` : ' (fiche existante)'}
                        </p>
                      )}
                    </div>
                    {r.status === 'ready' && <Badge tone="green">Prête</Badge>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Modal>
  )
}
