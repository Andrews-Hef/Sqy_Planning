import type { ContactField, MembershipStatus } from '@rassemble/shared'
import { useId, useMemo } from 'react'
import { ALL_STATUSES, MEMBERSHIP_LABEL } from '../../components/ui/Badge'
import { Field, Input, Select } from '../../components/ui/Field'
import { useAppStore } from '../../store/useAppStore'
import { CONTACT_FIELDS, CONTACT_LABEL, tagsOf, type ListForm } from './listUtils'
import { TagToggles } from './TagToggles'

/** One field per criterion; a field left empty is not a criterion. */
export function ListCriteriaFields({ value, onChange }: { value: ListForm; onChange: (value: ListForm) => void }) {
  const people = useAppStore((s) => s.people)
  const groups = useAppStore((s) => s.groups)
  const teams = useAppStore((s) => s.teams)
  const citiesId = useId()
  const cities = useMemo(() => [...new Set(people.map((p) => p.city.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')), [people])
  const knownTags = useMemo(() => tagsOf(people), [people])
  const set = (patch: Partial<ListForm>) => onChange({ ...value, ...patch })

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Statut">
          <Select value={value.status} onChange={(e) => set({ status: e.target.value as MembershipStatus | '' })}>
            <option value="">Tous</option>
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {MEMBERSHIP_LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Ville">
          <Input value={value.city} onChange={(e) => set({ city: e.target.value })} maxLength={100} list={citiesId} placeholder="Écrite comme sur les fiches" />
          <datalist id={citiesId}>
            {cities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <TargetSelect label="Groupe" none="Peu importe" deleted="Groupe supprimé" options={groups} value={value.groupId} onChange={(groupId) => set({ groupId })} />
        <TargetSelect label="Équipe (sans les inactifs)" none="Peu importe" deleted="Équipe supprimée" options={teams} value={value.teamId} onChange={(teamId) => set({ teamId })} />
        <Field label="Âge minimum">
          <Input type="number" min={0} max={130} value={value.minAge} onChange={(e) => set({ minAge: e.target.value })} />
        </Field>
        <Field label="Âge maximum">
          <Input type="number" min={0} max={130} value={value.maxAge} onChange={(e) => set({ maxAge: e.target.value })} />
        </Field>
        {(value.minAge || value.maxAge) && <p className="text-sm text-ink-soft sm:col-span-2">Les fiches sans date de naissance n’apparaîtront pas.</p>}
        <Field label="Arrivée à partir du">
          <Input type="date" value={value.joinedFrom} max={value.joinedTo || undefined} onChange={(e) => set({ joinedFrom: e.target.value })} />
        </Field>
        <Field label="Arrivée jusqu’au">
          <Input type="date" value={value.joinedTo} min={value.joinedFrom || undefined} onChange={(e) => set({ joinedTo: e.target.value })} />
        </Field>
        <Field label="Foyer">
          <Select value={value.household} onChange={(e) => set({ household: e.target.value as ListForm['household'] })}>
            <option value="">Peu importe</option>
            <option value="yes">Dans un foyer</option>
            <option value="no">Sans foyer</option>
          </Select>
        </Field>
        <MissingFields value={value.missing} onChange={(missing) => set({ missing })} />
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Tags</legend>
        <div className="flex flex-wrap gap-1.5">
          <TagToggles choices={[...new Set([...knownTags, ...value.tags])]} selected={value.tags} onChange={(tags) => set({ tags })} />
        </div>
      </fieldset>
      {value.tags.length > 1 && (
        <Field label="La fiche doit porter">
          <Select value={value.tagMatch} onChange={(e) => set({ tagMatch: e.target.value as ListForm['tagMatch'] })}>
            <option value="all">Tous ces tags</option>
            <option value="any">Au moins un de ces tags</option>
          </Select>
        </Field>
      )}
    </>
  )
}

interface TargetSelectProps {
  label: string
  none: string
  deleted: string
  options: { id: string; name: string }[]
  value: string
  onChange: (id: string) => void
}

/** Choice of a group or team. One that was deleted since stays visible, so that the criterion is not dropped unnoticed. */
function TargetSelect({ label, none, deleted, options, value, onChange }: TargetSelectProps) {
  const isDeleted = !!value && !options.some((o) => o.id === value)
  return (
    <Field label={label} error={isDeleted ? 'Faites un autre choix ou retirez ce critère.' : undefined}>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{none}</option>
        {isDeleted && <option value={value}>{deleted}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
    </Field>
  )
}

function MissingFields({ value, onChange }: { value: ContactField[]; onChange: (value: ContactField[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Coordonnées manquantes</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2 py-2 text-sm">
        {CONTACT_FIELDS.map((f) => (
          <label key={f} className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              className="size-4 accent-(--accent)"
              checked={value.includes(f)}
              onChange={(e) => onChange(e.target.checked ? [...value, f] : value.filter((x) => x !== f))}
            />
            {CONTACT_LABEL[f]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
