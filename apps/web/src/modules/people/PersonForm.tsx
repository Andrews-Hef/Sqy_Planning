import { Plus } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { ALL_STATUSES, MEMBERSHIP_LABEL } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Field, Input, Select, Textarea } from '../../components/ui/Field'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { todayIn } from '../../lib/churchTime'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import type { CustomField, CustomValue, CustomValueInput, Person } from '@rassemble/shared'
import { CustomFieldInputs } from './CustomFieldInputs'
import { changedValues, customErrors, lostValues, valuesOf } from './customFields'
import { tagsOf } from './listUtils'
import { birthdateError, phoneError } from './personChecks'
import { emailError } from './personEmail'
import { TagToggles } from './TagToggles'

/** Admins always receive these fields, so the form treats them as required. */
export type PersonDraft = Omit<Person, 'id'> & Required<Pick<Person, 'tags' | 'joinedAt'>>

const EMPTY: PersonDraft = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  birthdate: '',
  status: 'visiteur',
  tags: ['Nouveau'],
  joinedAt: '',
  notes: '',
}

interface Props {
  initial?: Person
  /** `customValues`: the custom fields changed in the form. If it rejects, the form stays open and says why. */
  onSubmit: (draft: PersonDraft, customValues: CustomValueInput[], id: string) => Promise<void>
  onCancel: () => void
}

/** Add / edit form for a person. Tags can be picked from existing ones or created. */
export function PersonForm({ initial, onSubmit, onCancel }: Props) {
  const people = useAppStore((s) => s.people)
  const timeZone = useAppStore((s) => s.timeZone)
  const [draft, setDraft] = useState<PersonDraft>(() => {
    if (!initial) return { ...EMPTY, joinedAt: todayIn(timeZone) }
    const { id: _id, ...rest } = initial
    return {
      ...rest,
      tags: rest.tags ?? [],
      joinedAt: rest.joinedAt ?? todayIn(timeZone),
      birthdate: rest.birthdate ?? '',
      notes: rest.notes ?? '',
    }
  })
  const customFields = useAppStore((s) => s.customFields)
  /** As they were when the form opened: only what the admin changes is sent. */
  const [initialCustom] = useState(() => valuesOf(useAppStore.getState().customValues, initial?.id))
  const [custom, setCustom] = useState(initialCustom)
  /** The custom fields touched, by id: their name is still needed if they are deleted meanwhile. */
  const [edited, setEdited] = useState<Record<string, CustomField>>({})
  const lost = lostValues(Object.values(edited), customFields, initialCustom, custom).join(', ')
  const [customFieldErrors, setCustomFieldErrors] = useState<Record<string, string>>({})
  const [newTag, setNewTag] = useState('')
  const { error, saving, save } = useSave()
  const [errors, setErrors] = useState<Partial<Record<keyof PersonDraft, string>>>({})

  const knownTags = useMemo(() => tagsOf(people), [people])
  const tagChoices = [...new Set([...knownTags, ...draft.tags])]

  const set = <K extends keyof PersonDraft>(key: K, value: PersonDraft[K]) => setDraft((d) => ({ ...d, [key]: value }))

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
    const wrongEmail = emailError(draft.email, initial?.email)
    if (wrongEmail) next.email = wrongEmail
    const wrongPhone = phoneError(draft.phone, initial?.phone)
    if (wrongPhone) next.phone = wrongPhone
    const wrongBirthdate = birthdateError(draft.birthdate ?? '', todayIn(timeZone), initial?.birthdate)
    if (wrongBirthdate) next.birthdate = wrongBirthdate
    const nextCustom = customErrors(customFields, custom)
    setErrors(next)
    setCustomFieldErrors(nextCustom)
    if (Object.keys(next).length || Object.keys(nextCustom).length) return
    // Enter in a field saves without going past the notice above the buttons.
    if (lost && !confirm(`Cette saisie ne sera pas enregistrée, son champ vient d’être supprimé : ${lost}. Enregistrer le reste ?`)) return
    const person = {
      ...draft,
      gender: draft.gender,
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim(),
      email: draft.email.trim(),
      birthdate: draft.birthdate || undefined,
      notes: draft.notes?.trim() || undefined,
    }
    void save((id) => onSubmit(person, changedValues(customFields, initialCustom, custom), id))
  }

  const setCustomValue = (field: CustomField, value: CustomValue | undefined) => {
    setCustom((c) => ({ ...c, [field.id]: value }))
    setEdited((e) => ({ ...e, [field.id]: field }))
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Prénom *" error={errors.firstName}>
          <Input autoFocus value={draft.firstName} onChange={(e) => set('firstName', e.target.value)} />
        </Field>
        <Field label="Nom *" error={errors.lastName}>
          <Input value={draft.lastName} onChange={(e) => set('lastName', e.target.value)} />
        </Field>
        <Field label="E-mail" error={errors.email}>
          <Input type="email" value={draft.email} onChange={(e) => set('email', e.target.value)} placeholder="prenom.nom@exemple.fr" />
        </Field>
        <Field label="Téléphone" error={errors.phone}>
          <Input type="tel" value={draft.phone} onChange={(e) => set('phone', e.target.value)} placeholder="06 12 34 56 78" />
        </Field>
        <Field label="Adresse">
          <Input value={draft.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
        <Field label="Ville">
          <Input value={draft.city} onChange={(e) => set('city', e.target.value)} />
        </Field>
        <Field label="Date de naissance" error={errors.birthdate}>
          <Input type="date" value={draft.birthdate} onChange={(e) => set('birthdate', e.target.value)} />
        </Field>
        <Field label="Genre">
          <Select value={draft.gender ?? ''} onChange={(e) => set('gender', (e.target.value || undefined) as PersonDraft['gender'])}>
            <option value="">Non renseigné</option>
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
          <TagToggles choices={tagChoices} selected={draft.tags} onChange={(tags) => set('tags', tags)} />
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
              aria-label="Nouveau tag"
              placeholder="Nouveau tag"
              className="h-7 w-32 rounded-full py-0 text-xs"
            />
            <Button size="sm" variant="ghost" className="min-h-7 px-2" onClick={addTag} aria-label="Ajouter le tag">
              <Plus className="size-3.5" />
            </Button>
          </span>
        </div>
      </div>

      {customFields.length > 0 && <CustomFieldInputs fields={customFields} values={custom} errors={customFieldErrors} onChange={setCustomValue} />}

      <Field label="Remarques">
        <Textarea value={draft.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Informations pratiques, lues par tous ceux qui gèrent les fiches…" />
      </Field>

      {lost && <ErrorMessage className="break-words">Champ supprimé pendant votre saisie, qui ne sera pas enregistrée : {lost}. Copiez-la ailleurs si vous en avez besoin.</ErrorMessage>}
      {error && <ErrorMessage>{error}</ErrorMessage>}

      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" disabled={saving}>
          {initial ? 'Enregistrer' : 'Ajouter la personne'}
        </Button>
      </div>
    </form>
  )
}
