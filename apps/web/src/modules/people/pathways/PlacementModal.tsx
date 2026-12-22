import type { Pathway, Person } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../../components/ui/Button'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { Field, Select } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import { fullName } from '../../../lib/format'
import { useSave } from '../../../lib/useSave'
import { useAppStore } from '../../../store/useAppStore'
import { AssigneeSelect } from '../../tasks/AssigneeSelect'

interface Props {
  open: boolean
  onClose: () => void
  /** One of the two is known: the page it is opened from. */
  pathway?: Pathway
  person?: Person
}

/** Someone enters a pathway. */
export function PlacementModal({ open, onClose, ...known }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={known.person ? `Placer ${fullName(known.person)} dans un parcours` : `Placer une personne : ${known.pathway?.name}`}>
      <PlacementForm onClose={onClose} {...known} />
    </Modal>
  )
}

function PlacementForm({ onClose, pathway: knownPathway, person }: Omit<Props, 'open'>) {
  const people = useAppStore((s) => s.people)
  const pathways = useAppStore((s) => s.pathways)
  const followUps = useAppStore((s) => s.pathwayFollowUps)
  const placeInPathway = useAppStore((s) => s.placeInPathway)
  // Kept between two tries: a form sent twice places the person once.
  const [id] = useState(() => crypto.randomUUID())
  const [personId, setPersonId] = useState(person?.id ?? '')
  const [pathwayId, setPathwayId] = useState(knownPathway?.id ?? '')
  const [stepId, setStepId] = useState('')
  const [assigneeId, setAssigneeId] = useState('')
  const { error, saving, save } = useSave()

  const free = (pathway: string, who: string) => !followUps.some((f) => !f.outcome && f.pathwayId === pathway && f.personId === who)
  const steps = pathways.find((p) => p.id === pathwayId)?.steps ?? []
  const step = steps.find((s) => s.id === stepId) ?? steps[0]

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!step) return
    if (await save(() => placeInPathway({ id, pathwayId, personId, stepId: step.id, assigneeId: assigneeId || undefined }))) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {!person && (
        <Field label="Personne *">
          <Select required autoFocus value={personId} onChange={(e) => setPersonId(e.target.value)}>
            <option value="">Choisir…</option>
            {people
              .filter((p) => free(pathwayId, p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {fullName(p)}
                </option>
              ))}
          </Select>
        </Field>
      )}
      {!knownPathway && (
        <Field label="Parcours *">
          <Select required autoFocus value={pathwayId} onChange={(e) => setPathwayId(e.target.value)}>
            <option value="">Choisir…</option>
            {pathways
              .filter((p) => free(p.id, personId))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        </Field>
      )}
      {step && (
        <Field label="Étape">
          <Select value={step.id} onChange={(e) => setStepId(e.target.value)}>
            {steps.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Responsable du suivi">
        <AssigneeSelect value={assigneeId} onChange={setAssigneeId} />
      </Field>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          Placer
        </Button>
      </div>
    </form>
  )
}
