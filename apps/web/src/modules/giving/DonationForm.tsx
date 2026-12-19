import { CircleCheck, HandCoins } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Field, Input, Select } from '../../components/ui/Field'
import { cn, formatEuroExact, fullName } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import type { FundId, PaymentMethod } from '@rassemble/shared'
import { FUNDS, METHODS } from './givingMeta'

const PRESETS = [20, 50, 100, 200]

interface Props {
  /** Fix the giver (member portal). Otherwise a person picker is shown. */
  personId?: string
  compact?: boolean
}

/** Simulated donation: nothing is charged, the gift is just recorded. */
export function DonationForm({ personId, compact }: Props) {
  const people = useAppStore((s) => s.people)
  const addDonation = useAppStore((s) => s.addDonation)
  const [giver, setGiver] = useState(personId ?? '')
  const [amount, setAmount] = useState(50)
  const [custom, setCustom] = useState('')
  const [fund, setFund] = useState<FundId>('offrandes')
  const [method, setMethod] = useState<PaymentMethod>('carte')
  const [recurring, setRecurring] = useState(false)
  const [done, setDone] = useState<number | null>(null)

  const value = custom ? Number(custom.replace(',', '.')) : amount
  const valid = Number.isFinite(value) && value >= 1 && value <= 100_000

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    addDonation({
      personId: (personId ?? giver) || undefined,
      amount: Math.round(value * 100) / 100,
      fund,
      method,
      recurring,
      date: new Date().toISOString(),
    })
    setDone(value)
    setCustom('')
  }

  if (done !== null) {
    return (
      <div className="flex flex-col items-center py-6 text-center">
        <CircleCheck className="mb-2 size-10 text-green-600" />
        <p className="font-semibold">Merci pour votre don de {formatEuroExact(done)} !</p>
        <p className="mt-1 text-sm text-ink-soft">Simulation : aucun paiement n’a été effectué.</p>
        <Button variant="secondary" className="mt-4" onClick={() => setDone(null)}>
          Faire un autre don
        </Button>
      </div>
    )
  }

  const sortedPeople = [...people].sort((a, b) => a.lastName.localeCompare(b.lastName, 'fr'))

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <span className="mb-1.5 block text-sm font-medium">Montant</span>
        <div className="grid grid-cols-4 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={!custom && amount === p}
              onClick={() => {
                setAmount(p)
                setCustom('')
              }}
              className={cn(
                'h-11 rounded-xl border text-sm font-semibold transition tabular-nums',
                !custom && amount === p ? 'border-(--accent) bg-(--accent) text-white' : 'border-line bg-white hover:border-slate-300',
              )}
            >
              {p} €
            </button>
          ))}
        </div>
        <Input
          aria-label="Autre montant en euros"
          inputMode="decimal"
          placeholder="Autre montant (€)"
          value={custom}
          onChange={(e) => setCustom(e.target.value.replace(/[^\d.,]/g, ''))}
          className="mt-2"
        />
        {custom && !valid && <p className="mt-1 text-xs text-red-600">Entrez un montant entre 1 € et 100 000 €.</p>}
      </div>

      <div className={cn('grid gap-4', !compact && 'sm:grid-cols-2')}>
        {!personId && (
          <Field label="Donateur">
            <Select value={giver} onChange={(e) => setGiver(e.target.value)}>
              <option value="">Anonyme</option>
              {sortedPeople.map((p) => (
                <option key={p.id} value={p.id}>
                  {fullName(p)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Affectation">
          <Select value={fund} onChange={(e) => setFund(e.target.value as FundId)}>
            {Object.entries(FUNDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Moyen de paiement">
          <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {Object.entries(METHODS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} className="size-4 accent-(--accent)" />
        Don mensuel récurrent
      </label>

      <Button type="submit" disabled={!valid} className="w-full">
        <HandCoins className="size-4" /> Donner {valid ? formatEuroExact(value) : ''}
      </Button>
      <p className="text-center text-xs text-ink-soft">Simulation : aucun paiement réel n’est effectué.</p>
    </form>
  )
}
