import type { RequestCircuit, RequestDepartment } from '@rassemble/shared'
import { Plus, Trash2, UserRound, X } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '../../../components/ui/Badge'
import { Button, IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Field, Input } from '../../../components/ui/Field'
import { SearchInput } from '../../../components/ui/SearchInput'
import { normalize, plural } from '../../../lib/format'
import { REQUEST_LIMITS } from './requestSettingsRules'

export interface RecipientAccount {
  id: string
  name: string
  email: string
  active: boolean
}

interface Props {
  department: RequestDepartment
  accounts: RecipientAccount[]
  circuits: RequestCircuit[]
  onChange: (department: RequestDepartment) => void
  onRemove: () => void
}

export function DepartmentEditor({ department, accounts, circuits, onChange, onRemove }: Props) {
  const [query, setQuery] = useState('')
  const selectedIds = department.recipientIds
  const selected = selectedIds.map((id) => accounts.find((account) => account.id === id) ?? { id, name: 'Compte indisponible', email: '', active: false })
  const activeCount = selected.filter((account) => account.active).length
  const filtered = accounts.filter((account) => account.active && !selectedIds.includes(account.id) && normalize(`${account.name} ${account.email}`).includes(normalize(query.trim())))
  const referenced = circuits.filter((circuit) => circuit.steps.some((step) => step.departmentId === department.id))
  const full = selectedIds.length >= REQUEST_LIMITS.recipients
  const changeRecipients = (ids: string[]) => onChange({ ...department, recipientIds: ids })

  return (
    <Card className="min-w-0 space-y-5 p-4 sm:p-5">
      <h2 className="font-semibold">Département</h2>
      <Field label="Nom du département">
        <Input value={department.name} maxLength={REQUEST_LIMITS.name} placeholder="Par ex. Communication" onChange={(e) => onChange({ ...department, name: e.target.value })} />
      </Field>
      <section className="space-y-3" aria-label="Destinataires du département">
        <div>
          <h3 className="font-semibold">Destinataires habilités</h3>
          <p className="mt-1 text-sm text-ink-soft">Ces comptes pourront recevoir et traiter le volet de la demande destiné à ce département. L’ajout d’un destinataire s’applique aux nouvelles demandes.</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-ink-soft">{plural(activeCount, 'destinataire actif', 'destinataires actifs')} · {selectedIds.length}/{REQUEST_LIMITS.recipients}</p>
          {activeCount === 0 && <Badge tone="amber">Aucun destinataire actif</Badge>}
        </div>
        {selected.length > 0 && (
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {selected.map((account) => (
              <li key={account.id} className="flex items-center gap-2 p-3">
                <UserRound className="size-4 shrink-0 text-ink-soft" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold break-words">{account.name}</p>
                  {account.email && <p className="text-xs break-all text-ink-soft">{account.email}</p>}
                  {!account.active && <Badge tone="amber" className="mt-1">Compte inactif</Badge>}
                </div>
                <IconButton title="Retirer le destinataire" aria-label={`Retirer ${account.name} des destinataires`} onClick={() => changeRecipients(selectedIds.filter((id) => id !== account.id))}><X className="size-4" /></IconButton>
              </li>
            ))}
          </ul>
        )}
        {full ? <p className="text-sm text-ink-soft">Ce département a atteint le nombre maximal de destinataires.</p> : (
          <div className="space-y-2">
            <SearchInput aria-label="Rechercher un compte actif" placeholder="Ajouter par nom ou adresse e-mail…" value={query} onChange={(e) => setQuery(e.target.value)} />
            {query.trim() && (filtered.length ? (
              <div>
                <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-2xl border border-line">
                  {filtered.slice(0, 30).map((account) => (
                    <li key={account.id} className="flex items-center gap-2 p-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold break-words">{account.name}</p>
                        <p className="text-xs break-all text-ink-soft">{account.email}</p>
                      </div>
                      <IconButton aria-label={`Ajouter ${account.name} aux destinataires`} title="Ajouter" onClick={() => changeRecipients([...selectedIds, account.id])}><Plus className="size-4" /></IconButton>
                    </li>
                  ))}
                </ul>
                {filtered.length > 30 && <p className="mt-2 text-xs text-ink-soft">Affinez la recherche pour voir d’autres comptes.</p>}
              </div>
            ) : <p className="text-sm text-ink-soft">Aucun compte actif disponible ne correspond à la recherche.</p>)}
          </div>
        )}
      </section>
      <div className="space-y-2 border-t border-line pt-4">
        {referenced.length > 0 && (
          <p className="text-sm text-ink-soft break-words">Retirez d’abord les étapes de ce département dans les circuits suivants. {referenced.map((circuit) => circuit.name || 'Circuit sans nom').join(' · ')}</p>
        )}
        <Button variant="danger" disabled={referenced.length > 0} onClick={onRemove}><Trash2 className="size-4" aria-hidden /> Retirer ce département</Button>
      </div>
    </Card>
  )
}
