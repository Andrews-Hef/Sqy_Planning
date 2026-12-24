import { useState } from 'react'
import type { Person } from '@rassemble/shared'
import { useNavigate, useParams } from 'react-router-dom'
import { Card } from '../../components/ui/Card'
import { BackLink } from '../../components/ui/BackLink'
import { PageHeader } from '../../components/ui/PageHeader'
import { changesSince } from '../../lib/changes'
import { fullName } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { PersonForm } from './PersonForm'
import { PersonNotFound } from './PersonNotFound'

/** No requests for accounts, tasks or attendance history on delegated fiches. */
export function DelegatedPerson() {
  const { personId } = useParams()
  const person = useAppStore((s) => s.people.find((p) => p.id === personId))
  const update = useAppStore((s) => s.updatePerson)
  const navigate = useNavigate()
  const back = () => navigate('/people')

  if (!person) return <PersonNotFound />

  return (
    <>
      <BackLink to="/people">Personnes</BackLink>
      <PageHeader title={fullName(person)} />
      <Card className="p-5">
        <EditPerson key={person.id} person={person} onCancel={back} onSubmit={async (initial, draft) => {
          await update(initial.id, changesSince<Omit<Person, 'id'>>(initial, draft))
          back()
        }} />
      </Card>
    </>
  )
}

function EditPerson({ person, onCancel, onSubmit }: { person: Person; onCancel: () => void; onSubmit: (initial: Person, draft: Omit<Person, 'id'>) => Promise<void> }) {
  const [initial] = useState(person)
  return <PersonForm initial={initial} onCancel={onCancel} onSubmit={(draft) => onSubmit(initial, draft)} />
}
