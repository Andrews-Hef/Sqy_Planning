import type { MergePreview } from '@rassemble/shared'
import { relationText } from './mergeUtils'

/** What the merge will do, counted by the server. */
export function MergeSummary({ preview: { relations, warnings, blockers } }: { preview: MergePreview }) {
  return (
    <div className="space-y-3 text-sm">
      {relations.length === 0 ? (
        <p className="text-ink-soft">Aucun don, groupe, message ou autre élément n’est lié à l’autre fiche.</p>
      ) : (
        <dl className="divide-y divide-line rounded-2xl border border-line">
          {relations.map((r) => (
            <div key={r.key} className="flex justify-between gap-4 px-3 py-2">
              <dt>{r.label}</dt>
              <dd className="text-right font-semibold">{relationText(r)}</dd>
            </div>
          ))}
        </dl>
      )}
      {warnings.length > 0 && (
        <ul className="space-y-1 rounded-2xl bg-amber-50 p-3 text-amber-700">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {blockers.length > 0 && (
        <div role="alert" className="rounded-2xl bg-red-50 p-3 text-red-700">
          <p className="font-semibold">Fusion impossible pour le moment</p>
          <ul className="mt-1 space-y-1">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
