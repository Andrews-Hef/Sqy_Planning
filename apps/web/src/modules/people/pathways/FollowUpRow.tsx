import { useAccess } from '../../../app/useAccess'
import type { Pathway, PathwayFollowUp } from '@rassemble/shared'
import { ArrowLeft, ArrowRight, Check, CircleStop, RotateCcw } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { Badge } from '../../../components/ui/Badge'
import { Button, IconButton } from '../../../components/ui/Button'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { todayIn } from '../../../lib/churchTime'
import { formatDateYear } from '../../../lib/format'
import { useSave } from '../../../lib/useSave'
import { useAppStore } from '../../../store/useAppStore'
import { AssigneeSelect } from '../../tasks/AssigneeSelect'
import { useAdmins } from '../../tasks/useAdmins'
import { around, dueDay, isLate, OUTCOME_LABEL } from './pathwayUtils'

interface Props {
  followUp: PathwayFollowUp
  pathway: Pathway
  /** The person on the page of a pathway, the pathway on the page of a person. */
  title: ReactNode
  /** The same, to name the buttons. */
  label: string
  /** Names the current step: not needed under its title. */
  showStep?: boolean
}

/** Someone in a pathway: where they are, since when, and what to do next. */
export function FollowUpRow({ followUp: f, pathway, title, label, showStep }: Props) {
  const { full } = useAccess()
  const { moveFollowUp, endFollowUp, resumeFollowUp, assignFollowUp } = useAppStore.getState()
  const { error, saving, save } = useSave()
  const { previous, next } = around(f, pathway)
  const step = pathway.steps.find((s) => s.id === f.stepId)

  /**
   * The second click of a double click is ignored: the first one may already have put another step, or
   * someone else, under the pointer. The row then changes place: it takes the focus its button has lost.
   */
  const press = (action: () => Promise<void>) => async (e: MouseEvent) => {
    if (e.detail > 1) return
    if (!(await save(action))) return
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.getElementById(`suivi-${f.id}`)?.focus({ preventScroll: true })
    })
  }

  return (
    <li id={`suivi-${f.id}`} tabIndex={-1} aria-label={label} className="space-y-2 px-5 py-3 text-sm outline-none focus-visible:bg-(--accent)/5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-44">
          <div className="font-medium break-words">{title}</div>
          {showStep && !f.outcome && <p className="mt-0.5 break-words">{step?.name}</p>}
          <FollowUpDates followUp={f} pathway={pathway} />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {f.outcome ? (
            <Button size="sm" variant="secondary" disabled={saving} aria-label={`Reprendre : ${label}`} onClick={press(() => resumeFollowUp(f.id))}>
              <RotateCcw className="size-4" aria-hidden /> Reprendre
            </Button>
          ) : (
            step && (
              <>
                {previous && (
                  <IconButton disabled={saving} aria-label={`Revenir à « ${previous.name} » : ${label}`} title={`Revenir à « ${previous.name} »`} onClick={press(() => moveFollowUp(f.id, step.id, previous.id))}>
                    <ArrowLeft className="size-4" />
                  </IconButton>
                )}
                {next ? (
                  <Button size="sm" variant="secondary" disabled={saving} aria-label={`Avancer à « ${next.name} » : ${label}`} title={`Avancer à « ${next.name} »`} onClick={press(() => moveFollowUp(f.id, step.id, next.id))}>
                    Avancer <ArrowRight className="size-4" aria-hidden />
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" disabled={saving} aria-label={`Terminer : ${label}`} onClick={press(() => endFollowUp(f.id, 'completed'))}>
                    <Check className="size-4" aria-hidden /> Terminer
                  </Button>
                )}
                <IconButton disabled={saving} aria-label={`Arrêter : ${label}`} title="Arrêter sans aller au bout" onClick={press(() => endFollowUp(f.id, 'stopped'))}>
                  <CircleStop className="size-4" />
                </IconButton>
              </>
            )
          )}
        </div>
      </div>
      {full && (f.outcome ? (
        <LastAssignee accountId={f.assigneeId} />
      ) : (
        <label className="flex max-w-xs items-center gap-2 text-xs text-ink-soft">
          Responsable
          <span className="sr-only"> : {label}</span>
          <AssigneeSelect className="min-w-0 flex-1 py-1 text-xs" value={f.assigneeId ?? ''} disabled={saving} onChange={(id) => void save(() => assignFollowUp(f.id, id || null))} />
        </label>
      ))}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <History followUp={f} pathway={pathway} />
    </li>
  )
}

function FollowUpDates({ followUp: f, pathway }: { followUp: PathwayFollowUp; pathway: Pathway }) {
  const timeZone = useAppStore((s) => s.timeZone)
  const due = dueDay(f, pathway, timeZone)
  const late = isLate(f, pathway, todayIn(timeZone), timeZone)
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
      {f.outcome && f.endedAt ? (
        <span>
          {OUTCOME_LABEL[f.outcome]} le {formatDateYear(f.endedAt)}
        </span>
      ) : (
        <span>Depuis le {formatDateYear(f.enteredAt)}</span>
      )}
      {due && <Badge tone={late ? 'red' : 'slate'}>{late ? `En retard : ${formatDateYear(due)}` : `Jusqu’au ${formatDateYear(due)}`}</Badge>}
    </div>
  )
}

function LastAssignee({ accountId }: { accountId?: string }) {
  const admin = useAdmins().find((a) => a.id === accountId)
  return admin ? <p className="text-xs text-ink-soft">Responsable : {admin.name}</p> : null
}

/** Every step entered and every end, with its day. */
function History({ followUp, pathway }: { followUp: PathwayFollowUp; pathway: Pathway }) {
  return (
    <details className="text-xs text-ink-soft">
      <summary className="w-fit cursor-pointer rounded hover:text-ink">Historique</summary>
      <ol className="mt-1 space-y-0.5 border-l border-line pl-3">
        {followUp.events.map((e, i) => (
          <li key={i} className="break-words">
            {formatDateYear(e.at)} : {e.kind === 'entered' ? (pathway.steps.find((s) => s.id === e.stepId)?.name ?? 'étape retirée depuis') : OUTCOME_LABEL[e.kind].toLowerCase()}
          </li>
        ))}
      </ol>
    </details>
  )
}
