import type { ReviewedRequest } from '@rassemble/shared'
import { formatRelative, fullName } from '../../lib/format'
import { usePeopleById } from '../../store/useAppStore'

/** "Par Sophie Martin, hier", for the admin who reviews the request. */
export function RequestAuthor({ request }: { request: ReviewedRequest }) {
  const author = usePeopleById().get(request.authorId ?? '')
  return (
    <span>
      Par {author ? fullName(author) : 'une personne retirée de l’annuaire'}
      {request.createdAt && `, ${formatRelative(request.createdAt)}`}
    </span>
  )
}
