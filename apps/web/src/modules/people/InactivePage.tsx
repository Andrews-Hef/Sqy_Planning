import type { Person } from '@rassemble/shared'
import { useState } from 'react'
import { Avatar } from '../../components/ui/Avatar'
import { BackLink } from '../../components/ui/BackLink'
import { MembershipBadge } from '../../components/ui/Badge'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Card, EmptyCard } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { PageHeader } from '../../components/ui/PageHeader'
import { formatDateYear, fullName } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { useInactivePeople } from './useInactivePeople'

/** Super-admins: fiches to keep or to delete. Deleting goes through the fiche, which says what would be lost. */
export function InactivePage() {
  const { inactive, loading, error, retry } = useInactivePeople()
  const keepPerson = useAppStore((s) => s.keepPerson)
  const { error: refused, saving, save } = useSave()
  /** Kept here, before the list is read again. */
  const [kept, setKept] = useState<Set<string>>(new Set())
  const left = inactive.filter(({ person }) => !kept.has(person.id))

  const keep = async (person: Person) => {
    if (await save(() => keepPerson(person.id))) setKept((s) => new Set(s).add(person.id))
  }

  return (
    <>
      <BackLink to="/people">Personnes</BackLink>
      <PageHeader title="Fiches sans activité" subtitle="Aucune trace dans Rassemble depuis 3 ans. Rien n’est effacé sans votre décision." />
      <p className="mb-5 max-w-3xl text-sm text-ink-soft">
        Une personne peut venir sans laisser de trace ici : vérifiez avant de supprimer. « Garder » repousse la question de 3 ans. Pour supprimer, ouvrez la fiche : elle indique ce qui serait perdu.
      </p>
      {refused && <ErrorMessage className="mb-4">{refused}</ErrorMessage>}
      {error ? (
        <Card className="space-y-3 p-5">
          <ErrorMessage>{error}</ErrorMessage>
          <Button variant="secondary" onClick={retry}>
            Réessayer
          </Button>
        </Card>
      ) : loading ? (
        <Card className="p-5 text-sm text-ink-soft" role="status">
          Recherche des fiches…
        </Card>
      ) : left.length === 0 ? (
        <EmptyCard>Aucune fiche à revoir.</EmptyCard>
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {left.map(({ person, lastActivity }) => (
              <li key={person.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <Avatar person={person} />
                <div className="min-w-0 flex-1 basis-48">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium wrap-anywhere">{fullName(person)}</span>
                    <MembershipBadge status={person.status} />
                  </div>
                  <div className="text-xs text-ink-soft">Dernière trace : {formatDateYear(lastActivity)}</div>
                </div>
                <div className="flex gap-2">
                  <ButtonLink to={`/people/${person.id}`} variant="secondary" className="min-h-10 py-2" aria-label={`Ouvrir la fiche de ${fullName(person)}`}>
                    Ouvrir la fiche
                  </ButtonLink>
                  <Button onClick={() => void keep(person)} disabled={saving} aria-label={`Garder ${fullName(person)}`}>
                    Garder
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}
