import type { ChoiceColor, ChoiceList, ListChoice } from '@rassemble/shared'
import { ArrowDown, ArrowUp, CalendarClock, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useState, type FormEvent } from 'react'
import { Button, ButtonLink, IconButton } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { ChoiceOptions } from '../../components/ui/ChoiceOptions'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Input, Select } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { Tabs } from '../../components/ui/Tabs'
import { api, type ListChoiceInput } from '../../lib/api'
import { changesSince } from '../../lib/changes'
import { CHOICE_COLORS } from '../../lib/choices'
import { cn } from '../../lib/format'
import { useFetched } from '../../lib/useFetched'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'

/** Same limits as the API. */
const CHOICES_MAX = 20
const NAME_MAX = 40

const LISTS: { id: ChoiceList; label: string }[] = [
  { id: 'statuses', label: 'Statuts des fiches' },
  { id: 'eventCategories', label: 'Catégories d’événements' },
  { id: 'groupCategories', label: 'Types de groupes' },
]

/** The dropdown lists of the application: add, rename, colour, order, remove. */
export function ListChoicesCard() {
  const [list, setList] = useState<ChoiceList>('statuses')
  const choices = useAppStore((s) => s[list])
  const moveListChoice = useAppStore((s) => s.moveListChoice)
  const [editing, setEditing] = useState<ListChoice | 'new' | null>(null)
  const [removing, setRemoving] = useState<ListChoice | null>(null)
  const { error, setError, saving: busy, save } = useSave()
  const full = choices.length >= CHOICES_MAX

  return (
    <Card>
      <CardHeader
        title="Listes déroulantes"
        subtitle="Les choix proposés dans les fiches, l’agenda et les groupes. Renommer un choix le change partout."
        action={
          <Button size="sm" className="shrink-0" disabled={full} onClick={() => setEditing('new')} aria-label="Ajouter un choix">
            <Plus className="size-4" /> Ajouter
          </Button>
        }
      />
      <div className="space-y-4 p-5">
        <Tabs
          label="Liste à modifier"
          tabs={LISTS}
          value={list}
          onChange={(id) => {
            setList(id)
            setError('')
          }}
        >
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {choices.map((c, i) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
                <div className="min-w-40 flex-1 text-sm">
                  <p className="flex items-center gap-2 font-semibold">
                    <span className={cn('size-2.5 shrink-0 rounded-full', CHOICE_COLORS[c.color].dot)} />
                    <span className="min-w-0 wrap-anywhere">{c.name}</span>
                  </p>
                  {c.kept && <p className="text-xs text-ink-soft">Ne se retire pas. {c.kept}</p>}
                </div>
                <div className="flex">
                  <IconButton aria-label={`Monter « ${c.name} »`} title="Monter" disabled={busy || i === 0} onClick={() => void save(() => moveListChoice(list, c.id, -1))}>
                    <ArrowUp className="size-4" />
                  </IconButton>
                  <IconButton aria-label={`Descendre « ${c.name} »`} title="Descendre" disabled={busy || i === choices.length - 1} onClick={() => void save(() => moveListChoice(list, c.id, 1))}>
                    <ArrowDown className="size-4" />
                  </IconButton>
                  <IconButton aria-label={`Modifier « ${c.name} »`} title="Modifier" disabled={busy} onClick={() => setEditing(c)}>
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton aria-label={`Retirer « ${c.name} »`} title="Retirer" className="hover:text-red-600" disabled={busy || !!c.kept} onClick={() => setRemoving(c)}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        </Tabs>
        {full && <p className="text-sm text-ink-soft">{CHOICES_MAX} choix au plus par liste : retirez-en un pour en ajouter un autre.</p>}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
          <p className="min-w-52 flex-1 text-sm text-ink-soft">Les types de culte (« Culte du sabbat », « Soirée de prière »…) se créent avec les équipes, dans la rubrique Cultes.</p>
          <ButtonLink to="/services/setup" variant="secondary">
            <CalendarClock className="size-4" aria-hidden /> Types de culte et équipes
          </ButtonLink>
        </div>
      </div>
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Nouveau choix' : 'Modifier le choix'}>
        {editing && <ChoiceForm list={list} choice={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      </Modal>
      <Modal open={removing !== null} onClose={() => setRemoving(null)} title={`Retirer « ${removing?.name} »`}>
        {removing && <RemovalForm list={list} choice={removing} onClose={() => setRemoving(null)} />}
      </Modal>
    </Card>
  )
}

/** `choice`: as it was when the form opened; omitted to add one. */
function ChoiceForm({ list, choice, onClose }: { list: ChoiceList; choice?: ListChoice; onClose: () => void }) {
  const addListChoice = useAppStore((s) => s.addListChoice)
  const updateListChoice = useAppStore((s) => s.updateListChoice)
  const [name, setName] = useState(choice?.name ?? '')
  const [color, setColor] = useState<ChoiceColor>(choice?.color ?? 'blue')
  const [nameError, setNameError] = useState('')
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setNameError(name.trim() ? '' : 'Le nom du choix est obligatoire.')
    if (!name.trim()) return
    const input: ListChoiceInput = { name: name.trim(), color }
    if (await save((id) => (choice ? updateListChoice(list, choice.id, changesSince<ListChoiceInput>(choice, input)) : addListChoice(list, input, id)))) onClose()
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Nom *" error={nameError}>
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} />
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Couleur</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(CHOICE_COLORS) as ChoiceColor[]).map((c) => (
            <label key={c} className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-1.5 text-sm has-checked:border-(--accent) has-checked:bg-(--accent)/8">
              <input type="radio" name="color" value={c} checked={color === c} onChange={() => setColor(c)} className="shrink-0 accent-(--accent)" />
              <span className={cn('size-3 shrink-0 rounded-full', CHOICE_COLORS[c].dot)} />
              {CHOICE_COLORS[c].label}
            </label>
          ))}
        </div>
      </fieldset>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {choice ? 'Enregistrer' : 'Ajouter le choix'}
        </Button>
      </div>
    </form>
  )
}

