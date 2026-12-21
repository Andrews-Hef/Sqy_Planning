import { Plus, X } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { MEMBERSHIP_LABEL } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { ALL_STATUSES } from '../../components/ui/Badge'
import { cn } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import type { Person } from '@rassemble/shared'

/** Admins always receive these fields, so the form treats them as required. */
export type PersonDraft = Omit<Person, 'id'> & Required<Pick<Person, 'gender' | 'tags' | 'joinedAt'>>

const EMPTY: PersonDraft = {
  firstName: '',
  lastName: '',
  gender: 'F',
  email: '',
  phone: '',
  address: '',
  city: '',
  birthdate: '',
  status: 'visiteur',
  tags: ['Nouveau'],
  joinedAt: new Date().toISOString().slice(0, 10),
  notes: '',
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface Props {
  initial?: Person
  onSubmit: (draft: PersonDraft) => void
  onCancel: () => void
}

/** Add / edit form for a person. Tags can be picked from existing ones or created. */
export function PersonForm({ initial, onSubmit, onCancel }: Props) {
  const people = useAppStore((s) => s.people)
  const [draft, setDraft] = useState<PersonDraft>(() => {
    if (!initial) return { ...EMPTY, joinedAt: new Date().toISOString().slice(0, 10) }
    const { id: _id, ...rest } = initial
    return {
      ...rest,
      gender: rest.gender ?? EMPTY.gender,
      tags: rest.tags ?? [],
      joinedAt: rest.joinedAt ?? new Date().toISOString().slice(0, 10),
      birthdate: rest.birthdate ?? '',
      notes: rest.notes ?? '',
    }
  })
  const [newTag, setNewTag] = useState('')
  const [errors, setErrors] = useState<Partial<Record<keyof PersonDraft, string>>>({})

  const knownTags = useMemo(() => [...new Set(people.flatMap((p) => p.tags ?? []))].sort((a, b) => a.localeCompare(b, 'fr')), [people])
  const tagChoices = [...new Set([...knownTags, ...draft.tags])]

  const set = <K extends keyof PersonDraft>(key: K, value: PersonDraft[K]) => setDraft((d) => ({ ...d, [key]: value }))

  const toggleTag = (tag: string) =>
    set('tags', draft.tags.includes(tag) ? draft.tags.filter((t) => t !== tag) : [...draft.tags, tag])

  const addTag = () => {
    const tag = newTag.trim()
    if (tag && !draft.tags.includes(tag)) set('tags', [...draft.tags, tag])
    setNewTag('')
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    if (!draft.firstName.trim()) next.firstName = 'Le prénom est requis.'
    if (!draft.lastName.trim()) next.lastName = 'Le nom est requis.'
    if (draft.email && !EMAIL_RE.test(draft.email)) next.email = 'Adresse e-mail invalide.'
    setErrors(next)
    if (Object.keys(next).length) return
    onSubmit({
      ...draft,
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim(),
      email: draft.email.trim(),
      birthdate: draft.birthdate || undefined,
      notes: draft.notes?.trim() || undefined,
    })
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Prénom *" error={errors.firstName}>
          <Input autoFocus value={draft.firstName} onChange={(e) => set('firstName', e.target.value)} />
        </Field>
        <Field label="Nom *" error={errors.lastName}>
          <Input value={draft.lastName} onChange={(e) => set('lastName', e.target.value)} />
        </Field>
        <Field label="E-mail" error={errors.email}>
          <Input type="email" value={draft.email} onChange={(e) => set('email', e.target.value)} placeholder="prenom.nom@exemple.fr" />
        </Field>
        <Field label="Téléphone">
          <Input type="tel" value={draft.phone} onChange={(e) => set('phone', e.target.value)} placeholder="06 12 34 56 78" />
        </Field>
        <Field label="Adresse">
          <Input value={draft.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
        <Field label="Ville">
          <Input value={draft.city} onChange={(e) => set('city', e.target.value)} />
        </Field>
        <Field label="Date de naissance">
          <Input type="date" value={draft.birthdate} onChange={(e) => set('birthdate', e.target.value)} />
        </Field>
        <Field label="Genre">
          <Select value={draft.gender} onChange={(e) => set('gender', e.target.value as PersonDraft['gender'])}>
            <option value="F">Femme</option>
            <option value="M">Homme</option>
          </Select>
        </Field>
        <Field label="Statut">
          <Select value={draft.status} onChange={(e) => set('status', e.target.value as Person['status'])}>
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {MEMBERSHIP_LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Arrivé(e) le">
          <Input type="date" value={draft.joinedAt} onChange={(e) => set('joinedAt', e.target.value)} />
        </Field>
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-medium">Tags & rôles</span>
        <div className="flex flex-wrap gap-1.5">
          {tagChoices.map((tag) => {
            const on = draft.tags.includes(tag)
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                onClick={() => toggleTag(tag)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition',
                  on ? 'border-(--accent) bg-(--accent) text-white' : 'border-line bg-white text-ink-soft hover:border-slate-300',
                )}
              >
                {tag}
                {on && <X className="size-3" />}
              </button>
            )
          })}
          <span className="inline-flex items-center gap-1">
            <Input
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addTag()
                }
              }}
              placeholder="Nouveau tag"
              className="h-7 w-32 rounded-full py-0 text-xs"
            />
            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={addTag} aria-label="Ajouter le tag">
              <Plus className="size-3.5" />
            </Button>
          </span>
        </div>
      </div>

      <Field label="Notes">
        <Textarea value={draft.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Informations utiles pour l’équipe pastorale…" />
      </Field>

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit">{initial ? 'Enregistrer' : 'Ajouter la personne'}</Button>
      </div>
    </form>
  )
}
