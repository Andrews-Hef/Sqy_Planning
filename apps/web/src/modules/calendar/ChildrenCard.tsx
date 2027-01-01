import type { CheckIn } from '@rassemble/shared'
import { LogOut, ShieldCheck, Undo2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { formatTime, fullName, plural } from '../../lib/format'
import { useSave } from '../../lib/useSave'
import { useAppStore, usePeopleById } from '../../store/useAppStore'

/** The children left in care at this event: the parent's code gives them back. Nothing without any. */
export function ChildrenCard({ eventId, checkIns }: { eventId: string; checkIns: CheckIn[] }) {
  const giveBack = useAppStore((s) => s.giveBackWithCode)
  const peopleById = usePeopleById()
  const [code, setCode] = useState('')
  const [given, setGiven] = useState<string[]>([])
  const [withoutCode, setWithoutCode] = useState<CheckIn>()
  const { error, saving, save } = useSave()

  const nameOf = (c: CheckIn) => {
    const person = peopleById.get(c.personId)
    return person ? fullName(person) : 'Enfant'
  }
  const children = checkIns.filter((c) => c.child).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'fr'))
  const here = children.filter((c) => !c.child?.leftAt)
  const gone = children.filter((c) => c.child?.leftAt)
  if (!children.length) return null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setGiven([])
    if (await save(async () => setGiven((await giveBack(eventId, code)).map(nameOf)))) setCode('')
  }

  return (
    <Card className="p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <ShieldCheck className="size-4 text-(--accent)" aria-hidden /> Sortie des enfants
      </h2>
      <p className="mt-1 text-sm text-ink-soft">{here.length ? `${plural(here.length, 'enfant encore là', 'enfants encore là')}.` : 'Tous les enfants sont partis.'}</p>

      {here.length > 0 && (
        <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-2">
          <Field label="Code du parent" className="min-w-36 flex-1">
            <Input required autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} className="font-mono text-lg tracking-widest uppercase" />
          </Field>
          <Button type="submit" disabled={saving || !code.trim()}>
            Vérifier et remettre
          </Button>
        </form>
      )}
      <div role="status">{given.length > 0 && <p className="mt-3 rounded-2xl bg-green-50 p-3 font-semibold text-green-800">Code juste. Remettre : {given.join(', ')}</p>}</div>
      {error && <ErrorMessage className="mt-3">{error}</ErrorMessage>}

      <ul className="mt-4 divide-y divide-line">
        {[...here, ...gone].map((c) => (
          <ChildRow key={c.id} checkIn={c} name={nameOf(c)} onWithoutCode={() => setWithoutCode(c)} />
        ))}
      </ul>

      <Modal open={!!withoutCode} onClose={() => setWithoutCode(undefined)} title="Remettre sans le code">
        {withoutCode && <WithoutCode checkIn={withoutCode} name={nameOf(withoutCode)} onDone={() => setWithoutCode(undefined)} />}
      </Modal>
    </Card>
  )
}

function ChildRow({ checkIn, name, onWithoutCode }: { checkIn: CheckIn; name: string; onWithoutCode: () => void }) {
  const cancel = useAppStore((s) => s.cancelGiveBack)
  const { error, saving, save } = useSave()
  const { leftAt, pickedUpBy } = checkIn.child ?? {}
  return (
    <li className="py-2.5 text-sm">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium break-words">{name}</p>
          <p className="text-xs text-ink-soft">{leftAt ? `Sortie à ${formatTime(leftAt)}${pickedUpBy ? `, sans code, avec ${pickedUpBy}` : ', avec le code'}` : 'Encore là'}</p>
        </div>
        {leftAt ? (
          <IconButton disabled={saving} aria-label={`Annuler la sortie de ${name}`} title="Annuler la sortie" onClick={() => void save(() => cancel(checkIn.id))}>
            <Undo2 className="size-4" />
          </IconButton>
        ) : (
          <IconButton aria-label={`Remettre ${name} sans le code`} title="Code perdu" onClick={onWithoutCode}>
            <LogOut className="size-4" />
          </IconButton>
        )}
      </div>
      {error && <ErrorMessage className="mt-2">{error}</ErrorMessage>}
    </li>
  )
}

function WithoutCode({ checkIn, name, onDone }: { checkIn: CheckIn; name: string; onDone: () => void }) {
  const giveBack = useAppStore((s) => s.giveBackWithoutCode)
  const [pickedUpBy, setPickedUpBy] = useState('')
  const { error, saving, save } = useSave()
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await save(() => giveBack(checkIn.id, pickedUpBy))) onDone()
      }}
    >
      <p className="text-sm">Vérifiez l’identité de la personne avant de lui remettre {name}. Son nom est gardé avec l’heure.</p>
      <Field label="Remis à *">
        <Input required maxLength={100} pattern=".*\S.*" title="Indiquez un nom" autoComplete="off" value={pickedUpBy} onChange={(e) => setPickedUpBy(e.target.value)} />
      </Field>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          Remettre l’enfant
        </Button>
      </div>
    </form>
  )
}
