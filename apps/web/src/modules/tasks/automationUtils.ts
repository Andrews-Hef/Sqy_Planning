import type { Automation, AutomationTrigger, Form } from '@rassemble/shared'
import { plural } from '../../lib/format'

/** What starts a rule, as the end of « Quand… ». */
export const TRIGGERS: Record<AutomationTrigger, { label: string; example: string }> = {
  newVisitor: { label: 'un visiteur est ajouté', example: 'Le contacter' },
  newMember: { label: 'quelqu’un devient membre', example: 'Lui présenter les équipes' },
  formResponse: { label: 'quelqu’un répond à un formulaire', example: 'Lire sa réponse' },
}

export const whenText = ({ trigger, formId }: Pick<Automation, 'trigger' | 'formId'>, forms: Form[]) => {
  const form = forms.find((f) => f.id === formId)
  return trigger === 'formResponse' && form ? `Quand quelqu’un répond à « ${form.title} »` : `Quand ${TRIGGERS[trigger].label}`
}

export const delayText = (days: number | undefined) => (days === undefined ? 'sans date limite' : days === 0 ? 'à faire le jour même' : `à faire sous ${plural(days, 'jour')}`)
