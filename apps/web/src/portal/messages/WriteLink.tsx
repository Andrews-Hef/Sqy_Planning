import { PenLine } from 'lucide-react'
import { ButtonLink } from '../../components/ui/Button'
import { cn, fullName } from '../../lib/format'

/** Opens the conversation with this person. Only for those the API lets write to. */
export function WriteLink({ person, className }: { person: { id: string; firstName: string; lastName: string }; className?: string }) {
  return (
    <ButtonLink to={`/portal/messages/${person.id}`} variant="secondary" aria-label={`Écrire à ${fullName(person)}`} className={cn('min-h-9 shrink-0 px-3 py-1', className)}>
      <PenLine className="size-4" aria-hidden /> Écrire
    </ButtonLink>
  )
}
