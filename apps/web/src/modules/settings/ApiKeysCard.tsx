import type { ApiKey } from '@rassemble/shared'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { todayIn } from '../../lib/churchTime'
import { formatDateTime, formatDateYear } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { ApiKeyForm } from './ApiKeyForm'
import { CONTENTS, KEYS_MAX } from './apiKeys'

/** Access keys for other tools (website, welcome screen): created, recognised and removed here. */
export function ApiKeysCard() {
  const keys = useAppStore((s) => s.apiKeys)
  const today = useAppStore((s) => todayIn(s.timeZone))
  const removeApiKey = useAppStore((s) => s.removeApiKey)
  const [creating, setCreating] = useState(false)
  const { error, saving, save } = useSave()
  const full = keys.length >= KEYS_MAX

  const remove = (key: ApiKey) => {
    if (window.confirm(`Retirer la clé « ${key.name} » ? L’outil qui s’en sert ne pourra plus rien lire, tout de suite. Une clé retirée ne revient pas.`)) void save(() => removeApiKey(key.id))
  }

  return (
    <Card>
      <CardHeader title="Clés d’accès pour d’autres outils" subtitle="Votre site ou un écran d’accueil peut lire les événements, les cultes et les annonces du site. En lecture seule, et sans rien de l’annuaire." />
      <div className="space-y-4 p-5">
        {keys.length > 0 && (
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {keys.map((key) => (
              <li key={key.id} className="flex items-start gap-3 p-3 sm:p-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                    <span className="min-w-0 wrap-anywhere">{key.name}</span>
                    {key.endDate && key.endDate < today && <Badge tone="red">Expirée</Badge>}
                  </p>
                  <p className="font-mono text-xs text-ink-soft">{key.prefix}…</p>
                  <p className="text-sm">{CONTENTS.filter((c) => key.contents.includes(c.id)).map((c) => c.name).join(' · ')}</p>
                  <p className="text-xs text-ink-soft">
                    Créée le {formatDateYear(key.createdAt)} · {key.endDate ? `valable jusqu’au ${formatDateYear(key.endDate)} compris` : 'sans date de fin'}
                  </p>
                  <p className="text-xs text-ink-soft">{key.lastUsedAt ? `Dernière utilisation, à une heure près : ${formatDateTime(key.lastUsedAt)}` : 'Jamais utilisée'}</p>
                </div>
                <IconButton title="Retirer" aria-label={`Retirer la clé ${key.name}`} disabled={saving} onClick={() => remove(key)} className="hover:text-red-600">
                  <Trash2 className="size-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button variant="secondary" disabled={full} onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden /> Créer une clé
        </Button>
        {full && <p className="text-xs text-ink-soft">{KEYS_MAX} clés au plus : retirez d’abord celles qui ne servent plus.</p>}
      </div>
      {creating && <ApiKeyForm onClose={() => setCreating(false)} />}
    </Card>
  )
}
