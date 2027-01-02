import type { Account, AccountLink, Person } from '@rassemble/shared'
import { KeyRound, Link2, Mail, ShieldCheck, SlidersHorizontal, UserMinus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { CopyField } from '../../components/ui/CopyField'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../components/ui/Field'
import { formatDateYear, formatRelative, fullName } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { useAuthStore } from '../../store/useAuthStore'
import { PermissionSummary, RoleAssignmentEditor, RolePicker } from '../settings/AccessRoleForms'
import { ACCESS_LEVELS, accessLevel, assignedRoles, effectivePermissions, someMissing, type AccessLevel } from '../settings/accessRoles'
import { assigneeLossNotice } from '../tasks/taskUtils'
import { ViewAsButton } from './ViewAsButton'

/** Who can sign in to the app, from a person's page (admins only). */
export function AccessCard({ person, tasksReady }: { person: Person; tasksReady: boolean }) {
  const account = useAppStore((s) => s.accounts.find((a) => a.personId === person.id))
  const roles = useAppStore((s) => s.accessRoles)
  const me = useAuthStore((s) => s.session?.user.id)
  const givenNotice = useAppStore((s) => (account && tasksReady ? assigneeLossNotice(s, account.id) : ''))
  const createAccount = useAppStore((s) => s.createAccount)
  const updateAccount = useAppStore((s) => s.updateAccount)
  const newAccountLink = useAppStore((s) => s.newAccountLink)
  const setAccountAccessRoles = useAppStore((s) => s.setAccountAccessRoles)
  const removeAccount = useAppStore((s) => s.removeAccount)

  const [email, setEmail] = useState(person.email ?? '')
  const [level, setLevel] = useState<AccessLevel>('member')
  const [roleIds, setRoleIds] = useState<string[]>([])
  /** As it was when its roles were opened: they are compared to it. */
  const [assigning, setAssigning] = useState<Account>()
  const [link, setLink] = useState<{ link: AccountLink; kind: 'invite' | 'reset' } | null>(null)
  const { error, saving: busy, save } = useSave()

  const create = (e: FormEvent) => {
    e.preventDefault()
    const access = level === 'delegated' ? { role: 'member' as const, accessRoleIds: roleIds } : { role: level }
    void save(async () => setLink({ link: await createAccount({ personId: person.id, email, ...access }), kind: 'invite' }))
  }

  const changeLevel = async (account: Account, next: AccessLevel) => {
    if (next === 'admin') {
      if (confirm('Donner un accès complet, y compris aux réglages (sauf aux dons) ? Les rôles délégués seront retirés et les sessions coupées.')) await save(() => updateAccount(account.id, { role: 'admin' }))
      return
    }
    if (account.role === 'admin') {
      if (!tasksReady || (givenNotice && !confirm(`Retirer le rôle administrateur à ${person.firstName} ?${givenNotice}`))) return
      if (!(await save(() => updateAccount(account.id, { role: 'member' })))) return
    }
    if (next === 'delegated') setAssigning(useAppStore.getState().accounts.find((a) => a.id === account.id))
    else if (account.accessRoleIds?.length && confirm(`Retirer toutes ses responsabilités à ${person.firstName} ? Ses sessions ouvertes seront coupées.`)) await save(() => setAccountAccessRoles(account.id, [], account.accessRoleIds ?? []))
  }

  const isMe = account?.id === me

  return (
    <Card>
      <CardHeader title="Accès à l’application" subtitle={account ? undefined : 'Cette personne ne peut pas encore se connecter.'} />
      <div className="space-y-4 px-5 py-4 text-sm">
        {!account ? (
          <form onSubmit={create} className="space-y-3">
            <Field label="E-mail de connexion">
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Accès">
              <LevelSelect value={level} onChange={setLevel} />
            </Field>
            {level === 'delegated' && (
              <>
                <RolePicker roleIds={roleIds} onChange={setRoleIds} />
                <ManageRolesLink />
              </>
            )}
            {level === 'admin' && <p className="rounded-xl bg-amber-50 p-3 text-amber-800">Accès complet, y compris aux réglages et aux accès des autres (sauf aux dons).</p>}
            <Button type="submit" className="w-full" disabled={busy || (level === 'delegated' && (!roleIds.length || someMissing(roles, roleIds)))}>
              <KeyRound className="size-4" /> Créer l’accès
            </Button>
          </form>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {account.status === 'active' ? <Badge tone="green">Actif</Badge> : <Badge tone="amber">Invitation en attente</Badge>}
              {account.role === 'admin' && (
                <Badge tone="violet">
                  <ShieldCheck className="size-3" /> Super-administrateur
                </Badge>
              )}
              {assignedRoles(roles, account).map((r) => <Badge key={r.id}>{r.name}</Badge>)}
              {isMe && <Badge>Vous</Badge>}
            </div>

            <dl className="space-y-1 text-ink-soft">
              <div>
                <dt className="sr-only">E-mail de connexion</dt>
                <dd className="font-medium break-all text-ink">{account.email}</dd>
              </div>
              <div>
                <dt className="sr-only">Dernière connexion</dt>
                <dd>{account.lastLoginAt ? `Dernière connexion ${formatRelative(account.lastLoginAt)}` : 'Jamais connecté(e)'}</dd>
              </div>
            </dl>

            <Field label="Accès">
              <LevelSelect
                value={accessLevel(account)}
                disabled={isMe || busy || (account.role === 'admin' && !tasksReady)}
                title={isMe ? 'Vous ne pouvez pas modifier votre propre rôle' : undefined}
                onChange={(next) => void changeLevel(account, next)}
              />
            </Field>

            {accessLevel(account) === 'delegated' && (
              <div className="space-y-3">
                <PermissionSummary permissions={effectivePermissions(roles, account.accessRoleIds ?? [])} />
                <Button variant="secondary" className="w-full" disabled={busy} onClick={() => setAssigning(account)}>
                  <SlidersHorizontal className="size-4" aria-hidden /> Modifier les responsabilités
                </Button>
                <ManageRolesLink />
              </div>
            )}

            {!link && (
              <div className="flex flex-col gap-2">
                {account.status === 'active' && account.role === 'member' && !isMe && <ViewAsButton person={person} account={account} />}
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void save(async () => setLink({ link: await newAccountLink(account.id), kind: account.status === 'active' ? 'reset' : 'invite' }))
                  }
                >
                  <Link2 className="size-4" />
                  {account.status === 'active' ? 'Réinitialiser le mot de passe' : 'Nouveau lien d’invitation'}
                </Button>
                {!isMe && (
                  <Button
                    variant="ghost"
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                    disabled={busy || !tasksReady}
                    onClick={() => {
                      if (!tasksReady) return
                      if (confirm(`Retirer cet accès (${fullName(person)}) ? La fiche reste dans l’annuaire. Les demandes envoyées aux départements avec ce compte seront supprimées.${givenNotice}`)) void save(() => removeAccount(account.id))
                    }}
                  >
                    <UserMinus className="size-4" /> Retirer l’accès
                  </Button>
                )}
              </div>
            )}
          </>
        )}

        {link && <LinkBox person={person} email={account?.email ?? email} {...link} onDone={() => setLink(null)} />}

        {account && !isMe && !tasksReady && <p className="text-xs text-ink-soft">Pour retirer un accès ou le rôle administrateur, attendez le chargement de la carte « Tâches ».</p>}

        {error && <ErrorMessage>{error}</ErrorMessage>}
      </div>
      {assigning && <RoleAssignmentEditor account={assigning} name={fullName(person)} onClose={() => setAssigning(undefined)} />}
    </Card>
  )
}

