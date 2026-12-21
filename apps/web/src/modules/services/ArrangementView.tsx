import type { Arrangement } from '@rassemble/shared'
import { ExternalLink } from 'lucide-react'
import { ChordChart } from './ChordChart'
import { isWebLink } from './songArrangements'

/** Read-only arrangement: key, tempo, link and chart, in that day's key when it differs. */
export function ArrangementView({ arrangement, playedKey = arrangement.key }: { arrangement: Arrangement; playedKey?: string }) {
  const details = [playedKey ? `Tonalité : ${playedKey}` : 'Tonalité non précisée', arrangement.tempo && `${arrangement.tempo} bpm`]
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
        <span>{details.filter(Boolean).join(' · ')}</span>
        {isWebLink(arrangement.link) && (
          <a href={arrangement.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-(--accent) hover:underline">
            <ExternalLink className="size-3.5" /> Lien
          </a>
        )}
      </div>
      {arrangement.chart.trim() ? (
        // Start again from the saved key when the arrangement, its chart or the day's key changes.
        <ChordChart key={`${arrangement.id}|${arrangement.key}|${playedKey}|${arrangement.chart}`} chart={arrangement.chart} writtenKey={arrangement.key} playedKey={playedKey} />
      ) : (
        <p className="text-sm text-ink-soft">Pas de grille d’accords.</p>
      )}
    </div>
  )
}
