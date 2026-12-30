import type { Song } from '@rassemble/shared'
import { ExternalLink } from 'lucide-react'
import { isWebLink } from './songArrangements'

/** The song's links by name, in order. Nothing without any. */
export function SongLinks({ song }: { song: Song }) {
  const links = song.links.filter((l) => isWebLink(l.url))
  if (links.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Liens du chant">
      {links.map((l, i) => (
        <li key={i} className="min-w-0 break-words">
          <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-(--accent) hover:underline">
            <ExternalLink className="inline size-3.5" aria-hidden /> {l.label}
            <span className="sr-only"> (nouvel onglet)</span>
          </a>
        </li>
      ))}
    </ul>
  )
}
