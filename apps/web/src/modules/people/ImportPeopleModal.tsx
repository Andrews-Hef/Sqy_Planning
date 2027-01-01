import type { ImportField, ImportMapping, ImportPreview, ImportResult, ImportRow, ImportTarget } from '@rassemble/shared'
import { AlertTriangle, CheckCircle2, Copy, Download, FileUp, Info, RotateCw } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Field, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { Tabs } from '../../components/ui/Tabs'
import { api } from '../../lib/api'
import { downloadCsv } from '../../lib/download'
import { plural } from '../../lib/format'
import { ApiError } from '../../lib/http'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { ImportHouseholds } from './ImportHouseholds'
import { importedHouseholds, NO_PREVIEW, previewFailed, previewReceived, validChoices, type HouseholdChoices } from './importPreview'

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
  { field: 'notes', label: 'Remarques' },
  { field: 'household', label: 'Nom du foyer' },
  { field: 'householdRole', label: 'Rôle dans le foyer' },
]

const DELIMITER_LABEL: Record<ImportPreview['delimiter'], string> = { ';': 'point-virgule', ',': 'virgule', '\t': 'tabulation' }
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
  const customFields = useAppStore((s) => s.customFields)
  const targets = useMemo((): { field: ImportTarget; label: string }[] => [...FIELDS, ...customFields.map((f) => ({ field: `custom:${f.id}` as const, label: f.name }))], [customFields])
  const inputRef = useRef<HTMLInputElement>(null)
  /** Id of the latest preview request. */
  const request = useRef(0)

  const [file, setFile] = useState<{ name: string; data: string } | null>(null)
  const [defaultGender, setDefaultGender] = useState<'' | 'F' | 'M'>('')
  const [keepDoubtful, setKeepDoubtful] = useState(false)
  const [completePhones, setCompletePhones] = useState(false)
  const [view, setView] = useState(NO_PREVIEW)
  const [include, setInclude] = useState<Set<number>>(new Set())
  const [householdChoices, setHouseholdChoices] = useState<HouseholdChoices>({})
  const [tab, setTab] = useState<Tab>('ready')
  const [reading, setReading] = useState(false)
  const { error, setError, saving, save, renew } = useSave()
  const [result, setResult] = useState<ImportResult | null>(null)
  const { preview, mapping } = view

  const reset = () => {
    request.current++
    setReading(false)
    setFile(null)
    setDefaultGender('')
    setKeepDoubtful(false)
    setCompletePhones(false)
    setView(NO_PREVIEW)
    setInclude(new Set())
    setHouseholdChoices({})
    setError('')
    setResult(null)
    renew()
    if (inputRef.current) inputRef.current.value = ''
  }

  const close = () => {
    // Its result would be lost.
    if (saving) return
    reset()
    onClose()
  }

  /** Ask the API for the preview; only the latest answer is kept. */
  const runPreview = (next: { file: { name: string; data: string }; mapping?: ImportMapping; defaultGender: '' | 'F' | 'M'; keepDoubtful: boolean; completePhones: boolean }) => {
    const id = ++request.current
    setReading(true)
    api.people
      .previewImport({ file: next.file.data, mapping: next.mapping, ...(next.defaultGender && { defaultGender: next.defaultGender }), keepDoubtful: next.keepDoubtful, completePhones: next.completePhones })
      .then((p) => {
        if (id !== request.current) return
        setView(previewReceived(p))
        setTab(p.counts.error ? 'error' : p.counts.duplicate ? 'duplicate' : 'ready')
      })
      .catch((err: Error) => {
        if (id !== request.current) return
        setView((v) => previewFailed(v, err))
      })
      .finally(() => id === request.current && setReading(false))
  }

  const pick = async (f: File | undefined) => {
    // Some browsers say so when the choice is cancelled.
    if (!f) return
    reset()
    if (f.size > MAX_BYTES) return setError('Le fichier dépasse 1 Mo. Découpez-le en plusieurs fichiers, en recopiant la ligne de titres en haut de chacun.')
    const content = await f.arrayBuffer().catch(() => null)
    if (!content) return setError('Le fichier n’a pas pu être lu. Choisissez-le de nouveau.')
    const next = { name: f.name, data: toBase64(content) }
    setFile(next)
    runPreview({ file: next, defaultGender: '', keepDoubtful: false, completePhones: false })
  }

  /** The same file, with other choices or after a failure. */
  const askAgain = (choices: { mapping?: ImportMapping; defaultGender?: '' | 'F' | 'M'; keepDoubtful?: boolean; completePhones?: boolean } = {}) => {
    setError('')
    if (file) runPreview({ file, mapping, defaultGender, keepDoubtful, completePhones, ...choices })
  }

  const setColumn = (field: ImportTarget, value: string) => {
    if (!file) return
    const next = { ...mapping, [field]: value === '' ? null : Number(value) }
    setInclude(new Set())
    setView((v) => ({ ...v, mapping: next }))
    askAgain({ mapping: next })
  }

  const changeDefaultGender = (value: '' | 'F' | 'M') => {
    setDefaultGender(value)
    askAgain({ defaultGender: value })
  }

  const changeKeepDoubtful = (value: boolean) => {
    setKeepDoubtful(value)
    askAgain({ keepDoubtful: value })
  }

  const changeCompletePhones = (value: boolean) => {
    setCompletePhones(value)
    askAgain({ completePhones: value })
  }

  const toImport = preview ? preview.counts.ready + preview.rows.filter((r) => r.status === 'duplicate' && include.has(r.line)).length : 0
  const mapped = mapping?.firstName != null && mapping?.lastName != null
  const households = useMemo(() => (preview ? importedHouseholds(preview, include) : []), [preview, include])
  const choices = validChoices(households, householdChoices)
  const unchosen = households.filter((h) => h.existing.length > 0 && !(h.key in choices)).length
  const canImport = !!preview && view.current && mapped && preview.counts.error === 0 && toImport > 0 && unchosen === 0 && !reading && !saving

  const submit = async () => {
    if (!file || !mapping) return
    await save(async (id) => {
      try {
        setResult(await importPeople({ id, file: file.data, mapping, ...(defaultGender && { defaultGender }), includeDuplicates: [...include], keepDoubtful, completePhones, households: choices }))
      } catch (err) {
        // The fiches have changed since the preview, perhaps by a first try: look again, and tick again.
        if (err instanceof ApiError && err.status < 500) {
          setInclude(new Set())
          runPreview({ file, mapping, defaultGender, keepDoubtful, completePhones })
        }
        throw err
      }
    })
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
      <Button variant="secondary" onClick={close} disabled={saving}>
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
            {plural(result.created, 'fiche créée', 'fiches créées')}
          </p>
          {result.skippedDuplicates > 0 && (
            <p className="mt-1 text-sm text-ink-soft">
              {plural(result.skippedDuplicates, 'doublon probable ignoré', 'doublons probables ignorés')}.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex gap-2 rounded-2xl bg-(--accent)/5 p-3 text-sm text-ink-soft">
            <Info className="mt-0.5 size-4 shrink-0" />
            <p>
              Fichier CSV, ou texte séparé par des tabulations, avec les titres des colonnes sur la première ligne ; prénom et nom dans deux colonnes. 1 000 lignes et 1 Mo au maximum : au-delà,
              découpez-le en plusieurs fichiers, avec la ligne de titres en haut de chacun. Dates au format JJ/MM/AAAA ou AAAA-MM-JJ.
              {customFields.length > 0 && ' Une colonne qui porte le nom d’un champ personnalisé est reconnue ; aucun champ ni choix n’est créé.'} L’import crée seulement des fiches : aucun accès à
              l’application, aucune invitation. Rien n’est enregistré avant la confirmation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input ref={inputRef} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain,text/tab-separated-values" hidden onChange={(e) => void pick(e.target.files?.[0])} />
            <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={saving}>
              <FileUp className="size-4" /> {file ? 'Choisir un autre fichier' : 'Choisir un fichier'}
            </Button>
            <Button variant="ghost" onClick={template}>
              <Download className="size-4" /> Télécharger le modèle
            </Button>
          </div>

          {file && (
            <p className="text-sm text-ink-soft">
              <span className="font-medium text-ink">{file.name}</span>
              {preview && ` · ${preview.rows.length || '—'} ligne${preview.rows.length > 1 ? 's' : ''} · ${ENCODING_LABEL[preview.encoding]} · séparateur : ${DELIMITER_LABEL[preview.delimiter]}`}
            </p>
          )}

          {(error || view.error) && (
            <p role="alert" className="flex gap-2 rounded-2xl bg-red-50 p-3 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error || view.error}
            </p>
          )}
          {view.canRetry && (
            <Button variant="secondary" onClick={() => askAgain()} disabled={reading}>
              <RotateCw className="size-4" /> Réessayer
            </Button>
          )}

          {preview && mapping && (
            <fieldset disabled={saving} className="min-w-0" aria-labelledby="import-mapping">
              <h3 id="import-mapping" className="mb-2 font-semibold">
                Correspondance des colonnes
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {targets.map(({ field, label }) => (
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
                    <option value="">— Laisser vide —</option>
                    <option value="F">Femme</option>
                    <option value="M">Homme</option>
                  </Select>
                </Field>
              </div>
              {view.current && preview.notices.length > 0 && (
                <ul className="mt-3 space-y-1 text-sm text-amber-800" aria-label="Colonnes à vérifier">
                  {preview.notices.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              )}
              {!mapped && <p className="mt-2 text-sm text-red-600">Associez une colonne au prénom et une au nom.</p>}
            </fieldset>
          )}

          {preview && view.current && mapped && (
            <fieldset disabled={saving} className="min-w-0" aria-labelledby="import-preview">
              <h3 id="import-preview" className="mb-2 font-semibold">
                Aperçu
              </h3>
              {preview.counts.error > 0 && (
                <p className="mb-3 text-sm text-red-700">Corrigez le fichier (ou la correspondance) puis choisissez-le à nouveau : rien n’est créé tant qu’une ligne est en erreur.</p>
              )}
              {preview.counts.doubtful > 0 && (
                <label className="mb-3 flex items-start gap-2.5 text-sm">
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-(--accent)" checked={keepDoubtful} onChange={(e) => changeKeepDoubtful(e.target.checked)} />
                  <span>
                    <span className="font-medium">Ce fichier est un export de Rassemble : garder ses valeurs telles quelles.</span> Dates dans le futur ou avant 1900, e-mails mal écrits et tags trop longs ou
                    trop nombreux ne sont plus signalés comme des erreurs ({plural(preview.counts.doubtful, 'ligne')}).
                  </span>
                </label>
              )}
              {preview.counts.cutPhones > 0 && (
                <label className="mb-3 flex items-start gap-2.5 text-sm">
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-(--accent)" checked={completePhones} onChange={(e) => changeCompletePhones(e.target.checked)} />
                  <span>
                    <span className="font-medium">Compléter les numéros français coupés par le tableur ({plural(preview.counts.cutPhones, 'ligne')}).</span> 612345678 devient 0612345678, et 33612345678 devient
                    +33612345678. Sinon, ils sont importés tels quels.
                  </span>
                </label>
              )}
              <Tabs
                label="Lignes du fichier"
                tabs={[
                  { id: 'ready', label: 'Prêtes', count: preview.counts.ready, activeClassName: 'bg-green-600' },
                  { id: 'error', label: 'En erreur', count: preview.counts.error, activeClassName: 'bg-red-600' },
                  { id: 'duplicate', label: 'Doublons probables', count: preview.counts.duplicate, activeClassName: 'bg-amber-500' },
                ]}
                value={tab}
                onChange={setTab}
              >
                {tab === 'duplicate' && rows.length > 0 && (
                  <p className="mb-3 text-sm text-ink-soft">Ignorés par défaut. Cochez une ligne pour créer quand même une nouvelle fiche ; la fiche existante n’est jamais modifiée.</p>
                )}

                <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-2xl border border-line">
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
                          <span className="text-xs text-ink-soft">Ligne {r.line}</span>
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
                        {r.warnings.length > 0 && (
                          <ul className="mt-1 space-y-0.5 text-amber-800">
                            {r.warnings.map((w) => (
                              <li key={w}>{w}</li>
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
              </Tabs>
              {households.length > 0 && (
                <div className="mt-5">
                  <ImportHouseholds households={households} rows={preview.rows} choices={choices} onChoose={(key, id) => setHouseholdChoices((c) => ({ ...c, [key]: id }))} />
                  {unchosen > 0 && <p className="mt-2 text-sm text-red-600">{plural(unchosen, 'foyer à choisir', 'foyers à choisir')} avant de créer les fiches.</p>}
                </div>
              )}
            </fieldset>
          )}
        </div>
      )}
    </Modal>
  )
}
