import { MessagesSquare, SendHorizontal } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { cn, formatRelative } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { Avatar } from './Avatar'
import { IconButton } from './Button'
import { ErrorMessage } from './ErrorMessage'

export interface ChatMessage {
  id: string
  mine: boolean
  /** Absent: that fiche is gone. */
  author?: { id: string; firstName: string; lastName: string }
  sentAt: string
  /** null: deleted by its author. */
  text: string | null
  /** Beside the message. */
  action?: ReactNode
}

interface Props {
  /** Oldest first. */
  messages: ChatMessage[]
  onSend: (text: string, id: string) => Promise<void>
  /** Said when there is no message yet. */
  empty: string
  /** Above the oldest message. */
  older?: ReactNode
  /** In place of the field, when nothing can be written. */
  closed?: ReactNode
  className?: string
}

/** Messages and the field to write one, for a group as for two people. */
export function Chat({ messages, onSend, empty, older, closed, className }: Props) {
  const [text, setText] = useState('')
  const { error, saving, save, renew } = useSave()
  const listRef = useRef<HTMLOListElement>(null)
  const shown = useRef<{ first?: string; last?: string; height: number }>({ height: 0 })

  // Keep the latest message in view; when older ones are added above, stay on the same message.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const [first, last] = [messages[0]?.id, messages.at(-1)?.id]
    if (last !== shown.current.last) list.scrollTop = list.scrollHeight
    else if (first !== shown.current.first) list.scrollTop += list.scrollHeight - shown.current.height
    shown.current = { first, last, height: list.scrollHeight }
  })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t || saving) return
    // What was typed meanwhile stays.
    if (await save((id) => onSend(t, id))) setText((now) => (now === text ? '' : now))
  }

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <ol ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-live="polite">
        {older && <li className="text-center">{older}</li>}
        {messages.length === 0 && (
          <li className="flex flex-col items-center py-10 text-center text-sm text-ink-soft">
            <MessagesSquare className="mb-2 size-6 text-(--accent)" />
            {empty}
          </li>
        )}
        {messages.map(({ id, mine, author, sentAt, text, action }) => (
          <li key={id} className={cn('flex items-end gap-2', mine && 'flex-row-reverse')}>
            {author && <Avatar person={author} size="sm" />}
            <div className={cn('max-w-[75%] min-w-0', mine && 'text-right')}>
              <div className="mb-0.5 text-xs text-ink-soft">
                {mine ? 'Vous' : author ? author.firstName : 'Ancien membre'} · {formatRelative(sentAt)}
              </div>
              <div
                className={cn(
                  'inline-block max-w-full rounded-2xl px-3.5 py-2 text-left text-sm wrap-anywhere',
                  mine ? 'rounded-br-md' : 'rounded-bl-md',
                  text === null ? 'border border-line text-ink-soft italic' : mine ? 'accent-fill text-white' : 'bg-(--accent)/8 text-ink',
                )}
              >
                {text ?? 'Message supprimé'}
              </div>
            </div>
            {action}
          </li>
        ))}
      </ol>
      {error && <ErrorMessage className="mx-3 mb-2">{error}</ErrorMessage>}
      {closed ? (
        <p role="status" className="border-t border-line px-5 py-4 text-sm text-ink-soft">
          {closed}
        </p>
      ) : (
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
            className="h-10 min-w-0 flex-1 rounded-full border border-line bg-(--accent)/5 px-4 text-sm focus:border-(--accent) focus:bg-white focus:ring-3 focus:ring-(--accent)/15 focus:outline-none"
          />
          <IconButton type="submit" aria-label="Envoyer" disabled={!text.trim()} className="size-10 rounded-full accent-fill text-white hover:accent-fill hover:text-white hover:brightness-110">
            <SendHorizontal className="size-4" />
          </IconButton>
        </form>
      )}
    </div>
  )
}
