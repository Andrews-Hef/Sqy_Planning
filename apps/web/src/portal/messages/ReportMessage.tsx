import type { PrivateMessage } from '@rassemble/shared'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Textarea } from '../../components/ui/Field'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'

/** Shows one message to the super-admins. The person is told so before, and after when nobody can read it. */
export function ReportMessage({ conversationId, message, onClose }: { conversationId: string; message: PrivateMessage; onClose: () => void }) {
  const report = useAppStore((s) => s.reportPrivateMessage)
  const [reason, setReason] = useState('')
  const [outcome, setOutcome] = useState<string>()
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    await save(async () => {
      const { read } = await report(conversationId, message.id, reason.trim())
      setOutcome(
        read
          ? 'Signalement envoyé. Les administrateurs voient maintenant ce message. Vous pouvez aussi bloquer cette personne.'
          : 'Signalement enregistré, mais personne ne peut le lire pour le moment : ce message vient du seul administrateur de l’application, et il ne lui est pas montré. Parlez-en directement à une personne de confiance.',
      )
    })
  }

  if (outcome) {
    return (
      <div className="space-y-4 text-sm">
        <p role="status">{outcome}</p>
        <div className="flex justify-end">
          <Button autoFocus onClick={onClose}>
            Fermer
          </Button>
        </div>
      </div>
    )
  }
  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      <blockquote className="max-h-40 overflow-y-auto rounded-xl bg-(--accent)/8 px-3 py-2 wrap-anywhere">{message.text}</blockquote>
      <p>Ce message, son auteur et votre nom seront montrés aux administrateurs. Ils ne verront pas le reste de la conversation. L’auteur n’est pas prévenu par l’application.</p>
      <Field label="Motif (facultatif)">
        <Textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          Montrer aux administrateurs
        </Button>
      </div>
    </form>
  )
}
