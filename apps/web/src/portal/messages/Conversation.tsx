import type { PrivateConversation, PrivateMessage } from '@rassemble/shared'
import { Ban, Flag, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BackLink } from '../../components/ui/BackLink'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Chat } from '../../components/ui/Chat'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { Modal } from '../../components/ui/Modal'
import { fullName } from '../../lib/format'
import { usePageVisible } from '../../lib/usePageVisible'
import { useSave } from '../../lib/useSave'
import type { PrivatePage } from '../../store/state'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { ReportMessage } from './ReportMessage'
import { useContacts } from './useContacts'

/** The same words as the API, whatever the reason. */
const REFUSAL = 'Vous ne pouvez pas écrire à cette personne.'

/** The conversation with one person, or the field to start it. */
export function Conversation({ personId, page }: { personId: string; page: PrivatePage }) {
  const person = usePeopleById().get(personId)
  const conversation = page.conversations?.find((c) => c.personId === personId)
  return (
    <>
      <BackLink to="/portal/messages">Messages</BackLink>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-bold tracking-tight wrap-anywhere">{person ? fullName(person) : 'Ancien membre'}</h1>
        {conversation && <BlockButton conversation={conversation} name={person?.firstName ?? 'cette personne'} />}
      </div>
      <Card className="flex h-[60vh] min-h-96 flex-col">{conversation ? <Thread conversation={conversation} page={page} /> : <FirstMessage personId={personId} />}</Card>
      <p className="text-xs text-ink-soft">Les administrateurs ne peuvent pas lire cette conversation dans l’application, sauf un message que l’un de vous deux leur signale. Elle n’est pas chiffrée de bout en bout.</p>
    </>
  )
}

function BlockButton({ conversation, name }: { conversation: PrivateConversation; name: string }) {
  const block = useAppStore((s) => s.blockPrivateConversation)
  const { blocked } = conversation
  const change = () => {
    if (!blocked && !confirm(`Bloquer ${name} ? Plus aucun message ne passera, dans les deux sens. L’application ne l’annonce pas à cette personne. Vous pourrez débloquer à tout moment.`)) return
    block(conversation, !blocked)
  }
  return (
    <Button size="sm" variant={blocked ? 'secondary' : 'danger'} onClick={change}>
      <Ban className="size-4" aria-hidden /> {blocked ? 'Débloquer' : 'Bloquer'}
    </Button>
  )
}

/** Nothing written yet between us. */
function FirstMessage({ personId }: { personId: string }) {
  const send = useAppStore((s) => s.sendPrivateMessage)
  const { contacts, error, retry } = useContacts()
  if (!contacts) return <HistoryPending error={error} retry={retry} />
  return <Chat className="flex-1" messages={[]} empty="Aucun message entre vous pour le moment." onSend={(text, id) => send(personId, text, id)} closed={!contacts.has(personId) && REFUSAL} />
}

function Thread({ conversation, page: { thread, error } }: { conversation: PrivateConversation; page: PrivatePage }) {
  const { id, personId, blocked, canWrite } = conversation
  const me = useAppStore((s) => s.currentUserId)
  const peopleById = usePeopleById()
  const send = useAppStore((s) => s.sendPrivateMessage)
  const refresh = useAppStore((s) => s.refreshPrivateMessages)
  const markRead = useAppStore((s) => s.markPrivateMessagesRead)
  const remove = useAppStore((s) => s.deletePrivateMessage)
  const [reporting, setReporting] = useState<PrivateMessage | null>(null)
  const visible = usePageVisible()
  const received = thread?.messages.findLast((m) => !m.mine)?.id

  // Seen only when this screen is looked at, then again for each message that arrives.
  useEffect(() => {
    if (visible && received) void markRead(id, received)
  }, [visible, received, id, markRead])

  if (!thread) return <HistoryPending error={error} retry={() => void refresh()} />

  const erase = (m: PrivateMessage) => {
    if (confirm('Supprimer ce message ? Son texte est effacé pour vous deux. Une copie ne reste que s’il a déjà été signalé aux administrateurs.')) remove(id, m.id)
  }
  const action = (m: PrivateMessage) => {
    if (m.reported) return <span className="shrink-0 text-xs text-ink-soft">Signalé</span>
    if (m.text === null) return null
    const start = m.text.length > 40 ? `${m.text.slice(0, 40)}…` : m.text
    return m.mine ? (
      <IconButton aria-label={`Supprimer mon message : ${start}`} title="Supprimer" onClick={() => erase(m)}>
        <Trash2 className="size-4" />
      </IconButton>
    ) : (
      <IconButton aria-label={`Signaler ce message : ${start}`} title="Signaler" onClick={() => setReporting(m)}>
        <Flag className="size-4" />
      </IconButton>
    )
  }

  return (
    <>
      <Chat
        className="flex-1"
        messages={thread.messages.map((m) => ({ ...m, author: peopleById.get(m.mine ? me : personId), action: action(m) }))}
        empty="Aucun message entre vous pour le moment."
        older={thread.more && <OlderButton conversationId={id} />}
        onSend={(text, messageId) => send(personId, text, messageId)}
        closed={blocked ? 'Vous avez bloqué cette personne : plus aucun message ne passe entre vous.' : !canWrite && REFUSAL}
      />
      <Modal open={!!reporting} onClose={() => setReporting(null)} title="Signaler ce message">
        {reporting && <ReportMessage conversationId={id} message={reporting} onClose={() => setReporting(null)} />}
      </Modal>
    </>
  )
}

function OlderButton({ conversationId }: { conversationId: string }) {
  const readOlder = useAppStore((s) => s.readOlderPrivateMessages)
  const { error, saving, save } = useSave()
  return (
    <div className="space-y-2">
      <Button size="sm" variant="secondary" disabled={saving} onClick={() => void save(() => readOlder(conversationId))}>
        Voir les messages plus anciens
      </Button>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </div>
  )
}
