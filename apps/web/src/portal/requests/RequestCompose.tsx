import type { RequestCircuit, RequestDesk } from '@rassemble/shared'
import { ArrowLeft, ArrowRight, Building2, ClipboardList, LockKeyhole, Mail, Send, ShieldCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card, EmptyCard } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { Tabs } from '../../components/ui/Tabs'
import { formatDateYear, plural } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { Link } from 'react-router-dom'
import { availableCircuits, draftProblem, missingRecipients, newDraft, refreshDraft, selectedParts, selectedPrerequisites, submission, TEXT_LIMIT, TITLE_LIMIT, type RequestDraft } from './requestUtils'

export function RequestCompose({ desk, onSent }: { desk: RequestDesk; onSent: () => void }) {
  const submitRequest = useAppStore((s) => s.submitDepartmentRequest)
  const [mode, setMode] = useState<'type' | 'department'>('type')
  const [departmentId, setDepartmentId] = useState('')
  const [draft, setDraft] = useState<RequestDraft>()
  const [step, setStep] = useState<'choose' | 'details' | 'review'>('choose')
  const { saving, error, setError, save, renew } = useSave()

  const edit = (next: RequestDraft) => {
    // A changed payload belongs to a new attempt; retrying the same payload keeps its id.
    renew()
    setError('')
    setDraft(next)
  }
  const confirmChanges = (next: RequestDraft) => {
    const lost = draft?.parts.flatMap((part) => {
      const updated = next.parts.find((p) => p.departmentId === part.departmentId)
      return part.answers.filter((answer, i) => answer.trim() && answer !== updated?.answers[i])
    }) ?? []
    return !lost.length || window.confirm(`Ces réponses ne seront pas reprises dans le nouveau formulaire. Copiez-les avant de continuer si besoin.\n\n${lost.join('\n\n')}\n\nContinuer et abandonner ces réponses ?`)
  }
  const choose = (circuit: RequestCircuit) => {
    const preferred = mode === 'department' ? departmentId : ''
    const next = draft?.circuit.id === circuit.id
      ? refreshDraft(draft, circuit, desk.revision)
      : { ...newDraft(circuit, desk.revision, preferred), title: draft?.title ?? '', eventDate: draft?.eventDate ?? '' }
    if (preferred) next.parts = next.parts.map((part) => part.departmentId === preferred ? { ...part, included: true } : part)
    if (!confirmChanges(next)) return
    edit(next)
    setStep('details')
  }

  const currentCircuit = draft && availableCircuits(desk).find((c) => c.id === draft.circuit.id)
  const outdated = draft && (!currentCircuit || draft.revision !== desk.revision)
  const problem = draft && draftProblem(draft, desk)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft || problem || saving) return
    if (step === 'details') {
      setStep('review')
      return
    }
    if (await save((id) => submitRequest(submission(draft, id)))) onSent()
  }

  return (
    <div className="space-y-4">
      <div aria-label="Avancement de la demande" className="flex items-center gap-2 text-sm font-medium text-ink-soft">
        <span className={step === 'choose' ? 'font-semibold text-(--accent)' : ''} aria-current={step === 'choose' ? 'step' : undefined}>Choix</span>
        <ArrowRight className="size-3.5" aria-hidden />
        <span className={step === 'details' ? 'font-semibold text-(--accent)' : ''} aria-current={step === 'details' ? 'step' : undefined}>Informations</span>
        <ArrowRight className="size-3.5" aria-hidden />
        <span className={step === 'review' ? 'font-semibold text-(--accent)' : ''} aria-current={step === 'review' ? 'step' : undefined}>Récapitulatif</span>
      </div>
      {step === 'choose' ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Quel est votre besoin ?</h2>
            <p className="mt-1 text-sm text-ink-soft">Choisissez directement un type de demande ou le département que vous souhaitez contacter.</p>
          </div>
          <Tabs label="Comment choisir une demande" look="segmented" value={mode} onChange={setMode} tabs={[
            { id: 'type', label: 'Par type', icon: ClipboardList },
            { id: 'department', label: 'Par département', icon: Building2 },
          ]}>
            <div className="space-y-3">
              {mode === 'department' && (
                <Card className="p-4">
                  <Field label="Département souhaité">
                    <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                      <option value="">Tous les départements</option>
                      {desk.departments.map((d) => <option value={d.id} key={d.id}>{d.name}</option>)}
                    </Select>
                  </Field>
                </Card>
              )}
              {availableCircuits(desk, mode === 'department' ? departmentId : '').map((circuit) => (
                <button
                  key={circuit.id}
                  type="button"
                  onClick={() => choose(circuit)}
                  className="flex w-full items-start gap-3 rounded-2xl border border-line bg-white p-4 text-left shadow-sm transition hover:border-(--accent)/60 hover:bg-(--accent)/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--accent)/10 text-(--accent)"><ClipboardList className="size-5" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold">{circuit.name}</span>
                    {circuit.description && <span className="mt-1 block whitespace-pre-wrap break-words text-sm text-ink-soft">{circuit.description}</span>}
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      {circuit.steps.map((s) => (
                        <Badge key={s.departmentId} tone={s.optional ? 'slate' : 'blue'} className="whitespace-normal break-words">
                          {desk.departments.find((d) => d.id === s.departmentId)?.name ?? 'Département'}{s.optional ? ' (facultatif)' : ''}
                        </Badge>
                      ))}
                    </span>
                  </span>
                  <ArrowRight className="mt-1.5 size-4 shrink-0 text-(--accent)" aria-hidden />
                </button>
              ))}
              {availableCircuits(desk, mode === 'department' ? departmentId : '').length === 0 && (
                <EmptyCard>{desk.circuits.length ? 'Aucun type de demande ne concerne ce département.' : 'Aucun type de demande n’est disponible pour le moment.'}</EmptyCard>
              )}
            </div>
          </Tabs>
          <Card className="flex items-start gap-3 p-4">
            <Mail className="mt-0.5 size-5 shrink-0 text-(--accent)" aria-hidden />
            <div className="space-y-1 text-sm">
              <p className="font-medium">Vous souhaitez proposer une annonce à diffuser ?</p>
              <Link to="/portal/announcements" className="inline-flex items-center gap-1 font-semibold text-(--accent) hover:underline">Ouvrir le formulaire d’annonce <ArrowRight className="size-4" aria-hidden /></Link>
            </div>
          </Card>
        </div>
      ) : draft && (
        <form className="space-y-4" onSubmit={submit}>
          <div>
            <h2 className="break-words text-lg font-semibold">{step === 'review' ? 'Vérifier et envoyer' : draft.circuit.name}</h2>
            <p className="mt-1 text-sm text-ink-soft">{step === 'review' ? 'Vérifiez les destinataires et les informations que vous allez transmettre.' : 'Complétez les informations utiles aux équipes concernées.'}</p>
          </div>
          {outdated && (
            <Card className="space-y-3 border-amber-200 bg-amber-50 p-4">
              <p role="alert" className="text-sm font-medium text-amber-900">{currentCircuit ? 'Le parcours a évolué depuis votre choix. Vérifiez à nouveau les questions, les volets et les destinataires.' : 'Ce type de demande n’est plus disponible. Choisissez un autre parcours.'}</p>
              <Button variant="secondary" size="sm" disabled={saving} onClick={() => {
                if (currentCircuit) {
                  const next = refreshDraft(draft, currentCircuit, desk.revision)
                  if (!confirmChanges(next)) return
                  edit(next)
                  setStep('details')
                } else setStep('choose')
              }}>{currentCircuit ? 'Actualiser mon parcours' : 'Revenir au choix'}</Button>
            </Card>
          )}
          {step === 'details' ? (
            <>
              <Card className="space-y-4 p-4">
                <h3 className="font-semibold">Informations communes</h3>
                <p className="text-sm text-ink-soft">Votre nom, le titre, le type et la date éventuelle seront partagés avec chaque département choisi. Réservez les détails privés aux questions du volet concerné.</p>
                <Field label="Titre de la demande">
                  <Input required maxLength={TITLE_LIMIT} value={draft.title} disabled={saving} onChange={(e) => edit({ ...draft, title: e.target.value })} placeholder="Ex. Rencontre du groupe" />
                </Field>
                <Field label="Date souhaitée (facultative)">
                  <Input type="date" min="0001-01-01" max="9999-12-31" value={draft.eventDate} disabled={saving} onChange={(e) => edit({ ...draft, eventDate: e.target.value })} />
                </Field>
              </Card>
              {draft.circuit.steps.map((s, i) => {
                const part = draft.parts[i]
                const destination = desk.departments.find((d) => d.id === s.departmentId)
                const name = destination?.name ?? 'Département'
                return (
                  <Card key={s.departmentId} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="break-words font-semibold">{name}</h3>
                      <Badge tone={s.optional ? 'slate' : 'blue'}>{s.optional ? 'Facultatif' : 'Obligatoire'}</Badge>
                    </div>
                    {s.optional && (
                      <label className="flex items-start gap-2 text-sm font-medium">
                        <input type="checkbox" checked={part.included} disabled={saving} onChange={(e) => edit({ ...draft, parts: draft.parts.map((p, index) => index === i ? { ...p, included: e.target.checked } : p) })} className="mt-0.5 size-4 shrink-0 accent-(--accent)" />
                        Solliciter ce département
                      </label>
                    )}
                    {part.included && (
                      <>
                        {destination?.recipients.length ? (
                          <p className="flex items-start gap-2 text-sm text-ink-soft"><LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden /> Vos réponses ci-dessous seront transmises uniquement aux destinataires de ce département.</p>
                        ) : <ErrorMessage>Aucun destinataire disponible pour ce département.</ErrorMessage>}
                        {s.questions.map((question, q) => (
                          <Field key={q} label={question}>
                            <Textarea maxLength={TEXT_LIMIT} value={part.answers[q]} disabled={saving} onChange={(e) => edit({ ...draft, parts: draft.parts.map((p, index) => index === i ? { ...p, answers: p.answers.map((answer, a) => a === q ? e.target.value : answer) } : p) })} />
                          </Field>
                        ))}
                        {!s.questions.length && <p className="text-sm text-ink-soft">Aucune information supplémentaire à renseigner.</p>}
                      </>
                    )}
                  </Card>
                )
              })}
              {!selectedParts(draft).length && <ErrorMessage>Choisissez au moins un département.</ErrorMessage>}
            </>
          ) : <RequestSummary draft={draft} desk={desk} />}
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {!outdated && missingRecipients(draft, desk).length > 0 && <ErrorMessage>Chaque volet sélectionné doit avoir au moins un destinataire disponible. Revenez au choix ou modifiez les volets facultatifs.</ErrorMessage>}
          <div className="flex flex-wrap justify-between gap-2">
            <Button disabled={saving} variant="secondary" onClick={() => setStep(step === 'review' ? 'details' : 'choose')}><ArrowLeft className="size-4" /> Retour</Button>
            <Button type="submit" disabled={!!problem || saving}>
              {step === 'review' ? <><Send className="size-4" /> {saving ? 'Envoi en cours…' : 'Envoyer ma demande'}</> : <>Vérifier ma demande <ArrowRight className="size-4" /></>}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

/** The last screen shows the exact split before the member approves it. */
export function RequestSummary({ draft, desk }: { draft: RequestDraft; desk: RequestDesk }) {
  const parts = selectedParts(draft)
  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="break-words font-semibold">{draft.title.trim()}</h3>
          <Badge tone="blue">{plural(parts.length, 'volet')}</Badge>
        </div>
        <p className="break-words text-sm text-ink-soft">{draft.circuit.name}{draft.eventDate && ` · ${formatDateYear(draft.eventDate)}`}</p>
        <p className="flex items-start gap-2 text-sm text-ink-soft"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-(--accent)" aria-hidden /> Votre nom et ces informations communes sont visibles par tous les destinataires indiqués ci-dessous. Les réponses et échanges de chaque volet restent dans ce volet.</p>
      </Card>
      {parts.map((part) => {
        const step = draft.circuit.steps.find((s) => s.departmentId === part.departmentId)!
        const department = desk.departments.find((d) => d.id === part.departmentId)
        const prerequisites = selectedPrerequisites(step, draft).map((id) => desk.departments.find((d) => d.id === id)?.name ?? 'Département')
        return (
          <Card key={part.departmentId} className="space-y-3 p-4">
            <h3 className="break-words font-semibold">{department?.name ?? 'Département'}</h3>
            <div className="rounded-xl bg-(--accent)/5 p-3 text-sm">
              <p className="font-semibold text-(--accent)">Destinataires de ce volet</p>
              {department?.recipients.length ? <ul className="mt-1 space-y-0.5">{department.recipients.map((name, i) => <li className="break-words" key={i}>{name}</li>)}</ul> : <p className="mt-1 text-red-700">Aucun destinataire disponible.</p>}
            </div>
            {step.questions.length > 0 && <dl className="space-y-2 text-sm">{step.questions.map((q, i) => (
              <div key={i} className="break-words"><dt className="font-medium">{q}</dt><dd className="whitespace-pre-wrap text-ink-soft">{part.answers[i].trim() || 'Non renseigné'}</dd></div>
            ))}</dl>}
            {prerequisites.length > 0 && <p className="text-sm text-ink-soft">L’acceptation de ce volet attendra l’accord de {prerequisites.join(', ')}.</p>}
          </Card>
        )
      })}
      <p className="rounded-xl border border-line bg-white p-3 text-sm text-ink-soft">L’acceptation d’une demande ne crée aucune réservation ni diffusion automatique. Pour diffuser une annonce, utilisez le <Link to="/portal/announcements" className="font-semibold text-(--accent) hover:underline">formulaire d’annonce</Link>.</p>
    </div>
  )
}
