import { CheckCircle2, ClipboardList, Inbox, Send } from 'lucide-react'
import { useState } from 'react'
import { Card } from '../../components/ui/Card'
import { Tabs, type TabItem } from '../../components/ui/Tabs'
import { useAppStore } from '../../store/useAppStore'
import { MyRequests } from './MyRequests'
import { RequestCompose } from './RequestCompose'
import { RequestInbox } from './RequestInbox'
import { inboxGroup } from './requestUtils'

type View = 'mine' | 'compose' | 'inbox'

export function PortalRequests() {
  const desk = useAppStore((s) => s.requestDesk)
  const [selected, setSelected] = useState<View>('mine')
  const [sent, setSent] = useState(false)
  const [formKey, setFormKey] = useState(0)
  // The route handles loading and failed snapshots.
  if (!desk) return null
  const hasInbox = desk.receives || desk.inbox.length > 0
  const view = selected === 'inbox' && !hasInbox ? 'mine' : selected
  const replies = desk.mine.reduce((n, r) => n + r.parts.filter((p) => p.state === 'clarify' && !p.unassigned).length, 0)
  const todo = desk.inbox.filter((p) => inboxGroup(p) === 'todo').length
  const tabs: TabItem<View>[] = [
    { id: 'mine', label: 'Mes demandes', icon: ClipboardList, count: replies || undefined, urgent: replies > 0 },
    { id: 'compose', label: 'Faire une demande', icon: Send },
  ]
  if (hasInbox) tabs.push({ id: 'inbox', label: 'Boîte de réception', icon: Inbox, count: todo || undefined, urgent: todo > 0 })

  const changeView = (value: View) => { setSent(false); setSelected(value) }
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Demandes</h1>
        <p className="mt-1 text-ink-soft">Contactez les départements de l’église et suivez la réponse de chaque équipe.</p>
      </div>
      {sent && <Card role="status" className="flex items-start gap-2 border-green-200 bg-green-50 p-3 text-sm text-green-800"><CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> Votre demande a été envoyée. Vous pouvez suivre ici les réponses des départements.</Card>}
      <Tabs label="Espace des demandes" value={view} onChange={changeView} tabs={tabs}>
        {view === 'mine' && <MyRequests mine={desk.mine} onCompose={() => changeView('compose')} />}
        {/* Preserve an unfinished form when the member visits another tab. */}
        <div hidden={view !== 'compose'}><RequestCompose key={formKey} desk={desk} onSent={() => { setSelected('mine'); setFormKey((key) => key + 1); setSent(true) }} /></div>
        {view === 'inbox' && hasInbox && <RequestInbox inbox={desk.inbox} />}
      </Tabs>
    </div>
  )
}