/** Says what uses the choice, and asks what replaces it. */
function RemovalForm({ list, choice, onClose }: { list: ChoiceList; choice: ListChoice; onClose: () => void }) {
  const removeListChoice = useAppStore((s) => s.removeListChoice)
  const others = useAppStore((s) => s[list]).filter((c) => c.id !== choice.id)
  const [replacement, setReplacement] = useState('')
  const { data: uses, error: unread, retry } = useFetched(useCallback(() => api.listChoices.uses(list, choice.id), [list, choice.id]), undefined)
  const { error, saving, save } = useSave()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!uses) return
    if (await save(() => removeListChoice(list, choice.id, replacement || undefined, uses.total))) return onClose()
    // Refused: what uses it may have changed since.
    retry()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {uses ? (
        <p className="text-sm">{uses.total ? `Ce choix est utilisé par ${uses.detail}. Choisissez par quoi le remplacer.` : 'Rien n’utilise ce choix.'}</p>
      ) : (
        !unread && <p role="status" className="text-sm text-ink-soft">Recherche de ce qui l’utilise…</p>
      )}
      {!!uses?.total && (
        <Field label="Remplacer par">
          <Select autoFocus value={replacement} onChange={(e) => setReplacement(e.target.value)} required>
            <option value="">Choisir…</option>
            <ChoiceOptions choices={others} value={replacement} />
          </Select>
        </Field>
      )}
      {(error || unread) && <ErrorMessage>{error || unread}</ErrorMessage>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        {unread && !uses ? (
          <Button onClick={retry}>Réessayer</Button>
        ) : (
          <Button type="submit" variant="danger" disabled={saving || !uses || (uses.total > 0 && !replacement)}>
            {uses?.total ? 'Remplacer et retirer' : 'Retirer'}
          </Button>
        )}
      </div>
    </form>
  )
}
