import type { Account, Person } from '@rassemble/shared'
import { Eye } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Modal } from '../../components/ui/Modal'
import { fullName } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'

/** See the app as this person does, to check what they see. Explained before it starts. */
export function ViewAsButton({ person, account }: { person: Person; account: Account }) {
  const viewAs = useAppStore((s) => s.viewAs)
  const [open, setOpen] = useState(false)
  const { error, saving, save } = useSave()
  const close = () => setOpen(false)

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Eye className="size-4" aria-hidden /> Voir comme
      </Button>
      <Modal
        open={open}
        onClose={close}
        title={`Voir comme ${fullName(person)}`}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Annuler
            </Button>
            <Button disabled={saving} onClick={() => void save(() => viewAs(account.id, fullName(person)))}>
              Commencer
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p>L’application s’affiche dans cet onglet comme cette personne la voit, avec ses droits.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <b>Lecture seule</b> : rien ne peut être modifié ni envoyé à sa place.
            </li>
            <li>
              <b>30 minutes</b> au plus. « Quitter », en haut de l’écran, ou un rechargement de la page y met fin avant.
            </li>
            <li>
              <b>Noté dans le journal</b> : votre nom, la personne et l’heure.
            </li>
            <li>
              <b>Restent masqués</b> : ses dons, les notes de suivi pastoral, ses messages privés, les demandes aux départements, son fichier « Mes données », son abonnement à l’agenda et ses notifications. Les exports sont fermés.
            </li>
          </ul>
          {error && <ErrorMessage>{error}</ErrorMessage>}
        </div>
      </Modal>
    </>
  )
}
