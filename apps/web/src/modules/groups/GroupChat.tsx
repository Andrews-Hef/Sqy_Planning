import { useMemo } from 'react'
import { Chat } from '../../components/ui/Chat'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { bySentAt } from './groupUtils'

/** Simple group chat; messages are posted as the current user. */
export function GroupChat({ groupId, className }: { groupId: string; className?: string }) {
  const allMessages = useAppStore((s) => s.groupMessages)
  const currentUserId = useAppStore((s) => s.currentUserId)
  const send = useAppStore((s) => s.sendGroupMessage)
  const peopleById = usePeopleById()

  const messages = useMemo(
    () =>
      allMessages
        .filter((m) => m.groupId === groupId)
        .sort(bySentAt)
        .map((m) => ({ ...m, mine: m.personId === currentUserId, author: peopleById.get(m.personId) })),
    [allMessages, groupId, currentUserId, peopleById],
  )

  return <Chat messages={messages} onSend={(text, id) => send(groupId, text, id)} empty="Aucun message. Lancez la discussion !" className={className} />
}
