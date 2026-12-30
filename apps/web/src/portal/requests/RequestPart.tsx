import type { DepartmentPart, RequestMessage, RequestState } from '@rassemble/shared'
import { Check, CircleHelp, LockKeyhole, MessageSquare, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Textarea } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { formatDateTime, plural } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { useConnectionStore } from '../../store/useConnectionStore'
import { alreadySaved, decisionActions, TEXT_LIMIT, type DecisionAction, type PartRole } from './requestUtils'

const STATUS: Record<RequestState, { label: string; tone: 'amber' | 'blue' | 'green' | 'red' | 'slate' }> = {
  pending: { label: 'En cours', tone: 'blue' },
  clarify: { label: 'Précisions demandées', tone: 'amber' },
  accepted: { label: 'Accepté', tone: 'green' },
  rejected: { label: 'Refusé', tone: 'red' },
  withdrawn: { label: 'Retiré', tone: 'slate' },
}
const MESSAGE_LABEL: Record<RequestMessage['action'], string> = {
  submit: 'Volet envoyé',
  clarify: 'Précisions demandées',
  reply: 'Précisions apportées',
  accept: 'Volet accepté',
  reject: 'Volet refusé',
  withdraw: 'Volet retiré',
}

const ACTION = {
  accept: { label: 'Accepter', title: 'Accepter ce volet', field: 'Réponse au membre (facultative)', icon: Check, variant: 'primary' },
  clarify: { label: 'Demander des précisions', title: 'Demander des précisions', field: 'Quelles précisions demander au membre ?', icon: CircleHelp, variant: 'secondary' },
  reject: { label: 'Refuser', title: 'Refuser ce volet', field: 'Motif communiqué au membre', icon: X, variant: 'danger' },
  reply: { label: 'Répondre', title: 'Apporter des précisions', field: 'Vos précisions pour ce département', icon: MessageSquare, variant: 'primary' },
} as const

export function PartStatus({ part }: { part: DepartmentPart }) {
  if (part.unassigned) return <Badge tone="amber">Sans destinataire</Badge>
  const state = STATUS[part.state]
  return part.state === 'pending' && part.blocked ? <Badge tone="amber">Accord préalable attendu</Badge> : <Badge tone={state.tone}>{state.label}</Badge>
}

export function PartDetails({ part }: { part: DepartmentPart }) {
  return (
    <div className="space-y-3">
      {part.questions.length > 0 && (
        <dl className="space-y-3 text-sm">
          {part.questions.map((question, i) => <div key={i} className="break-words">
            <dt className="font-medium text-ink">{question}</dt>
            <dd className="mt-0.5 whitespace-pre-wrap text-ink-soft">{part.answers[i] || 'Non renseigné'}</dd>
          </div>)}
        </dl>
      )}
      {part.history.length > 0 && <details className="rounded-2xl bg-(--accent)/5 p-3 text-sm">
        <summary className="cursor-pointer font-semibold text-ink-soft focus-visible:outline-2 focus-visible:outline-(--accent)">Historique · {plural(part.history.length, 'étape')}</summary>
        <ol className="mt-3 space-y-3 border-l border-line pl-3">
          {part.history.map((message, i) => <li key={i} className="space-y-1 break-words">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-medium">{MESSAGE_LABEL[message.action]}{message.by && ` · ${message.by}`}</span>
              <time className="text-xs text-ink-soft" dateTime={message.at}>{formatDateTime(message.at)}</time>
            </div>
            {message.text && <p className="whitespace-pre-wrap text-ink-soft">{message.text}</p>}
          </li>)}
        </ol>
      </details>}
    </div>
  )
}

export function LatestMessage({ part }: { part: DepartmentPart }) {
  const last = part.history.at(-1)
  if (!last || !last.text) return null
  return (
    <div className="rounded-2xl bg-(--accent)/5 p-3 text-sm">
      <p className="mb-1 font-semibold">{MESSAGE_LABEL[last.action]}</p>
      <p className="whitespace-pre-wrap break-words text-ink-soft">{last.text}</p>
    </div>
  )
}

export interface DecisionOpening {
  id: string
  action: DecisionAction
  revision: number
}

