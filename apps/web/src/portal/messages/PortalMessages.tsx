import type { PrivateConversation } from '@rassemble/shared'
import { ChevronRight, PenLine, SearchX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { BackLink } from '../../components/ui/BackLink'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card, EmptyCard } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { Masked } from '../../components/ui/Masked'
import { Modal } from '../../components/ui/Modal'
import { EmptyState } from '../../components/ui/PageHeader'
import { formatRelative, fullName, plural } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { useViewing } from '../../store/useViewAsStore'
import { ContactList } from './ContactList'
import { Conversation } from './Conversation'
import { useHasMessages } from './useHasMessages'

/** My private messages: the list, or the conversation with one person. */
export function PortalMessages() {
  const { personId } = useParams()
  const viewing = useViewing()
  const allowed = useHasMessages()

  if (viewing) {
    return (
      <div className="space-y-4">
        <h1 className="text-3xl font-bold tracking-tight">Messages</h1>
        <Card className="p-4">
          <Masked />
        </Card>
      </div>
    )
  }
  if (!allowed) {
    return (
      <Card>
        <EmptyState icon={<SearchX className="size-6" />} title="Page introuvable" page>
          <Link to="/portal" className="font-semibold text-(--accent) hover:underline">
            Retour à l’accueil
          </Link>
        </EmptyState>
      </Card>
    )
  }
  return <Messages personId={personId} />
}

function Messages({ personId }: { personId?: string }) {
  const open = useAppStore((s) => s.openPrivateMessages)
  const show = useAppStore((s) => s.showPrivateConversation)
  const refresh = useAppStore((s) => s.refreshPrivateMessages)
  const page = useAppStore((s) => s.privatePage)
  useEffect(() => open(), [open])
  useEffect(() => show(personId), [show, personId])

  if (!page?.conversations || page.personId !== personId) {
    return (
      <div className="space-y-4">
        {personId ? <BackLink to="/portal/messages">Messages</BackLink> : <BackLink to="/portal">Accueil</BackLink>}
        <h1 className="text-3xl font-bold tracking-tight">Messages</h1>
        <Card>
          <HistoryPending error={page?.error} retry={() => void refresh()} />
        </Card>
      </div>
    )
  }
  return (
    <div className="space-y-4">
      {personId ? <Conversation key={personId} personId={personId} page={page} /> : <ConversationList conversations={page.conversations} />}
      {page.error && <ErrorMessage>{page.error}</ErrorMessage>}
    </div>
  )
}

export function ConversationList({ conversations }: { conversations: PrivateConversation[] }) {
  const peopleById = usePeopleById()
  const [choosing, setChoosing] = useState(false)

  return (
    <>
      <div>
        <BackLink to="/portal">Accueil</BackLink>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight">Messages</h1>
          <Button onClick={() => setChoosing(true)}>
            <PenLine className="size-4" aria-hidden /> Nouveau message
          </Button>
        </div>
      </div>
      {conversations.length === 0 ? (
        <EmptyCard>Aucun message pour le moment. Vous pouvez écrire aux personnes de vos groupes et à celles de l’annuaire.</EmptyCard>
      ) : (
        <ul className="space-y-3">
          {conversations.map(({ id, personId, lastMessage, unread, blocked }) => {
            const person = peopleById.get(personId)
            return (
              <li key={id}>
                <Link to={`/portal/messages/${personId}`} className="block rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)">
                  <Card className="flex items-center gap-3 p-4 transition hover:-translate-y-0.5">
                    {person && <Avatar person={person} />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="min-w-0 font-semibold wrap-anywhere">{person ? fullName(person) : 'Ancien membre'}</span>
                        {unread > 0 && <Badge className="accent-fill text-white">{plural(unread, 'non lu')}</Badge>}
                        {blocked && <Badge>Bloqué</Badge>}
                      </div>
                      <div className="truncate text-sm text-ink-soft">
                        {formatRelative(lastMessage.sentAt)} · {lastMessage.mine && 'Vous : '}
                        {lastMessage.text ?? 'Message supprimé'}
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-ink-soft" aria-hidden />
                  </Card>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-sm text-ink-soft">
        Les administrateurs ne peuvent pas lire vos messages dans l’application, sauf celui que l’un de vous deux leur signale. Les messages ne sont pas chiffrés de bout en bout : la personne qui gère le serveur pourrait techniquement y accéder.
      </p>
      <Modal open={choosing} onClose={() => setChoosing(false)} title="À qui écrire ?">
        <ContactList />
      </Modal>
    </>
  )
}
