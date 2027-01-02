import type { CreatedApiKey, ExternalContent } from '@rassemble/shared'
import { TriangleAlert } from 'lucide-react'
import { useCallback, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { CheckboxChips } from '../../components/ui/CheckboxChips'
import { CopyField } from '../../components/ui/CopyField'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { todayIn } from '../../lib/churchTime'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { addressOf, CONTENTS, NAME_MAX } from './apiKeys'

/** Creates a key, then shows it: the only time it can be read. */
export function ApiKeyForm({ onClose }: { onClose: () => void }) {
  const addApiKey = useAppStore((s) => s.addApiKey)
  const today = useAppStore((s) => todayIn(s.timeZone))
  const [name, setName] = useState('')
  const [contents, setContents] = useState<ExternalContent[]>([])
  const [endDate, setEndDate] = useState('')
  const [created, setCreated] = useState<CreatedApiKey>()
  const { error, saving, save } = useSave()
  const valid = name.trim() !== '' && contents.length > 0

  // A click beside the window or Escape must not lose the key, nor the answer that brings it.
  const secret = created?.secret
  const close = useCallback(() => {
    if (saving || (secret && !window.confirm('Avez-vous copié la clé ? Elle ne pourra plus être affichée.'))) return
    onClose()
  }, [saving, secret, onClose])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid || saving) return
    void save(async (id) => setCreated(await addApiKey({ name: name.trim(), contents, ...(endDate && { endDate }) }, id)))
  }

  if (created) {
    return (
      <Modal open onClose={close} title={secret ? 'Votre clé est prête' : 'Clé créée, mais pas reçue'}>
        <div className="space-y-4">
          {secret ? <NewKey created={created} secret={secret} /> : <LostKey name={created.apiKey.name} />}
          <div className="flex justify-end border-t border-line pt-4">
            <Button onClick={onClose}>{secret ? 'J’ai copié la clé' : 'Fermer'}</Button>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal open onClose={close} title="Créer une clé d’accès">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Nom de l’outil">
          <Input autoFocus required value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} placeholder="Site de l’église" />
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Ce que la clé peut lire</legend>
          <CheckboxChips choices={CONTENTS} selected={contents} onChange={setContents} />
        </fieldset>
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Les titres et les descriptions partent tels qu’ils sont écrits. N’y mettez ni nom ni téléphone si l’outil les affiche à tout le monde.
        </p>
        <Field label="Dernier jour de validité (facultatif)">
          <Input type="date" min={today} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </Field>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" disabled={saving} onClick={close}>
            Annuler
          </Button>
          <Button type="submit" disabled={!valid || saving}>
            Créer la clé
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function NewKey({ created, secret }: { created: CreatedApiKey; secret: string }) {
  return (
    <>
      <p className="text-sm">
        Copiez-la maintenant : <strong>elle ne sera plus jamais affichée</strong>. Gardez-la comme un mot de passe, sur le serveur de l’outil, jamais dans une page visible de tous.
      </p>
      <CopyField value={secret} label="Clé d’accès" copyLabel="Copier la clé" />
      <div className="space-y-1.5 text-sm">
        <p className="font-medium">{created.apiKey.contents.length > 1 ? 'Adresses à lire' : 'Adresse à lire'}</p>
        <ul className="space-y-1 font-mono text-xs break-all">
          {created.apiKey.contents.map((content) => (
            <li key={content}>{addressOf(content, window.location.origin)}</li>
          ))}
        </ul>
        <p className="text-ink-soft">
          L’outil envoie la clé dans l’en-tête <code className="text-xs">Authorization: Bearer</code>, jamais dans l’adresse.
        </p>
      </div>
    </>
  )
}

/** The first answer was lost on the way, and the API keeps no key to show again. */
const LostKey = ({ name }: { name: string }) => (
  <p className="text-sm">La connexion a coupé pendant la création. La clé « {name} » existe, mais elle ne peut plus être affichée. Retirez-la de la liste, puis créez-en une autre.</p>
)