function LevelSelect({ value, onChange, ...rest }: { value: AccessLevel; onChange: (level: AccessLevel) => void; disabled?: boolean; title?: string }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as AccessLevel)} {...rest}>
      {Object.entries(ACCESS_LEVELS).map(([level, label]) => (
        <option key={level} value={level}>
          {label}
        </option>
      ))}
    </Select>
  )
}

const ManageRolesLink = () => (
  <Link to="/settings#roles" className="inline-block font-semibold text-(--accent) hover:underline">
    Gérer les rôles
  </Link>
)

/** The one-time link, shown once: copy it or send it from the admin's own mail app. */
function LinkBox({ person, email, link, kind, onDone }: { person: Person; email: string; link: AccountLink; kind: 'invite' | 'reset'; onDone: () => void }) {
  const url = `${window.location.origin}/invitation/${link.token}`

  const subject = kind === 'invite' ? 'Votre accès à Rassemble' : 'Réinitialisation de votre mot de passe Rassemble'
  const body =
    kind === 'invite'
      ? `Bonjour ${person.firstName},\n\nVoici votre lien pour créer votre mot de passe et accéder à l’espace de notre communauté :\n${url}\n\nCe lien est valable jusqu’au ${formatDateYear(link.expiresAt)}.\n\nÀ bientôt !`
      : `Bonjour ${person.firstName},\n\nVoici votre lien pour choisir un nouveau mot de passe :\n${url}\n\nCe lien est valable jusqu’au ${formatDateYear(link.expiresAt)}.`

  return (
    <div className="space-y-3 rounded-2xl border border-(--accent)/30 bg-(--accent)/5 p-3">
      <p className="font-semibold">{kind === 'invite' ? 'Lien d’invitation prêt' : 'Lien de réinitialisation prêt'}</p>
      <CopyField value={url} label="Lien" copyLabel="Copier le lien" />
      <a
        href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}
        className="inline-flex items-center gap-1.5 font-semibold text-(--accent) hover:underline"
      >
        <Mail className="size-4" /> Envoyer depuis ma messagerie
      </a>
      <p className="text-xs text-ink-soft">
        Valable jusqu’au {formatDateYear(link.expiresAt)}, utilisable une seule fois. Il ne sera plus affiché ensuite : en cas de besoin, générez-en un nouveau.
      </p>
      <Button variant="ghost" size="sm" onClick={onDone}>
        J’ai transmis le lien
      </Button>
    </div>
  )
}
