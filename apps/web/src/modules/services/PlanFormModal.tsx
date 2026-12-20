import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Field, Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useAppStore } from '../../store/useAppStore'
import type { Plan } from '@rassemble/shared'

interface Props {
  open: boolean
  onClose: () => void
  /** Editing an existing plan when given, otherwise creating one. */
  plan?: Plan
  onSaved?: (planId: string) => void
}

const toLocalParts = (iso: string) => {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }
}

function nextSunday() {
  const d = new Date()
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7))
  return d.toISOString()
}

export function PlanFormModal({ open, onClose, plan, onSaved }: Props) {
  // Remount the form on every open so it starts from fresh values.
  return (
    <Modal open={open} onClose={onClose} title={plan ? 'Modifier le plan' : 'Nouveau plan'}>
      {open && <PlanForm plan={plan} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  )
}

function PlanForm(props: Omit<Props, 'open'>) {
  const hasTypes = useAppStore((s) => s.serviceTypes.length > 0)
  if (!hasTypes) {
    return (
      <div className="space-y-4 text-sm">
        <p>Créez d’abord un type de célébration (culte du dimanche, soirée de prière…) : chaque plan appartient à un type.</p>
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={props.onClose}>
            Fermer
          </Button>
          <Link to="/services/setup" onClick={props.onClose} className="inline-flex h-10 items-center rounded-xl bg-(--accent) px-4 font-semibold text-white">
            Configurer
          </Link>
        </div>
      </div>
    )
  }
  return <PlanFields {...props} />
}

function PlanFields({ plan, onClose, onSaved }: Omit<Props, 'open'>) {
  const serviceTypes = useAppStore((s) => s.serviceTypes)
  const addPlan = useAppStore((s) => s.addPlan)
  const updatePlan = useAppStore((s) => s.updatePlan)

  const initial = plan ? toLocalParts(plan.date) : { date: toLocalParts(nextSunday()).date, time: serviceTypes[0].defaultTime }
  const [serviceTypeId, setServiceTypeId] = useState(plan?.serviceTypeId ?? serviceTypes[0].id)
  const [title, setTitle] = useState(plan?.title ?? serviceTypes[0].name)
  const [series, setSeries] = useState(plan?.series ?? '')
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [error, setError] = useState('')
  const templateSize = serviceTypes.find((t) => t.id === serviceTypeId)?.template.length ?? 0

  const changeType = (id: string) => {
    const prev = serviceTypes.find((t) => t.id === serviceTypeId)
    const next = serviceTypes.find((t) => t.id === id)!
    setServiceTypeId(id)
    // Follow the type's defaults unless the user already customised them.
    if (!title || title === prev?.name) setTitle(next.name)
    if (!plan) setTime(next.defaultTime)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !date || !time) {
      setError('Le titre, la date et l’heure sont requis.')
      return
    }
    const input = { serviceTypeId, title: title.trim(), series: series.trim() || undefined, date: new Date(`${date}T${time}`).toISOString() }
    if (plan) {
      updatePlan(plan.id, input)
      onSaved?.(plan.id)
    } else {
      onSaved?.(addPlan(input))
    }
    onClose()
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
        <p className="rounded-lg bg-(--accent)/8 px-3 py-2 text-sm text-ink-soft">
          {templateSize > 0
            ? `Le déroulé sera pré-rempli avec le modèle de ce type (${templateSize} éléments).`
            : 'Ce type n’a pas encore de modèle : le déroulé partira vide. Depuis un plan, « Enregistrer comme modèle » en crée un.'}
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit">{plan ? 'Enregistrer' : 'Créer le plan'}</Button>
      </div>
    </form>
  )
}
