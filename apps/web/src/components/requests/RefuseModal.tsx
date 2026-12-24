import { useState, type FormEvent } from 'react'
import { Button } from '../ui/Button'
import { useSave } from '../../lib/useSave'
import { ErrorMessage } from '../ui/ErrorMessage'
import { Field, Textarea } from '../ui/Field'
import { Modal } from '../ui/Modal'

/** Same limit as the API (RefusalDto). */
const REASON_MAX = 500

/** Admin: refuses a request, with the reason its author will read. */
export function RefuseModal({ open, title, onClose, onRefuse }: { open: boolean; title: string; onClose: () => void; onRefuse: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('')
  const { error, setError, saving, save } = useSave()
  const close = () => {
    setError('')
    onClose()
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!reason.trim()) return
    if (!(await save(() => onRefuse(reason.trim())))) return
    setReason('')
    onClose()
  }
  return (
    <Modal open={open} onClose={close} title={`Refuser « ${title} »`}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Motif (visible par la personne qui a fait la demande)">
          <Textarea autoFocus rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={REASON_MAX} />
        </Field>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={close}>
            Annuler
          </Button>
          <Button type="submit" disabled={!reason.trim() || saving}>
            Refuser la demande
          </Button>
        </div>
      </form>
    </Modal>
  )
}
