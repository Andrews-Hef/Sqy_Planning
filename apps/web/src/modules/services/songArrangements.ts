import type { Arrangement, PlanItem, Song } from '@rassemble/shared'
import { formatKey, keyChoices, parseKey } from './chords'

/** Whether a saved link may be opened. What may be saved is decided by the API: older links were free text. */
export const isWebLink = (link: string) => /^https?:\/\/\S+$/i.test(link)

/** Links of a song beside those of its arrangements. Same limit as the API. */
export const MAX_SONG_LINKS = 10

/** The song with these arrangements; its own key and link are those of the first one, the default. */
export const withArrangements = (song: Song, arrangements: Arrangement[]): Song => ({ ...song, arrangements, key: arrangements[0]?.key ?? '', link: arrangements[0]?.link ?? '' })

/** What is played for an item: its arrangement (the default when none is chosen, or when it was deleted) and that day's key. */
export function playedAs(item: Pick<PlanItem, 'arrangementId' | 'songKey'>, song?: Song): { arrangement?: Arrangement; key: string } {
  const arrangement = song?.arrangements.find((a) => a.id === item.arrangementId) ?? song?.arrangements[0]
  return { arrangement, key: item.songKey || arrangement?.key || '' }
}

/** Keys offered for a day: those of the arrangement's mode (both modes if its key can't be read), and always the current choice. */
export function dayKeys(arrangementKey: string, current?: string): string[] {
  const like = parseKey(arrangementKey)
  const keys = (like ? keyChoices(like) : ['Do', 'Lam'].flatMap((k) => keyChoices(parseKey(k)!))).map((k) => formatKey(k))
  return current && !keys.includes(current) ? [current, ...keys] : keys
}

/** "Acoustique · Mi · 68 bpm" */
export const arrangementLabel = (a: Pick<Arrangement, 'name' | 'key' | 'tempo'>) => [a.name, a.key, a.tempo && `${a.tempo} bpm`].filter(Boolean).join(' · ')
