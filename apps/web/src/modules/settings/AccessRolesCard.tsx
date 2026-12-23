import type { AccessRole, Account } from '@rassemble/shared'
import { Pencil, Plus, Shield, Trash2, Users } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Select } from '../../components/ui/Field'
import { SearchInput } from '../../components/ui/SearchInput'
import { Tabs } from '../../components/ui/Tabs'
import { byName, fullName } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { PermissionSummary, RoleAssignmentEditor, RoleEditor } from './AccessRoleForms'
import { assignedRoles, effectivePermissions, matchesAccount, matchesRole } from './accessRoles'

const countLabel = (n: number, singular: string, plural: string) => `${n} ${n === 1 ? singular : plural}`

type Tab = 'roles' | 'members'

/** Delegated rights can be combined on any existing member account. */
export function AccessRolesCard() {
  const roles = useAppStore((s) => s.accessRoles)
  const accounts = useAppStore((s) => s.accounts)
  const removeAccessRole = useAppStore((s) => s.removeAccessRole)
  const peopleById = usePeopleById()
  const [tab, setTab] = useState<Tab>('roles')
  const [roleSearch, setRoleSearch] = useState('')
  const [memberSearch, setMemberSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<AccessRole>()
  const [assigning, setAssigning] = useState<Account>()
  const { error, saving, save } = useSave()

  const name = (account: Account) => {
    const person = peopleById.get(account.personId)
    return person ? fullName(person) : account.email
  }
  const sortedRoles = [...roles].sort(byName)
  const members = accounts.filter((a) => a.role === 'member').sort((a, b) => name(a).localeCompare(name(b), 'fr'))
  const visibleRoles = sortedRoles.filter((role) => matchesRole(role, roleSearch))
  const activeRoleFilter = roles.some((role) => role.id === roleFilter) ? roleFilter : ''
  const visibleMembers = members.filter((account) => matchesAccount(account, name(account), memberSearch) && (!activeRoleFilter || account.accessRoleIds?.includes(activeRoleFilter)))
  const delegated = members.filter((account) => (account.accessRoleIds?.length ?? 0) > 0).length

  const viewMembers = (id: string) => {
    setRoleFilter(id)
    setMemberSearch('')
    setTab('members')
  }
  const remove = (role: AccessRole) => {
    if (confirm(`Supprimer le rôle « ${role.name} » ?`)) void save(() => removeAccessRole(role.id))
  }

  return (
    <Card>
      <CardHeader title="Rôles délégués" subtitle="Donnez aux membres les droits de gestion dont ils ont besoin. Un même membre peut cumuler plusieurs rôles." />
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-2 text-sm text-ink-soft">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2"><Shield className="size-4 text-(--accent)" aria-hidden /> {countLabel(roles.length, 'rôle', 'rôles')}</span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2"><Users className="size-4 text-(--accent)" aria-hidden /> {countLabel(delegated, 'membre avec un rôle', 'membres avec un rôle')}</span>
        </div>
        <Tabs<Tab> label="Gestion des rôles délégués" tabs={[{ id: 'roles', label: 'Rôles', count: roles.length }, { id: 'members', label: 'Attributions', count: delegated }]} value={tab} onChange={setTab}>
          {tab === 'roles' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {roles.length > 0 && <SearchInput className="min-w-0 flex-1" aria-label="Rechercher un rôle" placeholder="Rechercher un rôle ou un droit…" value={roleSearch} onChange={(e) => setRoleSearch(e.target.value)} />}
                <Button onClick={() => setCreating(true)}><Plus className="size-4" aria-hidden /> Créer un rôle</Button>
              </div>
              {visibleRoles.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-soft">
                  {roles.length ? 'Aucun rôle ne correspond à la recherche.' : 'Créez un premier rôle puis attribuez-le aux membres concernés.'}
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {visibleRoles.map((role) => {
                    const count = accounts.filter((account) => account.accessRoleIds?.includes(role.id)).length
                    return (
                      <li key={role.id} className="flex items-start gap-3 p-3 sm:p-4">
                        <div className="hidden size-10 shrink-0 items-center justify-center rounded-xl bg-(--accent)/10 text-(--accent) sm:flex"><Shield className="size-5" aria-hidden /></div>
                        <div className="min-w-0 flex-1 space-y-2">
                          <p className="font-semibold break-words">{role.name}</p>
                          <PermissionSummary permissions={role.permissions} />
                          <p className="text-xs text-ink-soft">
                            {count ? <button type="button" className="font-medium text-(--accent) underline underline-offset-2" onClick={() => viewMembers(role.id)} aria-label={`Voir les comptes du rôle ${role.name}`}>{countLabel(count, 'compte', 'comptes')}</button> : 'Aucun compte attribué'}
                            {count > 0 && ' · Retirez les attributions avant de supprimer ce rôle.'}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col sm:flex-row">
                          <IconButton title="Modifier" aria-label={`Modifier le rôle ${role.name}`} disabled={saving} onClick={() => setEditing(role)}><Pencil className="size-4" /></IconButton>
                          <IconButton title={count ? 'Rôle attribué' : 'Supprimer'} aria-label={`Supprimer le rôle ${role.name}`} disabled={saving || count > 0} onClick={() => remove(role)} className="hover:text-red-600"><Trash2 className="size-4" /></IconButton>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <SearchInput aria-label="Rechercher un compte membre" placeholder="Nom ou e-mail…" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} />
                <Select aria-label="Filtrer les comptes par rôle" value={activeRoleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                  <option value="">Tous les comptes membres</option>
                  {sortedRoles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                </Select>
              </div>
              {visibleMembers.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-soft">
                  {members.length ? 'Aucun compte ne correspond à la recherche.' : 'Aucun compte membre. Invitez d’abord une personne depuis sa fiche.'}
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {visibleMembers.map((account) => {
                    const person = peopleById.get(account.personId)
                    const held = assignedRoles(roles, account)
                    return (
                      <li key={account.id} className="flex flex-wrap items-start gap-3 p-3 sm:p-4">
                        {person && <Avatar person={person} size="sm" />}
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div>
                            <p className="font-semibold break-words">{name(account)}</p>
                            <p className="text-xs break-all text-ink-soft">{account.email}</p>
                            {account.status === 'invited' && <Badge tone="amber" className="mt-1">Invitation en attente</Badge>}
                          </div>
                          {held.length > 0 && <p className="text-xs break-words text-ink-soft">{held.map((role) => role.name).join(' · ')}</p>}
                          <PermissionSummary permissions={effectivePermissions(roles, account.accessRoleIds ?? [])} />
                        </div>
                        <Button variant="secondary" size="sm" disabled={roles.length === 0} className="ml-auto" onClick={() => setAssigning(account)} aria-label={`Gérer les rôles de ${name(account)}`}>{held.length ? 'Modifier' : 'Attribuer'}</Button>
                      </li>
                    )
                  })}
                </ul>
              )}
              {roles.length === 0 && <p className="text-sm text-ink-soft">Créez un rôle dans l’onglet « Rôles » pour pouvoir l’attribuer.</p>}
            </div>
          )}
        </Tabs>
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </div>
      {creating && <RoleEditor onClose={() => setCreating(false)} />}
      {editing && <RoleEditor role={editing} onClose={() => setEditing(undefined)} />}
      {assigning && <RoleAssignmentEditor account={assigning} name={name(assigning)} onClose={() => setAssigning(undefined)} />}
    </Card>
  )
}
