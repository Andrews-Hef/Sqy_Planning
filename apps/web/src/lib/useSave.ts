import { useState } from 'react'

/**
 * For a form that waits for the API before it closes or empties itself: when the API refuses or does not
 * answer, `error` says why and nothing typed is lost. `save` resolves to true once the change is saved.
 */
export function useSave() {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async (write: () => Promise<unknown>): Promise<boolean> => {
    setError('')
    setSaving(true)
    try {
      await write()
      return true
    } catch (err) {
      setError((err as Error).message)
      return false
    } finally {
      setSaving(false)
    }
  }

  return { error, setError, saving, save }
}
