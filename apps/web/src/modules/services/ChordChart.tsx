import { useState } from 'react'
import { Field, Select } from '../../components/ui/Field'
import { chartNotation, renderChart } from './chartText'
import { formatKey, keyChoices, parseKey, type Notation } from './chords'

/** A chord chart in the key to play, which the reader can change on screen (nothing is saved). */
export function ChordChart({ chart, writtenKey, playedKey }: { chart: string; writtenKey: string; playedKey: string }) {
  const from = parseKey(writtenKey)
  const [notation, setNotation] = useState<Notation>(() => chartNotation(chart) ?? from?.notation ?? 'fr')
  const [tonic, setTonic] = useState(() => parseKey(playedKey)?.tonic ?? from?.tonic)
  const to = from && tonic !== undefined ? { ...from, tonic } : null
  const lines = renderChart(chart, { from, to, notation })

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        {from && to && (
          <Field label="Afficher en">
            <Select value={to.tonic} onChange={(e) => setTonic(Number(e.target.value))} className="w-auto">
              {keyChoices(to).map((k) => (
                <option key={k.tonic} value={k.tonic}>
                  {formatKey(k, notation)}
                  {k.tonic === from.tonic ? ' (d’origine)' : ''}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Notation">
          <Select value={notation} onChange={(e) => setNotation(e.target.value as Notation)} className="w-auto">
            <option value="fr">Do Ré Mi</option>
            <option value="en">C D E</option>
          </Select>
        </Field>
      </div>
      {!from && <p className="text-sm text-ink-soft">Pour transposer cette grille, il faut une tonalité simple sur l’arrangement (Sol, Mi♭, F#m…).</p>}
      <pre tabIndex={0} aria-label="Grille d’accords" className="overflow-x-auto rounded-2xl border border-line bg-(--accent)/5 p-4 font-mono text-sm leading-relaxed">
        {lines.map((line, i) => (
          <div key={i} className="min-h-[1lh]">
            {line.map((part, j) => (part.isChord ? <b key={j} className="text-(--accent)">{part.text}</b> : part.text))}
          </div>
        ))}
      </pre>
    </div>
  )
}
