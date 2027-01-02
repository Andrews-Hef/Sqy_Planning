import type { Plan } from '@rassemble/shared'
import { UserPen } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { byLastName, fullName } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { leadFromText, leadNames, planRoles } from './planItems'

/** Who leads each role of the order of service, as at the top of the printed one. Nothing without any role. */
export function PlanRoles({ plan }: { plan: Plan }) {
  const peopleById = usePeopleById()
  const [editing, setEditing] = useState(false)
  const roles = planRoles(plan.items)
  if (!roles.length) return null

  return (
    <div className="border-b border-line px-5 py-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Qui fait quoi</h3>
        <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
          <UserPen className="size-4" /> Remplir les rôles
        </Button>
      </div>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        {roles.map((lead) => {
          const names = leadNames(lead, peopleById)
          return (
            <div key={lead.role} className="flex flex-wrap gap-x-2">
              <dt className="text-ink-soft">{lead.role} :</dt>
              <dd className={names ? 'font-medium wrap-anywhere' : 'text-amber-700'}>{names || 'à choisir'}</dd>
            </div>
          )
        })}
      </dl>
      <Modal open={editing} onClose={() => setEditing(false)} title="Qui fait quoi">
        {editing && <RolesForm plan={plan} onDone={() => setEditing(false)} />}
      </Modal>
    </div>
  )
}

export function RolesForm({ plan, onDone }: { plan: Plan; onDone: () => void }) {
  const people = useAppStore((s) => s.people)
  const fillRoles = useAppStore((s) => s.fillRoles)
  const peopleById = usePeopleById()
  const [opened] = useState(() => planRoles(plan.items).map((lead) => ({ ...lead, text: leadNames(lead, peopleById) })))
  const [texts, setTexts] = useState(() => opened.map((r) => r.text))
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const roles = opened.flatMap(({ role, text, personId, leadName }, i) =>
      texts[i].trim() === text ? [] : [{ role, ...leadFromText(texts[i], people), previous: { personId, leadName } }],
    )
    if (!roles.length || (await save(() => fillRoles(plan.id, roles)))) onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-ink-soft">Le nom choisi se met sur toutes les lignes du rôle. Pour un invité ou plusieurs personnes, écrivez simplement les noms.</p>
      <datalist id="role-people">
        {[...people].sort(byLastName).map((p) => (
          <option key={p.id} value={fullName(p)} />
        ))}
      </datalist>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {opened.map(({ role }, i) => (
          <Field key={role} label={role}>
            <Input list="role-people" autoComplete="off" maxLength={200} value={texts[i]} onChange={(e) => setTexts(texts.map((t, j) => (j === i ? e.target.value : t)))} />
          </Field>
        ))}
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          Enregistrer
        </Button>
      </div>
    </form>
  )
}
