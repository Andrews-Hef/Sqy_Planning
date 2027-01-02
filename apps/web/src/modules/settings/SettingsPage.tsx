import type { Organization } from '@rassemble/shared'
import { Workflow, Check, ShieldCheck, TriangleAlert, UserMinus, UserPlus } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { PageHeader } from '../../components/ui/PageHeader'
import { fullName } from '../../lib/format'
import { keepsSabbath } from '../../lib/sabbath'
import { CITIES, knownCity, sunsetCityOf } from '../../lib/sunset'
import { useHistory } from '../../lib/useHistory'
import { useOpenForm } from '../../lib/useOpenForm'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { useAuthStore } from '../../store/useAuthStore'
import { assigneeLossNotice } from '../tasks/taskUtils'
import { AccountRequestsCard } from './accountRequests/AccountRequestsCard'
import { AccessRolesCard } from './AccessRolesCard'
import { ApiKeysCard } from './ApiKeysCard'
import { DonationsAccessCard, PastoralAccessCard } from './PersonalRightCard'
import { CustomFieldsCard } from './CustomFieldsCard'
import { ListChoicesCard } from './ListChoicesCard'
import { PublicPageCard } from './PublicPageCard'
import { PrivateReportsCard } from './privateReports/PrivateReportsCard'

export function SettingsPage() {
  const { hash } = useLocation()
  // From a fiche: « Gérer les rôles ».
  useEffect(() => {
    if (hash === '#roles') document.getElementById('roles')?.scrollIntoView()
  }, [hash])
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Réglages" subtitle="Informations de l’église, page publique, champs des fiches, listes déroulantes, droits d’accès et autres outils" />
      <ChurchCard />
      <PublicPageCard />
      <CustomFieldsCard />
      <ListChoicesCard />
      <AccountRequestsCard />
      <AdminsCard />
      <div id="roles">
        <AccessRolesCard />
      </div>
      <DonationsAccessCard />
      <PastoralAccessCard />
      <Card>
        <CardHeader title="Demandes aux départements" subtitle="Choisissez les destinataires, les questions et l’ordre des validations dans le portail membre." />
        <div className="p-5">
          <ButtonLink to="/settings/requests" variant="secondary">
            <Workflow className="size-4" aria-hidden /> Configurer les circuits
          </ButtonLink>
        </div>
      </Card>
      <PrivateReportsCard />
      <ApiKeysCard />
      <JournalCard />
    </div>
  )
}

function JournalCard() {
  return (
    <Card>
      <CardHeader title="Journal des modifications" subtitle="Qui a créé, modifié, supprimé ou exporté quoi, et quand." />
      <div className="p-5">
        <ButtonLink to="/settings/journal" variant="secondary">
          Ouvrir le journal
        </ButtonLink>
      </div>
    </Card>
  )
}

