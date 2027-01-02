import type { PlanItem } from '@rassemble/shared'
import { MessageSquareText, Mic, MonitorPlay } from 'lucide-react'
import { needNames } from './planItems'

/** What the technical team prepares for an item. Nothing without any. */
export function ItemNeeds({ item }: { item: PlanItem }) {
  const needs = needNames(item)
  if (!needs.length && !item.technicalNotes && !item.media?.length) return null
  return (
    <ul aria-label="Technique" className="mt-1 space-y-0.5 text-sm text-ink-soft">
      {needs.length > 0 && (
        <li className="flex gap-1.5">
          <Mic className="mt-0.5 size-4 shrink-0 text-(--accent)" aria-hidden /> <span>{needs.join(', ')}</span>
        </li>
      )}
      {item.technicalNotes && (
        <li className="flex gap-1.5">
          <MessageSquareText className="mt-0.5 size-4 shrink-0 text-(--accent)" aria-hidden /> <span className="whitespace-pre-line wrap-anywhere">{item.technicalNotes}</span>
        </li>
      )}
      {item.media?.map((m, i) => (
        <li key={i} className="flex gap-1.5">
          <MonitorPlay className="mt-0.5 size-4 shrink-0 text-(--accent)" aria-hidden />
          {m.url?.startsWith('https://') ? (
            <a href={m.url} target="_blank" rel="noopener noreferrer" className="wrap-anywhere text-(--accent) hover:underline">
              {m.label}
              <span className="sr-only"> (nouvel onglet)</span>
            </a>
          ) : (
            <span className="wrap-anywhere">{m.label}</span>
          )}
        </li>
      ))}
    </ul>
  )
}
