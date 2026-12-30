import type { DepartmentRequest, RequestDesk } from '@rassemble/shared'
import { CalendarDays, ClipboardCheck, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Modal } from '../../components/ui/Modal'
import { formatDateYear, plural } from '../../lib/format'
import { api } from '../../lib/api'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { PastList } from './PastList'
import { byNewest } from './requestUtils'
import { DecisionDialog, LatestMessage, PartActions, PartDetails, PartStatus, type DecisionOpening } from './RequestPart'

export function MyRequests({ desk, onCompose }: { desk: RequestDesk; onCompose: () => void }) {
  const { mine } = desk
  const [past, setPast] = useState(false)
  const [opening, setOpening] = useState<DecisionOpening>()
  const pendingReplies = mine.reduce((total, request) => total + request.parts.filter((part) => part.state === 'clarify' && !part.unassigned).length, 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Mes demandes</h2>
        <Button size="sm" onClick={onCompose}><Send className="size-4" aria-hidden /> Faire une demande</Button>
      </div>
      {pendingReplies > 0 && <p className="rounded-2xl bg-amber-50 p-3 text-sm font-medium text-amber-800" role="status">{pendingReplies === 1 ? 'Un volet attend vos précisions.' : `${pendingReplies} volets attendent vos précisions.`}</p>}
      {!mine.length ? (
        <Card className="space-y-3 px-5 py-9 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl accent-fill text-white shadow-clay-color"><ClipboardCheck className="size-6" aria-hidden /></span>
          <p className="font-semibold">Vous n’avez aucune demande en cours.</p>
          <p className="text-sm text-ink-soft">Retrouvez ici les réponses des équipes à vos prochaines demandes.</p>
        </Card>
      ) : [...mine].sort(byNewest).map((request) => <MyRequest key={request.id} request={request} onChoose={setOpening} />)}
      {past ? (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Demandes terminées</h2>
          <PastList read={api.departmentRequests.pastMine} source={desk} keep={(request) => !mine.some((r) => r.id === request.id)} empty="Aucune autre demande terminée.">
            {(requests) => requests.map((request) => <MyRequest key={request.id} request={request} onChoose={setOpening} />)}
          </PastList>
        </section>
      ) : <div className="flex justify-center"><Button variant="secondary" onClick={() => setPast(true)}>Voir mes demandes terminées</Button></div>}
      {opening && <DecisionDialog opening={opening} role="author" part={mine.flatMap((r) => r.parts).find((p) => p.id === opening.id)} onClose={() => setOpening(undefined)} />}
    </div>
  )
}

function MyRequest({ request, onChoose }: { request: DepartmentRequest; onChoose: (opening: DecisionOpening) => void }) {
  const withdraw = useAppStore((s) => s.withdrawDepartmentRequest)
  const [confirming, setConfirming] = useState(false)
  const { saving, error, setError, save } = useSave()
  const completed = request.parts.filter((p) => p.state === 'accepted' || p.state === 'rejected' || p.state === 'withdrawn').length
  const canWithdraw = request.parts.some((p) => p.state !== 'withdrawn')

  return (
    <Card className="overflow-hidden">
      <div className="space-y-2 border-b border-line p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="break-words text-xs font-medium text-ink-soft">{request.circuitName}</p>
            <h3 className="mt-0.5 break-words text-lg font-semibold">{request.title}</h3>
          </div>
          <Badge tone={completed === request.parts.length ? 'slate' : 'blue'}>{completed} / {request.parts.length} traités</Badge>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-soft">
          <span>Envoyée le {formatDateYear(request.createdAt)}</span>
          {request.eventDate && <span className="flex items-center gap-1"><CalendarDays className="size-3.5 shrink-0" aria-hidden /> Date souhaitée : {formatDateYear(request.eventDate)}</span>}
        </div>
      </div>
      <div className="divide-y divide-line">
        {request.parts.map((part) => (
          <div key={part.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="break-words font-semibold">{part.departmentName}</h4>
              <PartStatus part={part} />
            </div>
            {part.unassigned && <p className="text-sm text-amber-900">Ce volet n’a plus de destinataire. Pour relancer l’équipe, faites une nouvelle demande après avoir vérifié qui la recevra. Les échanges précédents restent ici.</p>}
            <LatestMessage part={part} />
            <details className="text-sm">
              <summary className="cursor-pointer font-medium text-(--accent) focus-visible:outline-2 focus-visible:outline-(--accent)">Réponses et historique</summary>
              <div className="mt-3"><PartDetails part={part} /></div>
            </details>
            <PartActions part={part} role="author" onChoose={onChoose} />
          </div>
        ))}
      </div>
      {canWithdraw && <div className="flex justify-end border-t border-line bg-(--accent)/5 p-3">
        <Button size="sm" variant="danger" onClick={() => { setError(''); setConfirming(true) }}><Trash2 className="size-4" aria-hidden /> Retirer la demande</Button>
      </div>}
      <Modal open={confirming} title="Retirer ma demande" onClose={() => { if (!saving) setConfirming(false) }}>
        <div className="space-y-4">
          <div className="space-y-2 text-sm">
            <p className="break-words font-medium">{request.title}</p>
            <p className="text-ink-soft">Tous les volets seront marqués comme retirés ({plural(request.parts.length, 'volet')}), y compris les volets déjà traités. Les échanges resteront dans votre historique.</p>
          </div>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={saving} onClick={() => setConfirming(false)}>Annuler</Button>
            <Button variant="danger" disabled={saving || !canWithdraw} onClick={async () => { if (await save(() => withdraw(request.id))) setConfirming(false) }}>{saving ? 'Retrait en cours…' : 'Confirmer le retrait'}</Button>
          </div>
        </div>
      </Modal>
    </Card>
  )
}
