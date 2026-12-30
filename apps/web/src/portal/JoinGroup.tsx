import type { Group } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Field, Textarea } from '../components/ui/Field'
import { formatRelative } from '../lib/format'
import { requestOf } from '../modules/groups/groupUtils'
import { useSave } from '../lib/useSave'
import { useAppStore } from '../store/useAppStore'

/** Same limit as the API. */
const MAX_MESSAGE = 500

/** What a non-member can do: join an open group, or send a request and follow it. */
export function JoinGroup({ group }: { group: Group }) {
  const joinGroup = useAppStore((s) => s.joinGroup)
  const withdraw = useAppStore((s) => s.withdrawJoinRequest)
  const request = useAppStore((s) => requestOf(s.groupRequests, group.id, s.currentUserId))
  const [writing, setWriting] = useState(false)

  if (group.access === 'open') return <LinkButton about={group.name} onClick={() => joinGroup(group.id)}>Rejoindre ce groupe</LinkButton>

  if (request?.status === 'pending')
    return (
      <div className="mt-3 space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2 text-ink-soft">
          <Badge tone="amber">Demande en attente</Badge> {formatRelative(request.createdAt)}
        </div>
        {request.message && <p className="break-words whitespace-pre-line text-ink-soft">{request.message}</p>}
        <Button size="sm" variant="danger" onClick={() => confirm(`Retirer votre demande pour « ${group.name} » ?`) && withdraw(request)}>
          Retirer ma demande
        </Button>
      </div>
    )

  if (writing) return <RequestForm groupId={group.id} onClose={() => setWriting(false)} />

  return (
    <div className="mt-3">
      {request && <Badge tone="red">Demande refusée</Badge>}
      <LinkButton about={group.name} onClick={() => setWriting(true)}>{request ? 'Envoyer une nouvelle demande' : 'Demander à rejoindre'}</LinkButton>
    </div>
  )
}

function LinkButton({ about, onClick, children }: { about: string; onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className="mt-3 block text-sm font-semibold text-(--accent) hover:underline">
      {children}
      <span className="sr-only"> : {about}</span>
    </button>
  )
}

function RequestForm({ groupId, onClose }: { groupId: string; onClose: () => void }) {
  const requestToJoin = useAppStore((s) => s.requestToJoin)
  const [message, setMessage] = useState('')
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await save((id) => requestToJoin(groupId, message.trim(), id))) onClose()
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3">
      <Field label="Message au responsable (facultatif)">
        <Textarea autoFocus value={message} onChange={(e) => setMessage(e.target.value)} maxLength={MAX_MESSAGE} />
      </Field>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" type="submit" disabled={saving}>
          Envoyer la demande
        </Button>
        <Button size="sm" variant="secondary" onClick={onClose}>
          Annuler
        </Button>
      </div>
    </form>
  )
}
