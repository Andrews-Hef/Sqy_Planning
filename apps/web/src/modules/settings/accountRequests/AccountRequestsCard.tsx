import type { AccountRequestSettings } from '@rassemble/shared'
import { UserPlus } from 'lucide-react'
import { ButtonLink } from '../../../components/ui/Button'
import { Card, CardHeader } from '../../../components/ui/Card'
import { CheckboxOption } from '../../../components/ui/CheckboxOption'
import { CopyField } from '../../../components/ui/CopyField'
import { ErrorMessage } from '../../../components/ui/ErrorMessage'
import { plural } from '../../../lib/format'
import { useSave } from '../../../lib/useSave'
import { useAppStore } from '../../../store/useAppStore'

/** Whether anyone may ask for an account, and the way to the requests. */
export function AccountRequestsCard() {
  const settings = useAppStore((s) => s.accountRequestSettings)
  return settings ? <AccountRequestsSwitch settings={settings} /> : null
}

function AccountRequestsSwitch({ settings }: { settings: AccountRequestSettings }) {
  const waiting = useAppStore((s) => s.accountRequests.length)
  const update = useAppStore((s) => s.updateAccountRequestSettings)
  const { error, saving, save } = useSave()

  return (
    <Card>
      <CardHeader title="Demandes de compte" subtitle="Les personnes demandent leur accès elles-mêmes, et un super-administrateur valide." />
      <div className="space-y-4 p-5">
        <CheckboxOption checked={settings.enabled} disabled={saving} onChange={(enabled) => void save(() => update({ enabled, previous: settings }))} label="Autoriser les demandes de compte">
          La page de connexion propose « Demander un compte ». Personne n’entre sans votre accord. Décocher cette case ne supprime pas les demandes déjà reçues.
        </CheckboxOption>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {settings.enabled && <CopyField value={`${window.location.origin}/inscription`} label="Adresse à partager" copyLabel="Copier l’adresse" />}
        <ButtonLink to="/settings/accounts" variant="secondary">
          <UserPlus className="size-4" aria-hidden /> {waiting ? `Voir ${plural(waiting, 'demande', 'demandes')} en attente` : 'Voir les demandes'}
        </ButtonLink>
      </div>
    </Card>
  )
}
