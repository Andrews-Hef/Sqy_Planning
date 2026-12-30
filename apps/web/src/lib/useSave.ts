import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { ApiError } from './http'

const uid = () => crypto.randomUUID()

/**
 * For a form that waits for the API before it closes or empties itself: when the API refuses or does not
 * answer, `error` says why and nothing typed is lost. `save` resolves to true once the change is saved.
 *
 * `write` receives the id of what the form creates. It stays the same until it is saved: when the answer
 * was lost, sending again gives back what already exists (createOnce in the API). `renew` starts another
 * creation, for a form whose text has become something else.
 */
export function useSave() {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const pressed = useRef<Element | null>(null)
  const id = useRef<string | null>(null)
  const renew = () => {
    id.current = null
  }

  // The button pressed is disabled while saving, which takes the focus away from it.
  useEffect(() => {
    if (!saving && pressed.current instanceof HTMLElement && document.activeElement === document.body) pressed.current.focus({ preventScroll: true })
  }, [saving])

  const save = async (write: (id: string) => Promise<unknown>): Promise<boolean> => {
    pressed.current = document.activeElement
    setError('')
    setSaving(true)
    try {
      await write((id.current ??= uid()))
      renew()
      return true
    } catch (err) {
      setError((err as Error).message)
      // Refused because of what exists, perhaps the first try: show it. The same id would be refused for ever.
      if (err instanceof ApiError && err.status === 409) {
        renew()
        void useAppStore.getState().load()
      }
      return false
    } finally {
      setSaving(false)
    }
  }

  return { error, setError, saving, save, renew }
}