function ChurchCard() {
  const organization = useAppStore((s) => s.organization)
  const updateOrganization = useAppStore((s) => s.updateOrganization)
  const [draft, setDraft] = useState<Organization>(organization)
  const [saved, setSaved] = useState(false)
  const { error, saving, save } = useSave()

  const set = (key: keyof Organization, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }))
    setSaved(false)
  }
  const trimmed = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v.trim()])) as Organization
  const { changes, dirty, settle } = useOpenForm(organization, trimmed, (waiting) =>
    setDraft((d) => ({ ...organization, ...Object.fromEntries(waiting.map((field) => [field, d[field]])) })),
  )
  const sabbath = useAppStore((s) => keepsSabbath(s.serviceTypes))
  const ownCity = knownCity(draft.city)
  const nameMissing = !draft.name.trim()
  // The API checks it too; this only explains the problem before saving.
  const donationUrlInvalid = draft.donationUrl.trim() !== '' && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(draft.donationUrl.trim())

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (nameMissing || donationUrlInvalid || !dirty) return
    if (!(await save(() => updateOrganization(changes)))) return
    settle()
    setSaved(true)
  }

  return (
    <Card>
      <CardHeader title="Informations de l’église" subtitle="Le nom et la ville s’affichent dans la barre latérale et sur la page de connexion." />
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
        <Field label="Nom de l’église" error={nameMissing ? 'Le nom est obligatoire.' : undefined}>
          <Input value={draft.name} onChange={(e) => set('name', e.target.value)} maxLength={120} required placeholder="Église Saint-Jean" />
        </Field>
        <Field label="Ville ou campus">
          <Input value={draft.city} onChange={(e) => set('city', e.target.value)} maxLength={120} placeholder="Lyon" />
        </Field>
        {(sabbath || draft.sunsetCity) && (
          <Field label="Heures du sabbat : coucher du soleil à" className="sm:col-span-2">
            <Select value={draft.sunsetCity} onChange={(e) => set('sunsetCity', e.target.value)}>
              <option value="">{ownCity ? `${ownCity}, la ville ci-dessus` : 'Choisir la ville la plus proche'}</option>
              {Object.keys(CITIES).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </Select>
            <span className="mt-1 block text-xs text-ink-soft">
              {sunsetCityOf(draft) ? 'Affichées sur l’accueil et dans l’agenda, le samedi étant votre jour de culte.' : 'Sans ville, ces heures ne s’affichent pas.'}
            </span>
          </Field>
        )}
        <Field label="E-mail de contact">
          <Input type="email" value={draft.email} onChange={(e) => set('email', e.target.value)} placeholder="contact@mon-eglise.fr" />
        </Field>
        <Field label="Téléphone">
          <Input type="tel" value={draft.phone} onChange={(e) => set('phone', e.target.value)} maxLength={40} />
        </Field>
        <Field label="Site web" className="sm:col-span-2">
          <Input type="url" value={draft.website} onChange={(e) => set('website', e.target.value)} maxLength={200} placeholder="https://mon-eglise.fr" />
        </Field>
        <Field label="Adresse postale" className="sm:col-span-2">
          <Textarea rows={2} value={draft.address} onChange={(e) => set('address', e.target.value)} maxLength={300} />
        </Field>
        <Field
          label="Lien de don en ligne (SumUp)"
          className="sm:col-span-2"
          error={donationUrlInvalid ? 'Le lien doit être une adresse https://' : undefined}
        >
          <Input type="url" value={draft.donationUrl} onChange={(e) => set('donationUrl', e.target.value)} maxLength={500} placeholder="https://…" />
          <span className="mt-1 block text-xs text-ink-soft">
            Le portail membre affiche un bouton « Faire un don » vers ce lien. Laisser vide pour masquer le don en ligne.
          </span>
        </Field>
        {error && <ErrorMessage className="sm:col-span-2">{error}</ErrorMessage>}
        <div className="flex items-center justify-end gap-3 sm:col-span-2">
          {saved && !dirty && (
            <span role="status" className="inline-flex items-center gap-1 text-sm text-green-700">
              <Check className="size-4" /> Enregistré
            </span>
          )}
          <Button type="submit" disabled={!dirty || nameMissing || donationUrlInvalid || saving}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Card>
  )
}

