import type { CalendarSubscription } from '@rassemble/shared'
import { CalendarPlus, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { CopyField } from '../components/ui/CopyField'
import { api } from '../lib/api'
import { formatDateYear } from '../lib/format'

/** Create, copy, renew or delete one's own iCalendar address. The address is only known right after its creation. */
export function CalendarSubscriptionCard() {
  const [subscription, setSubscription] = useState<CalendarSubscription | null>(null)
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    api.calendarSubscription.get().then(
      (s) => !cancelled && setSubscription(s),
      (err: Error) => !cancelled && setError(err.message),
    )
    return () => {
      cancelled = true
    }
  }, [])

  /** Run an API call with a busy flag and an inline error. */
  const run = async (fn: () => Promise<void>) => {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const renew = () =>
    run(async () => {
      const link = await api.calendarSubscription.renew()
      setToken(link.token)
      setSubscription({ active: true, createdAt: link.createdAt })
    })

  const remove = () =>
    run(async () => {
      await api.calendarSubscription.remove()
      setToken('')
      setSubscription({ active: false })
    })

  return (
    <Card className="space-y-3 p-4 text-sm">
      <p className="text-ink-soft">
        Retrouvez vos services et les événements dans Google Agenda, Apple Calendrier ou Outlook. Les changements y arrivent tout seuls, avec parfois
        plusieurs heures de délai.
      </p>

      {token && <AddressBox token={token} onDone={() => setToken('')} />}

      {!subscription && !error && <p className="text-ink-soft">Chargement…</p>}

      {subscription && !subscription.active && (
        <Button size="sm" disabled={busy} onClick={() => void renew()}>
          <CalendarPlus className="size-4" /> Créer mon adresse d’abonnement
        </Button>
      )}

      {subscription?.active && (
        <>
          {!token && subscription.createdAt && (
            <p>
              Abonnement actif, créé le {formatDateYear(subscription.createdAt)}. Pour des raisons de sécurité, l’adresse n’est plus affichée : renouvelez-la
              si vous l’avez perdue.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                if (confirm('Créer une nouvelle adresse ? L’ancienne ne marchera plus : il faudra refaire l’abonnement dans votre agenda.')) void renew()
              }}
            >
              <RefreshCw className="size-4" /> Renouveler
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => {
                if (confirm('Supprimer cet abonnement ? Votre agenda ne recevra plus les mises à jour.')) void remove()
              }}
            >
              <Trash2 className="size-4" /> Supprimer
            </Button>
          </div>
          <p className="text-xs text-ink-soft">Changer votre mot de passe ne coupe pas cet abonnement.</p>
        </>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">
          {error}
        </p>
      )}
    </Card>
  )
}

/** The secret address, shown once. */
function AddressBox({ token, onDone }: { token: string; onDone: () => void }) {
  const url = `${window.location.origin}/api/calendar/feed/${token}.ics`

  return (
    <div className="space-y-3 rounded-xl border border-(--accent)/30 bg-(--accent)/5 p-3">
      <p className="font-semibold">Votre adresse d’abonnement est prête</p>
      <CopyField value={url} label="Adresse d’abonnement" copyLabel="Copier l’adresse" />
      <ul className="list-disc space-y-1 pl-5 text-xs text-ink-soft">
        <li>
          <b>Google Agenda</b> (sur ordinateur) : Autres agendas, puis « À partir de l’URL ».
        </li>
        <li>
          <b>iPhone ou Mac</b> :{' '}
          <a href={url.replace(/^https?:/, 'webcal:')} className="font-semibold text-(--accent) hover:underline">
            ouvrir dans Calendrier
          </a>
          .
        </li>
        <li>
          <b>Outlook</b> : Ajouter un calendrier, puis « S’abonner à partir du web ».
        </li>
      </ul>
      <p className="text-xs text-ink-soft">
        Copiez-la maintenant : elle ne sera plus affichée ensuite. Ne la partagez pas, toute personne qui l’a peut voir votre planning.
      </p>
      <Button variant="ghost" size="sm" onClick={onDone}>
        C’est fait
      </Button>
    </div>
  )
}
