import type { ImportHousehold, ImportRow } from '@rassemble/shared'
import { plural } from '../../lib/format'
import type { HouseholdChoices } from './importPreview'

/** For each household whose name is already taken: join one of those, or create another. */
export function ImportHouseholds({ households, rows, choices, onChoose }: { households: ImportHousehold[]; rows: ImportRow[]; choices: HouseholdChoices; onChoose: (key: string, id: string | null) => void }) {
  const toChoose = households.filter((h) => h.existing.length > 0)
  const created = households.length - toChoose.length
  const nameAt = new Map(rows.map((r) => [r.line, `${r.person.firstName} ${r.person.lastName}`]))

  return (
    <section aria-labelledby="import-households" className="min-w-0">
      <h3 id="import-households" className="mb-2 font-semibold">
        Foyers
      </h3>
      <p className="text-sm text-ink-soft">
        {created > 0 && `${plural(created, 'nouveau foyer sera créé', 'nouveaux foyers seront créés')}. `}Les lignes qui portent le même nom de foyer sont réunies : pour deux familles homonymes, écrivez deux noms différents dans le fichier.
      </p>
      {toChoose.length > 0 && (
        <ul className="mt-3 space-y-3">
          {toChoose.map(({ key, name, lines, existing }) => (
            <li key={key}>
              <fieldset className="min-w-0 rounded-2xl border border-line p-3 text-sm">
                <legend className="px-1 font-semibold wrap-anywhere">{name}</legend>
                <p className="mb-2 wrap-anywhere text-ink-soft">
                  Dans le fichier : {lines.map((l) => nameAt.get(l)).join(', ')}. {existing.length > 1 ? 'Des foyers portent' : 'Un foyer porte'} déjà ce nom.
                </p>
                <div className="space-y-1">
                  {existing.map((h) => (
                    <label key={h.id} className="flex min-h-9 items-start gap-2.5 py-1.5">
                      <input type="radio" className="mt-0.5 size-4 shrink-0 accent-(--accent)" name={`household-${key}`} checked={choices[key] === h.id} onChange={() => onChoose(key, h.id)} />
                      <span className="min-w-0 wrap-anywhere">
                        <span className="font-medium">Rejoindre ce foyer</span> : {h.members.join(', ')}
                      </span>
                    </label>
                  ))}
                  <label className="flex min-h-9 items-start gap-2.5 py-1.5">
                    <input type="radio" className="mt-0.5 size-4 shrink-0 accent-(--accent)" name={`household-${key}`} checked={choices[key] === null} onChange={() => onChoose(key, null)} />
                    <span className="font-medium">Créer un autre foyer du même nom</span>
                  </label>
                </div>
              </fieldset>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
