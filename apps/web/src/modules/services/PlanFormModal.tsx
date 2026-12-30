import { useAccess } from '../../app/useAccess'
import { useState, type FormEvent } from 'react'
import { Button, ButtonLink } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import type { PlanInput } from '../../store/services'
import { changesSince } from '../../lib/changes'
import { editedInstant, nextWeekday, todayIn, wallClock } from '../../lib/churchTime'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import type { Plan, ServiceType } from '@rassemble/shared'

interface Props {
  open: boolean
  onClose: () => void
  /** Editing an existing plan when given, otherwise creating one. */
  plan?: Plan
  onSaved?: (planId: string) => void
}

/** The next usual day of this type; today when it has none. */
const proposedDate = ({ defaultWeekday }: ServiceType, today: string) => (defaultWeekday === undefined ? today : nextWeekday(today, defaultWeekday))

export function PlanFormModal({ open, onClose, plan, onSaved }: Props) {
  // Remount the form on every open so it starts from fresh values.
  return (
    <Modal open={open} onClose={onClose} title={plan ? 'Modifier le plan' : 'Nouveau plan'}>
      {open && <PlanForm plan={plan} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  )
}

function PlanForm(props: Omit<Props, 'open'>) {
  const { can } = useAccess()
  const hasTypes = useAppStore((s) => s.serviceTypes.length > 0)
  if (!hasTypes) {
    return (
      <div className="space-y-4 text-sm">
        <p>Créez d’abord un type de célébration (culte, soirée de prière…) : chaque plan appartient à un type.</p>
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={props.onClose}>
            Fermer
          </Button>
          {can('teams') && <ButtonLink to="/services/setup">Configurer</ButtonLink>}
        </div>
      </div>
    )
  }
  return <PlanFields {...props} />
}

function PlanFields({ plan: current, onClose, onSaved }: Omit<Props, 'open'>) {
  /** The plan as it was when the form opened: `current` follows what others save meanwhile. */
  const [plan] = useState(current)
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const timeZone = useAppStore((s) => s.timeZone)
  const addPlan = useAppStore((s) => s.addPlan)
  const updatePlan = useAppStore((s) => s.updatePlan)

  const start0 = plan && wallClock(plan.date, timeZone)
  const [serviceTypeId, setServiceTypeId] = useState(plan?.serviceTypeId ?? serviceTypes[0].id)
  const [title, setTitle] = useState(plan?.title ?? serviceTypes[0].name)
  const [series, setSeries] = useState(plan?.series ?? '')
  const [date, setDate] = useState(start0?.date ?? proposedDate(serviceTypes[0], todayIn(timeZone)))
  const [time, setTime] = useState(start0?.time ?? serviceTypes[0].defaultTime)
  const { error, setError, saving, save } = useSave()
  const templateSize = serviceTypes.find((t) => t.id === serviceTypeId)?.template.length ?? 0

  const changeType = (id: string) => {
    const prev = serviceTypes.find((t) => t.id === serviceTypeId)
    const next = serviceTypes.find((t) => t.id === id)!
    setServiceTypeId(id)
    // Follow the type's defaults unless the user already customised them.
    if (!title || title === prev?.name) setTitle(next.name)
    if (!plan) setTime(next.defaultTime)
    if (!plan && prev && date === proposedDate(prev, todayIn(timeZone))) setDate(proposedDate(next, todayIn(timeZone)))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const start = editedInstant(date, time, timeZone, plan?.date)
    if (!title.trim() || !start) {
      setError('Le titre, la date et l’heure sont requis.')
      return
    }
    const input = { serviceTypeId, title: title.trim(), series: series.trim() || undefined, date: start }
    const saved = await save(async (newId) => {
      if (plan) await updatePlan(plan.id, changesSince<PlanInput>(plan, input))
      const id = plan?.id ?? (await addPlan(input, newId))
      onSaved?.(id)
    })
    if (saved) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Type de célébration">
        <Select value={serviceTypeId} onChange={(e) => changeType(e.target.value)}>
          {serviceTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Titre">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Série (optionnel)">
        <Input value={series} onChange={(e) => setSeries(e.target.value)} placeholder="Ex. Série : Les Psaumes" />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Heure de début">
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
      </div>
      {!plan && (
        <p className="rounded-xl bg-(--accent)/8 px-3 py-2 text-sm text-ink-soft">
          {templateSize > 0
            ? `Le déroulé sera pré-rempli avec le modèle de ce type (${templateSize} éléments).`
            : 'Ce type n’a pas encore de modèle : le déroulé partira vide. Depuis un plan, « Enregistrer comme modèle » en crée un.'}
        </p>
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {plan ? 'Enregistrer' : 'Créer le plan'}
        </Button>
      </div>
    </form>
  )
}
