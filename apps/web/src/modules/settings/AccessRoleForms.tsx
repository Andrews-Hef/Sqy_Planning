import type { AccessRole, Account, RolePermission } from '@rassemble/shared'
import { ShieldCheck, TriangleAlert } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { changesSince } from '../../lib/changes'
import { byName, cn, plural } from '../../lib/format'
import { PERMISSION_LABELS } from '../../lib/permissions'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { effectivePermissions, PERMISSION_DETAILS, PERMISSIONS, ROLE_NAME_MAX, sameSelection, someMissing } from './accessRoles'

export function PermissionSummary({ permissions }: { permissions: RolePermission[] }) {
  return permissions.length ? (
    <ul className="flex flex-wrap gap-1.5">
      {permissions.map((permission) => (
        <li key={permission} className="rounded-full bg-(--accent)/10 px-2.5 py-0.5 text-xs font-medium text-(--accent)">
          {PERMISSION_LABELS[permission]}
        </li>
      ))}
    </ul>
  ) : <p className="text-sm text-ink-soft">Accès au portail membre uniquement.</p>
}

export function RoleEditor({ role, onClose }: { role?: AccessRole; onClose: () => void }) {
  const addAccessRole = useAppStore((s) => s.addAccessRole)
  const updateAccessRole = useAppStore((s) => s.updateAccessRole)
  const accounts = useAppStore((s) => s.accounts)
  const [name, setName] = useState(role?.name ?? '')
  const [permissions, setPermissions] = useState<RolePermission[]>(role?.permissions ?? [])
  const { error, saving, save, renew } = useSave()
  const samePermissions = !!role && sameSelection(permissions, role.permissions)
  const assignedCount = role ? accounts.filter((account) => account.accessRoleIds?.includes(role.id)).length : 0
  const valid = name.trim().length > 0 && permissions.length > 0
  const dirty = !role || role.name !== name.trim() || !samePermissions

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid || !dirty || saving) return
    const input = { name: name.trim(), permissions: role && samePermissions ? role.permissions : PERMISSIONS.filter((p) => permissions.includes(p)) }
    if (await save((id) => role ? updateAccessRole(role.id, changesSince(role, input)) : addAccessRole(input, id))) onClose()
  }

  const toggle = (permission: RolePermission) => {
    renew()
    setPermissions((current) => current.includes(permission) ? current.filter((p) => p !== permission) : [...current, permission])
  }

  return (
    <Modal open onClose={onClose} title={role ? 'Modifier le rôle délégué' : 'Créer un rôle délégué'} size="lg">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Nom du rôle">
          <Input autoFocus required value={name} onChange={(e) => { renew(); setName(e.target.value) }} maxLength={ROLE_NAME_MAX} placeholder="Responsable des cultes" />
        </Field>
        <fieldset>
          <legend className="mb-1.5 font-semibold">Droits accordés</legend>
          <p className="mb-3 text-sm text-ink-soft">Choisissez au moins un droit. Dons, comptes, réglages et journal sont réservés aux super-administrateurs.</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {PERMISSIONS.map((permission) => (
              <label key={permission} className={cn('flex cursor-pointer items-start gap-2.5 rounded-2xl border p-3', permissions.includes(permission) ? 'border-(--accent)/45 bg-(--accent)/5' : 'border-line hover:bg-(--accent)/5')}>
                <input type="checkbox" checked={permissions.includes(permission)} onChange={() => toggle(permission)} className="mt-1 size-4 shrink-0 accent-(--accent)" />
                <span>
                  <span className="block text-sm font-semibold text-ink">{PERMISSION_LABELS[permission]}</span>
                  <span className="mt-0.5 block text-xs text-ink-soft">{PERMISSION_DETAILS[permission]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {role && !samePermissions && (
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {assignedCount > 0
              ? `Modifier ces droits coupe les sessions de ${plural(assignedCount, 'compte')}. Les membres concernés devront se reconnecter.`
              : 'Si ce rôle est attribué, modifier ses droits coupe les sessions des membres concernés. Ils devront se reconnecter.'}
          </p>
        )}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={!valid || !dirty || saving}>{role ? 'Enregistrer' : 'Créer le rôle'}</Button>
        </div>
      </form>
    </Modal>
  )
}

/** Delegated roles to tick, and what they give together. */
export function RolePicker({ roleIds, onChange }: { roleIds: string[]; onChange: (roleIds: string[]) => void }) {
  const roles = useAppStore((s) => s.accessRoles)
  return (
    <>
      <fieldset>
        <legend className="mb-2 font-semibold">Rôles délégués</legend>
        {roles.length === 0 && <p className="text-sm text-ink-soft">Aucun rôle disponible. Créez d’abord un rôle.</p>}
        <ul className="space-y-2">
          {[...roles].sort(byName).map((role) => (
            <li key={role.id}>
              <label className={cn('flex cursor-pointer items-start gap-3 rounded-2xl border p-3', roleIds.includes(role.id) ? 'border-(--accent)/45 bg-(--accent)/5' : 'border-line hover:bg-(--accent)/5')}>
                <input type="checkbox" checked={roleIds.includes(role.id)} onChange={() => onChange(roleIds.includes(role.id) ? roleIds.filter((id) => id !== role.id) : [...roleIds, role.id])} className="mt-1 size-4 shrink-0 accent-(--accent)" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold break-words">{role.name}</span>
                  <span className="mt-1 block text-xs text-ink-soft">{role.permissions.map((p) => PERMISSION_LABELS[p]).join(' · ')}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {someMissing(roles, roleIds) && (
          <ErrorMessage>
            Un rôle sélectionné a été supprimé.{' '}
            <button type="button" className="font-semibold underline" onClick={() => onChange(roleIds.filter((id) => roles.some((role) => role.id === id)))}>
              Continuer sans lui
            </button>
          </ErrorMessage>
        )}
      </fieldset>
      <section className="space-y-2 rounded-2xl border border-line bg-(--accent)/5 p-3" aria-live="polite">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4 text-(--accent)" aria-hidden /> Droits cumulés après enregistrement</h3>
        <PermissionSummary permissions={effectivePermissions(roles, roleIds)} />
      </section>
    </>
  )
}

export function RoleAssignmentEditor({ account, name, onClose }: { account: Account; name: string; onClose: () => void }) {
  const roles = useAppStore((s) => s.accessRoles)
  const setAccountAccessRoles = useAppStore((s) => s.setAccountAccessRoles)
  const previous = account.accessRoleIds ?? []
  const [roleIds, setRoleIds] = useState(previous)
  const { error, saving, save } = useSave()
  const dirty = !sameSelection(roleIds, previous)
  const missing = someMissing(roles, roleIds)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!dirty || missing || saving) return
    if (await save(() => setAccountAccessRoles(account.id, roleIds, previous))) onClose()
  }

  return (
    <Modal open onClose={onClose} title="Attribuer des rôles" size="lg">
      <form className="space-y-4" onSubmit={submit}>
        <div>
          <p className="text-base font-semibold break-words">{name}</p>
          <p className="text-sm break-all text-ink-soft">{account.email}</p>
        </div>
        <RolePicker roleIds={roleIds} onChange={setRoleIds} />
        {dirty && (
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            Cette personne devra se reconnecter. Ses sessions ouvertes seront coupées dès l’enregistrement.
          </p>
        )}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={!dirty || missing || saving}>Enregistrer les rôles</Button>
        </div>
      </form>
    </Modal>
  )
}
