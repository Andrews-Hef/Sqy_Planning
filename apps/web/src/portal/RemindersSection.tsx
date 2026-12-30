import { Bell, BellOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { api } from '../lib/api'
import { deviceState, subscribeDevice, unsubscribeDevice, type DeviceState } from '../lib/reminders'

/** Notifications before a service, on this device. Nothing at all while the site has no keys for them. */
export function RemindersSection() {
  const [publicKey, setPublicKey] = useState<string | null>(null)
  const [state, setState] = useState<DeviceState | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    const read = async () => {
      const { publicKey } = await api.reminders.get()
      if (!publicKey) return
      const device = await deviceState(publicKey)
      // The server may have lost it meanwhile (a backup restored…).
      if (device.endpoint) await api.reminders.add(device.endpoint)
      if (cancelled) return
      setPublicKey(publicKey)
      setState(device.state)
    }
    // Optional, and read at each visit: a failure is not worth an alert.
    read().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  if (!publicKey || !state) return null

  const run = async (change: () => Promise<DeviceState>) => {
    setError('')
    setBusy(true)
    try {
      setState(await change())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const turnOn = () =>
    run(async () => {
      const endpoint = await subscribeDevice(publicKey)
      if (!endpoint) return (await deviceState(publicKey)).state
      try {
        await api.reminders.add(endpoint)
      } catch (err) {
        await unsubscribeDevice()
        throw err
      }
      return 'on'
    })

  const turnOff = () =>
    run(async () => {
      const { endpoint } = await deviceState(publicKey)
      if (endpoint) await api.reminders.remove(endpoint)
      await unsubscribeDevice()
      return 'off'
    })

  return (
    <section>
      <h2 className="mb-3 font-semibold">Mes rappels</h2>
      <Card className="space-y-3 p-4 text-sm">
        <p className="text-ink-soft">Une notification 2 jours avant un service, et 5 jours avant si vous n’avez pas encore répondu. Elle ne donne aucun détail : tout est dans Rassemble.</p>
        {state === 'on' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status">Rappels activés sur cet appareil.</p>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void turnOff()}>
              <BellOff className="size-4" /> Désactiver
            </Button>
          </div>
        )}
        {state === 'off' && (
          <Button size="sm" disabled={busy} onClick={() => void turnOn()}>
            <Bell className="size-4" /> Activer sur cet appareil
          </Button>
        )}
        {state === 'blocked' && <p>Les notifications de ce site sont bloquées. Autorisez-les dans les réglages de votre navigateur, puis revenez ici.</p>}
        {state === 'install' && <p>Sur iPhone et iPad, ajoutez d’abord Rassemble à l’écran d’accueil, puis ouvrez cette page depuis son icône.</p>}
        {state === 'unsupported' && <p>Ce navigateur ne permet pas les notifications.</p>}
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </Card>
    </section>
  )
}
