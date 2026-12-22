import { useEffect, useRef, useState } from 'react'

/**
 * For a form that waits for the API before it closes or empties itself: when the API refuses or does not
 * answer, `error` says why and nothing typed is lost. `save` resolves to true once the change is saved.
 */
export function useSave() {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const pressed = useRef<Element | null>(null)

  // The button pressed is disabled while saving, which takes the focus away from it.
  useEffect(() => {
    if (!saving && pressed.current instanceof HTMLElement && document.activeElement === document.body) pressed.current.focus({ preventScroll: true })
  }, [saving])

  const save = async (write: () => Promise<unknown>): Promise<boolean> => {
    pressed.current = document.activeElement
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
