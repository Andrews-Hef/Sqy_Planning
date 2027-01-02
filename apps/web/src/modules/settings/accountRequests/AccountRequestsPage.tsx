import type { AccountRequest } from '@rassemble/shared'
import { Inbox, UserCheck, X } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { BackLink } from '../../../components/ui/BackLink'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { Modal } from '../../../components/ui/Modal'
import { EmptyState, PageHeader } from '../../../components/ui/PageHeader'
import { formatDateYear, fullName } from '../../../lib/format'
import { useSave } from '../../../lib/useSave'
import { useAppStore, usePeopleById } from '../../../store/useAppStore'
import { AcceptRequest } from './AcceptRequest'
import { accountWith, isOld, seen } from './accountRequestUtils'

/** Requests for an account, the oldest first. */
export function AccountRequestsPage() {
  const requests = useAppStore((s) => s.accountRequests)
  const reject = useAppStore((s) => s.rejectAccountRequest)
  // Kept here: the window still says what happened once the request has left the list.
  const [reviewed, setReviewed] = useState<AccountRequest | null>(null)
  const close = useCallback(() => setReviewed(null), [])
  const { error, saving, save } = useSave()

  const refuse = (request: AccountRequest) => {
    if (confirm(`Refuser la demande de ${fullName(request)} ? Elle est effacée, avec son mot de passe. L’application ne prévient pas la personne.`)) void save(() => reject(request.id, seen(request)))
  }

  return (
    <div className="mx-auto max-w-3xl">
      <BackLink to="/settings">Réglages</BackLink>
      <PageHeader title="Demandes de compte" subtitle="Aucune de ces personnes ne peut se connecter avant votre accord." />
      {error && <ErrorMessage className="mb-3">{error}</ErrorMessage>}
      {requests.length === 0 ? (
        <Card>
          <EmptyState icon={<Inbox className="size-6" />} title="Aucune demande en attente">
            Les demandes envoyées depuis la page de connexion apparaîtront ici.
          </EmptyState>
        </Card>
      ) : (
        <ul className="space-y-3">
          {requests.map((request) => (
            <li key={request.id}>
              <RequestCard request={request} busy={saving} onAccept={() => setReviewed(request)} onRefuse={() => refuse(request)} />
            </li>
          ))}
        </ul>
      )}
      <Modal open={!!reviewed} onClose={close} title={reviewed ? `Demande de ${fullName(reviewed)}` : ''} size="lg">
        {reviewed && <AcceptRequest key={reviewed.id} request={reviewed} onClose={close} />}
      </Modal>
    </div>
  )
}

function RequestCard({ request, busy, onAccept, onRefuse }: { request: AccountRequest; busy: boolean; onAccept: () => void; onRefuse: () => void }) {
  const holder = useAppStore((s) => accountWith(request, s.accounts))
  const person = usePeopleById().get(holder?.personId ?? '')
  const name = fullName(request)
  return (
    <Card className="space-y-3 p-5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 text-base font-semibold wrap-anywhere">{name}</h2>
        {isOld(request) && <Badge tone="amber">Sans réponse depuis 90 jours</Badge>}
      </div>
      <div className="space-y-0.5 text-ink-soft">
        <p className="break-all">{request.email}</p>
        {request.phone && <p className="wrap-anywhere">{request.phone}</p>}
        <p>Envoyée le {formatDateYear(request.createdAt)}</p>
      </div>
      {request.message && <p className="whitespace-pre-line wrap-anywhere">{request.message}</p>}
      {holder && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-800">
          Cette adresse a déjà un compte
          {person && (
            <>
              , celui de{' '}
              <Link to={`/people/${person.id}`} className="font-semibold underline">
                {fullName(person)}
              </Link>
            </>
          )}
          . La demande ne peut qu’être refusée. Si la personne a oublié son mot de passe, créez un nouveau lien depuis sa fiche.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!holder && (
          <Button size="sm" onClick={onAccept} aria-label={`Vérifier et accepter la demande de ${name}`}>
            <UserCheck className="size-4" aria-hidden /> Vérifier et accepter
          </Button>
        )}
        <Button size="sm" variant="secondary" disabled={busy} onClick={onRefuse} aria-label={`Refuser la demande de ${name}`}>
          <X className="size-4" aria-hidden /> Refuser
        </Button>
      </div>
    </Card>
  )
}
