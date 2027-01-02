import { MessagesSquare, SendHorizontal } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Avatar } from '../../components/ui/Avatar'
import { IconButton } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { cn, formatRelative } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { bySentAt } from './groupUtils'

/** Simple group chat; messages are posted as the current user. */
export function GroupChat({ groupId, className }: { groupId: string; className?: string }) {
  const allMessages = useAppStore((s) => s.groupMessages)
  const currentUserId = useAppStore((s) => s.currentUserId)
  const send = useAppStore((s) => s.sendGroupMessage)
  const peopleById = usePeopleById()
  const [text, setText] = useState('')
  const { error, saving, save, renew } = useSave()
  const listRef = useRef<HTMLOListElement>(null)

  const messages = useMemo(
    () => allMessages.filter((m) => m.groupId === groupId).sort(bySentAt),
    [allMessages, groupId],
  )

  // Keep the latest message in view.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages.length])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t || saving) return
    // What was typed meanwhile stays.
    if (await save((id) => send(groupId, t, id))) setText((now) => (now === text ? '' : now))
  }

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <ol ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-live="polite">
        {messages.length === 0 && (
          <li className="flex flex-col items-center py-10 text-center text-sm text-ink-soft">
            <MessagesSquare className="mb-2 size-6 text-(--accent)" />
            Aucun message. Lancez la discussion !
          </li>
        )}
        {messages.map((m) => {
          const author = peopleById.get(m.personId)
          const mine = m.personId === currentUserId
          return (
            <li key={m.id} className={cn('flex items-end gap-2', mine && 'flex-row-reverse')}>
              {author && <Avatar person={author} size="sm" />}
              <div className={cn('max-w-[75%]', mine && 'text-right')}>
                <div className="mb-0.5 text-xs text-ink-soft">
                  {mine ? 'Vous' : author ? author.firstName : 'Ancien membre'} · {formatRelative(m.sentAt)}
                </div>
                <div
                  className={cn(
                    'inline-block max-w-full rounded-2xl px-3.5 py-2 text-left text-sm wrap-anywhere',
                    mine ? 'rounded-br-md accent-fill text-white' : 'rounded-bl-md bg-(--accent)/8 text-ink',
                  )}
                >
                  {m.text}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      {error && <ErrorMessage className="mx-3 mb-2">{error}</ErrorMessage>}
      <form onSubmit={submit} className="flex items-center gap-2 border-t border-line p-3">
        <input
          aria-label="Votre message"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            // Another text is another message.
            renew()
          }}
          placeholder="Écrire un message…"
          className="h-10 flex-1 rounded-full border border-line bg-(--accent)/5 px-4 text-sm focus:border-(--accent) focus:bg-white focus:ring-3 focus:ring-(--accent)/15 focus:outline-none"
        />
        <IconButton type="submit" aria-label="Envoyer" disabled={!text.trim()} className="size-10 rounded-full accent-fill text-white hover:accent-fill hover:text-white hover:brightness-110">
          <SendHorizontal className="size-4" />
        </IconButton>
      </form>
    </div>
  )
}