function AdminsCard() {
  const tasksHistory = useHistory('tasks')
  const accounts = useAppStore((s) => s.accounts)
  const updateAccount = useAppStore((s) => s.updateAccount)
  const peopleById = usePeopleById()
  const me = useAuthStore((s) => s.session?.user.id)
  const [candidate, setCandidate] = useState('')
  const { error, saving: busy, save: run } = useSave()

  const label = (personId: string) => {
    const p = peopleById.get(personId)
    return p ? fullName(p) : 'Fiche supprimée'
  }
  const byName = (a: { personId: string }, b: { personId: string }) => label(a.personId).localeCompare(label(b.personId), 'fr')
  const admins = accounts.filter((a) => a.role === 'admin').sort(byName)
  const members = accounts.filter((a) => a.role === 'member').sort(byName)

  const promote = (e: FormEvent) => {
    e.preventDefault()
    const account = accounts.find((a) => a.id === candidate)
    if (!account) return
    if (!window.confirm(`Donner le rôle administrateur à ${label(account.personId)} ? Cette personne aura accès à tout, y compris aux réglages, sauf aux dons. Ses rôles délégués seront retirés et ses sessions coupées.`)) return
    void run(async () => {
      await updateAccount(account.id, { role: 'admin' })
      setCandidate('')
    })
  }

  const demote = (id: string, personId: string) => {
    if (!tasksHistory.ready) return
    if (!window.confirm(`Retirer le rôle administrateur à ${label(personId)} ? Cette personne gardera son accès membre et devra se reconnecter.${assigneeLossNotice(useAppStore.getState(), id)}`)) return
    void run(() => updateAccount(id, { role: 'member' }))
  }

  return (
    <Card>
      <CardHeader
        title="Super-administrateurs"
        subtitle="Ils ont accès à tous les modules et à ces réglages. Les dons demandent un droit à part. Les comptes membres peuvent obtenir des droits limités grâce aux rôles délégués ci-dessous."
      />
      <div className="space-y-4 p-5">
        {admins.length < 2 && (
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            Gardez au moins deux administrateurs : si le seul admin perd son accès, plus personne ne peut gérer l’application.
          </p>
        )}

        <ul className="divide-y divide-line rounded-2xl border border-line">
          {admins.map((a) => {
            const person = peopleById.get(a.personId)
            const isMe = a.id === me
            return (
              <li key={a.id} className="flex items-center gap-3 px-3 py-2.5">
                {person && <Avatar person={person} size="sm" />}
                <div className="min-w-0 flex-1">
                  <Link to={`/people/${a.personId}`} className="block truncate text-sm font-semibold hover:underline">
                    {label(a.personId)}
                  </Link>
                  <p className="text-xs break-all text-ink-soft">{a.email}</p>
                </div>
                {a.status === 'invited' && <Badge tone="amber">Invitation en attente</Badge>}
                {isMe ? (
                  <Badge tone="blue">
                    <ShieldCheck className="size-3" /> Vous
                  </Badge>
                ) : (
                  <Button variant="ghost" size="sm" disabled={busy || !tasksHistory.ready} onClick={() => demote(a.id, a.personId)} aria-label={`Retirer le rôle administrateur à ${label(a.personId)}`}>
                    <UserMinus className="size-4" /> Retirer
                  </Button>
                )}
              </li>
            )
          })}
        </ul>

        {!tasksHistory.ready && <HistoryPending error={tasksHistory.error} retry={tasksHistory.retry} />}

        <form onSubmit={promote} className="flex flex-wrap items-end gap-2">
          <Field label="Ajouter un administrateur" className="min-w-60 flex-1">
            <Select value={candidate} onChange={(e) => setCandidate(e.target.value)} disabled={members.length === 0}>
              <option value="">{members.length === 0 ? 'Aucun compte membre' : 'Choisir un compte membre…'}</option>
              {members.map((a) => (
                <option key={a.id} value={a.id}>
                  {label(a.personId)} · {a.email}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" disabled={!candidate || busy}>
            <UserPlus className="size-4" /> Donner le rôle admin
          </Button>
        </form>
        <p className="text-xs text-ink-soft">
          Seules les personnes qui ont déjà un accès apparaissent ici. Pour inviter quelqu’un directement comme administrateur, ouvrez sa fiche dans{' '}
          <Link to="/people" className="font-medium underline">
            Personnes
          </Link>
          , carte « Accès à l’application ».
        </p>

        {error && <ErrorMessage>{error}</ErrorMessage>}
      </div>
    </Card>
  )
}
