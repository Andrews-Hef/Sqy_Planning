import type { Household, Person } from '@rassemble/shared'
import { House, Pencil, Trash2, UserPlus, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Modal } from '../../components/ui/Modal'
import { PeoplePicker } from '../../components/ui/PeoplePicker'
import { todayIn } from '../../lib/churchTime'
import { fullName } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { HouseholdRoleSelect } from './HouseholdFields'
import { householdMembers, suggestedRole } from './householdUtils'
import { JoinHouseholdForm } from './JoinHouseholdForm'
import { RenameHouseholdForm } from './RenameHouseholdForm'

/** The household of a person, from their page (admins only). */
export function HouseholdCard({ person }: { person: Person }) {
  const household = useAppStore((s) => s.households.find((h) => h.members.some((m) => m.personId === person.id)))
  return household ? <CurrentHousehold household={household} person={person} /> : <NoHousehold person={person} />
}

function NoHousehold({ person }: { person: Person }) {
  const [joining, setJoining] = useState(false)
  return (
    <Card>
      <CardHeader title="Foyer" subtitle="Cette personne n’est reliée à aucun foyer." />
      <div className="px-5 py-4">
        <Button variant="secondary" className="w-full" onClick={() => setJoining(true)}>
          <House className="size-4" /> Relier à un foyer
        </Button>
      </div>
      <Modal open={joining} onClose={() => setJoining(false)} title={`Foyer de ${fullName(person)}`}>
        <JoinHouseholdForm person={person} onDone={() => setJoining(false)} />
      </Modal>
    </Card>
  )
}

function CurrentHousehold({ household, person }: { household: Household; person: Person }) {
  const removeHousehold = useAppStore((s) => s.removeHousehold)
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState(false)

  const remove = () => {
    if (confirm(`Supprimer « ${household.name} » ? Les fiches de ses membres sont conservées.`)) removeHousehold(household.id)
  }

  return (
    <Card>
      <CardHeader
        title="Foyer"
        subtitle={household.name}
        action={
          <div className="flex gap-1">
            <IconButton aria-label="Renommer le foyer" title="Renommer le foyer" onClick={() => setRenaming(true)}>
              <Pencil className="size-4" />
            </IconButton>
            <IconButton aria-label="Supprimer le foyer" title="Supprimer le foyer" className="hover:text-red-600" onClick={remove}>
              <Trash2 className="size-4" />
            </IconButton>
          </div>
        }
      />
      <MemberList household={household} currentId={person.id} />
      <div className="border-t border-line px-5 py-3">
        <Button size="sm" variant="secondary" aria-label="Ajouter au foyer" onClick={() => setAdding(true)}>
          <UserPlus className="size-4" /> Ajouter
        </Button>
      </div>

      <Modal open={adding} onClose={() => setAdding(false)} title={`Ajouter à « ${household.name} »`}>
        <AddMembers household={household} onDone={() => setAdding(false)} />
      </Modal>
      <Modal open={renaming} onClose={() => setRenaming(false)} title="Renommer le foyer">
        <RenameHouseholdForm household={household} onDone={() => setRenaming(false)} />
      </Modal>
    </Card>
  )
}

/** Everyone in the household, with a link to the others' pages. */
function MemberList({ household, currentId }: { household: Household; currentId: string }) {
  const setHouseholdRole = useAppStore((s) => s.setHouseholdRole)
  const removeHouseholdMember = useAppStore((s) => s.removeHouseholdMember)
  const peopleById = usePeopleById()

  const remove = (p: Person) => {
    const last = household.members.length === 1
    if (confirm(`Retirer ${fullName(p)} du foyer ?${last ? ' Le foyer, vide, sera supprimé.' : ''} Sa fiche est conservée.`)) removeHouseholdMember(household.id, p.id)
  }

  return (
    <ul className="divide-y divide-line">
      {householdMembers(household, peopleById).map(({ person: p, role }) => (
        <li key={p.id} className="flex items-center gap-2 px-5 py-2.5">
          <Avatar person={p} size="sm" />
          <div className="min-w-0 flex-1 text-sm font-medium break-words">
            {p.id === currentId ? (
              fullName(p)
            ) : (
              <Link to={`/people/${p.id}`} className="text-(--accent) hover:underline">
                {fullName(p)}
              </Link>
            )}
          </div>
          <HouseholdRoleSelect
            aria-label={`Rôle de ${fullName(p)}`}
            className="h-8 w-20 shrink-0 py-0 pr-1 pl-2 text-xs"
            value={role}
            onChange={(next) => setHouseholdRole(household.id, p.id, next)}
          />
          <IconButton aria-label={`Retirer ${fullName(p)} du foyer`} className="shrink-0 hover:text-red-600" onClick={() => remove(p)}>
            <X className="size-4" />
          </IconButton>
        </li>
      ))}
    </ul>
  )
}

function AddMembers({ household, onDone }: { household: Household; onDone: () => void }) {
  const households = useAppStore((s) => s.households)
  const addHouseholdMembers = useAppStore((s) => s.addHouseholdMembers)
  const timeZone = useAppStore((s) => s.timeZone)
  const peopleById = usePeopleById()
  const { error, saving, save } = useSave()

  const add = async (ids: string[]) => {
    if (saving) return
    const today = todayIn(timeZone)
    const members = ids.map((personId) => ({ personId, role: suggestedRole(peopleById.get(personId)?.birthdate, today) }))
    if (await save(() => addHouseholdMembers(household.id, members))) onDone()
  }

  return (
    <>
      <p className="mb-3 text-sm text-ink-soft">Les personnes inactives ou qui ont déjà un foyer ne sont pas proposées.</p>
      <PeoplePicker
        excludeIds={households.flatMap((h) => h.members.map((m) => m.personId))}
        onCancel={onDone}
        onConfirm={(ids) => void add(ids)}
      />
      {error && <ErrorMessage className="mt-3">{error}</ErrorMessage>}
    </>
  )
}
