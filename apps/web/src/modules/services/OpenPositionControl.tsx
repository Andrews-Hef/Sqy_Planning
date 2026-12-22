import type { Plan, Team } from '@rassemble/shared'
import { DoorOpen } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Field, Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { useAppStore } from '../../store/useAppStore'
import { canOpen, openPositionOf, seatsLeft, seatsLeftLabel } from './planUtils'

const MAX_SEATS = 50

/** Admin: opens one position of a plan to sign-ups from the team, changes its seats or closes it. */
export function OpenPositionControl({ plan, team, position }: { plan: Plan; team: Team; position: string }) {
  const open = useAppStore((s) => openPositionOf(s.openPositions, plan, team, position))
  const openPosition = useAppStore((s) => s.openPosition)
  const setOpenSeats = useAppStore((s) => s.setOpenSeats)
  const closePosition = useAppStore((s) => s.closePosition)
  const [editing, setEditing] = useState(false)

  if (!canOpen(plan, team, position)) return null

  const save = (seats: number) => {
    if (open) setOpenSeats(open.id, seats)
    else openPosition({ planId: plan.id, teamId: team.id, position, seats })
    setEditing(false)
  }
  const name = `${position} (${team.name})`

  return (
    <div className="mt-1.5 -ml-3 flex flex-wrap items-center gap-x-1">
      {open && (
        <span className="flex items-center gap-1 pl-3 text-xs font-medium text-(--accent)">
          <DoorOpen aria-hidden className="size-3.5 shrink-0" /> Ouvert, {seatsLeftLabel(seatsLeft(open, plan))}
        </span>
      )}
      <Button variant="ghost" size="sm" className="text-xs" aria-label={open ? `Changer les places : ${name}` : `Ouvrir aux inscriptions : ${name}`} onClick={() => setEditing(true)}>
        {open ? 'Changer les places' : 'Ouvrir aux inscriptions'}
      </Button>
      {open && (
        <Button variant="ghost" size="sm" className="text-xs" aria-label={`Fermer les inscriptions : ${name}`} onClick={() => closePosition(open.id)}>
          Fermer
        </Button>
      )}
      <Modal open={editing} onClose={() => setEditing(false)} title={`Inscriptions : ${name}`}>
        <SeatsForm initial={open?.seats ?? 1} onSave={save} />
      </Modal>
    </div>
  )
}

function SeatsForm({ initial, onSave }: { initial: number; onSave: (seats: number) => void }) {
  const [seats, setSeats] = useState(String(initial))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSave(Number(seats))
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Nombre de personnes voulues sur ce poste">
        <Input autoFocus type="number" inputMode="numeric" required min={1} max={MAX_SEATS} step={1} value={seats} onChange={(e) => setSeats(e.target.value)} />
      </Field>
      <p className="text-sm text-ink-soft">
        Les personnes déjà affectées comptent dans ce nombre, sauf si elles ont refusé. Les membres de l’équipe s’inscrivent depuis leur portail et sont confirmés tout de suite.
      </p>
      <Button type="submit">Enregistrer</Button>
    </form>
  )
}