export function PartActions({ part, role, onChoose }: { part: DepartmentPart; role: PartRole; onChoose: (opening: DecisionOpening) => void }) {
  const actions = decisionActions(part, role)
  return (
    <div className="space-y-2">
      {part.blocked && (part.state === 'pending' || part.state === 'clarify') && <p className="flex items-start gap-2 text-sm text-amber-800"><LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden /> L’acceptation de ce volet attend un accord préalable.</p>}
      {role === 'recipient' && part.state === 'clarify' && <p className="text-sm text-ink-soft">En attente de la réponse du membre.</p>}
      {actions.length > 0 && <div className="flex flex-wrap gap-2">
        {actions.map((action) => {
          const { label, icon: Icon, variant } = ACTION[action]
          return <Button key={action} size="sm" variant={variant} onClick={() => onChoose({ id: part.id, revision: part.revision, action })}><Icon className="size-4" aria-hidden /> {label}</Button>
        })}
      </div>}
    </div>
  )
}

/** A revision is captured on opening. The member may explicitly review it again after a concurrent update. */
export function DecisionDialog({ part, role, opening, onClose }: { part: DepartmentPart | undefined; role: PartRole; opening: DecisionOpening; onClose: () => void }) {
  const decide = useAppStore((s) => s.decideDepartmentPart)
  const [revision, setRevision] = useState(opening.revision)
  const [text, setText] = useState('')
  const { saving, error, setError, save } = useSave()
  const interrupted = useConnectionStore((s) => s.interrupted)
  const action = opening.action
  const info = ACTION[action]
  const allowed = part && decisionActions(part, role).includes(action)
  const changed = part && part.revision !== revision
  // The API's reply was lost, not the decision.
  const saved = changed && alreadySaved(part, { revision, action, text })
  const required = action !== 'accept'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!part || !allowed || changed || (required && !text.trim()) || saving) return
    if (await save(() => decide(part.id, { revision, action, text: text.trim() }))) onClose()
  }
  return (
    <Modal open onClose={() => { if (!saving) onClose() }} title={info.title}>
      {!part ? <Notice onClose={onClose}>{interrupted
        ? 'Connexion interrompue. Gardez cette fenêtre ouverte : votre saisie reviendra avec la connexion.'
        : 'Ce volet n’est plus en cours : il a été terminé ou retiré, ou vous n’en êtes plus destinataire. Si vous veniez de l’enregistrer, retrouvez-le parmi les demandes terminées.'}</Notice>
        : saved ? <Notice onClose={onClose}>C’est déjà enregistré : il n’y a rien à renvoyer.</Notice> : (
        <form className="space-y-4" onSubmit={submit}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="break-words text-sm font-medium">{part.departmentName}</p>
            <PartStatus part={part} />
          </div>
          {!allowed ? <ErrorMessage>Ce volet a évolué. Cette action n’est plus disponible.</ErrorMessage> : changed && (
            <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p role="alert">Ce volet a changé depuis l’ouverture de la fenêtre. Relisez la dernière mise à jour avant de confirmer votre action.</p>
              <LatestMessage part={part} />
              <Button variant="secondary" size="sm" disabled={saving} onClick={() => { setRevision(part.revision); setError('') }}>J’ai relu, continuer</Button>
            </div>
          )}
          {action === 'reply' && !changed && <LatestMessage part={part} />}
          {action === 'accept' && <p className="text-sm text-ink-soft">Vous confirmez uniquement ce volet. Les autres équipes gèrent leurs propres décisions.</p>}
          <Field label={info.field}>
            <Textarea value={text} required={required} maxLength={TEXT_LIMIT} disabled={saving} onChange={(e) => setText(e.target.value)} />
          </Field>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={saving} onClick={onClose}>Fermer</Button>
            <Button variant={info.variant} type="submit" disabled={saving || !allowed || !!changed || (required && !text.trim())}>{saving ? 'Enregistrement…' : info.label}</Button>
          </div>
        </form>
      )}
    </Modal>
  )
}

function Notice({ children, onClose }: { children: string; onClose: () => void }) {
  return <div className="space-y-4"><p role="status" className="text-sm">{children}</p><Button variant="secondary" onClick={onClose}>Fermer</Button></div>
}
