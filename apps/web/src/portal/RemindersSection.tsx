import type { ReminderChoices } from '@rassemble/shared'
import { useEffect, useState } from 'react'
import { Card } from '../components/ui/Card'
import { ChoiceLine } from '../components/ui/ChoiceLine'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { api } from '../lib/api'
import { deviceState, subscribeDevice, unsubscribeDevice, type DeviceState } from '../lib/reminders'
import { useHasMessages } from './messages/useHasMessages'

const NONE: ReminderChoices = { services: false, announcements: false, messages: false }

const CHOICES: { key: keyof ReminderChoices; label: string; hint: string }[] = [
  { key: 'services', label: 'Mes services', hint: '2 jours avant, et 5 jours avant si je n’ai pas encore répondu.' },
  { key: 'announcements', label: 'Les nouvelles annonces', hint: 'Le jour où elles paraissent, entre 9 h et 20 h.' },
  { key: 'messages', label: 'Mes messages privés', hint: 'Dès qu’un message arrive, sans dire de qui. Une seule fois par conversation, tant que je ne l’ai pas ouverte.' },
]

/** What this device is told about. Nothing at all while the site has no keys for notifications. */
export function RemindersSection() {
  const [publicKey, setPublicKey] = useState<string | null>(null)
  const [state, setState] = useState<DeviceState | null>(null)
  const [choices, setChoices] = useState(NONE)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const hasMessages = useHasMessages()

  useEffect(() => {
    let cancelled = false
    const read = async () => {
      const { publicKey } = await api.reminders.get()
      if (!publicKey) return
      const { state, device } = await deviceState(publicKey)
      // The server may have lost it meanwhile (a backup restored…).
      const known = device ? await api.reminders.add(device) : NONE
      if (cancelled) return
      setPublicKey(publicKey)
      setChoices(known)
      setState(state)
    }
    // Optional, and read at each visit: a failure is not worth an alert.
    read().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  if (!publicKey || !state) return null

  /** The device is subscribed with the first choice, and forgotten with the last. */
  const apply = async (wanted: ReminderChoices) => {
    const { device } = await deviceState(publicKey)
    if (!Object.values(wanted).includes(true)) {
      if (device) await api.reminders.remove(device.endpoint)
      await unsubscribeDevice()
      setChoices(NONE)
      return setState('off')
    }
    const subscribed = device ?? (await subscribeDevice(publicKey))
    if (!subscribed) return setState((await deviceState(publicKey)).state)
    try {
      setChoices(await api.reminders.add(subscribed, wanted))
      setState('on')
    } catch (err) {
      if (!device) await unsubscribeDevice()
      throw err
    }
  }

  const choose = async (key: keyof ReminderChoices, on: boolean) => {
    setError('')
    setBusy(true)
    try {
      await apply({ ...choices, [key]: on })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h2 className="mb-3 font-semibold">Mes notifications</h2>
      <Card className="space-y-3 p-4 text-sm">
        {(state === 'on' || state === 'off') && (
          <fieldset disabled={busy} className="space-y-3">
            <legend className="mb-3 text-ink-soft">Me prévenir sur cet appareil. La notification ne donne aucun détail : tout est dans Rassemble.</legend>
            {CHOICES.filter(({ key }) => key !== 'messages' || hasMessages).map(({ key, label, hint }) => (
              <ChoiceLine key={key} label={label} hint={hint} checked={choices[key]} onChange={(on) => void choose(key, on)} />
            ))}
          </fieldset>
        )}
        {state === 'blocked' && <p>Les notifications de ce site sont bloquées. Autorisez-les dans les réglages de votre navigateur, puis revenez ici.</p>}
        {state === 'install' && <p>Sur iPhone et iPad, ajoutez d’abord Rassemble à l’écran d’accueil, puis ouvrez cette page depuis son icône.</p>}
        {state === 'unsupported' && <p>Ce navigateur ne permet pas les notifications.</p>}
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </Card>
    </section>
  )
}
