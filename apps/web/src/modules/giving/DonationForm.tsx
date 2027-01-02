import { CircleCheck, HandCoins } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../components/ui/Field'
import { byLastName, cn, formatEuroExact, fullName } from '../../lib/format'
import { changesSince } from '../../lib/changes'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import type { Donation, FundId, PaymentMethod } from '@rassemble/shared'
import { FUNDS, METHODS } from './givingMeta'

const PRESETS = [20, 50, 100, 200]

/** Simulated donation: nothing is charged, the gift is just recorded. With `initial`, corrects a gift already recorded. */
export function DonationForm({ initial, onDone }: { initial?: Donation; onDone?: () => void }) {
  const people = useAppStore((s) => s.people)
  const addDonation = useAppStore((s) => s.addDonation)
  const updateDonation = useAppStore((s) => s.updateDonation)
  const [giver, setGiver] = useState(initial?.personId ?? '')
  const [amount, setAmount] = useState(initial && PRESETS.includes(initial.amount) ? initial.amount : 50)
  const [custom, setCustom] = useState(initial && !PRESETS.includes(initial.amount) ? String(initial.amount).replace('.', ',') : '')
  const [fund, setFund] = useState<FundId>(initial?.fund ?? 'offrandes')
  const [method, setMethod] = useState<PaymentMethod>(initial?.method ?? 'carte')
  const [recurring, setRecurring] = useState(initial?.recurring ?? false)
  const [done, setDone] = useState<number | null>(null)
  const { error, saving, save } = useSave()

  const value = custom ? Number(custom.replace(/\s/g, '').replace(',', '.')) : amount
  const valid = Number.isFinite(value) && value >= 1 && value <= 100_000

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    const donation = { personId: giver || undefined, amount: Math.round(value * 100) / 100, fund, method, recurring }
    if (initial) {
      if (await save(() => updateDonation(initial.id, changesSince(initial, donation)))) onDone?.()
      return
    }
    if (!(await save((id) => addDonation(donation, id)))) return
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

  const sortedPeople = [...people].sort(byLastName)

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
                !custom && amount === p ? 'border-(--accent) accent-fill text-white' : 'border-line bg-white hover:border-(--accent)/40',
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
          onChange={(e) => setCustom(e.target.value)}
          className="mt-2"
        />
        {custom && !valid && <p className="mt-1 text-xs text-red-600">Entrez un montant entre 1 € et 100 000 €.</p>}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

      {error && <ErrorMessage>{error}</ErrorMessage>}
      {initial ? (
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={onDone}>
            Annuler
          </Button>
          <Button type="submit" disabled={!valid || saving}>
            Enregistrer
          </Button>
        </div>
      ) : (
        <>
          <Button type="submit" disabled={!valid || saving} className="w-full">
            <HandCoins className="size-4" /> Donner {valid ? formatEuroExact(value) : ''}
          </Button>
          <p className="text-center text-xs text-ink-soft">Simulation : aucun paiement réel n’est effectué.</p>
        </>
      )}
    </form>
  )
}
