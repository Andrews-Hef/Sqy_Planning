import type { Plan, Song, SongLyrics } from '@rassemble/shared'
import { dayFormatter } from '../../lib/churchTime'
import { hasText, lyricsFileName, songToText } from './songText'

const MAX_NAME = 80

/**
 * Title usable as a file name on Mac, Windows and Linux: accents kept in their composed form,
 * forbidden and invisible characters removed, no dot or space at the end.
 */
export function safeFileTitle(title: string): string {
  const clean = title
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/\p{C}/gu, '')
    .replace(/[/\\|]/g, '-')
    .replace(/[<>:"*?]/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
  return [...clean].slice(0, MAX_NAME).join('').replace(/[. ]+$/, '') || 'Chant'
}

export interface PlanSong {
  /** Rank among the songs of the order of service, from 1. */
  position: number
  title: string
  /** File to write; absent when `problem` is set. */
  file?: { name: string; text: string }
  /** `unlinked`: not in the song library; `no-lyrics`: in the library, without lyrics. */
  problem?: 'unlinked' | 'no-lyrics'
}

/**
 * Songs of a plan in order. A song sung twice appears twice. A song without a file keeps its
 * number, so the files always carry the song's rank in the order of service. Undefined when the
 * lyrics of one of them were not received: never a list that looks complete and is not.
 */
export function planSongs(plan: Pick<Plan, 'items'>, songs: Song[], lyrics: SongLyrics[]): PlanSong[] | undefined {
  const byId = new Map(songs.map((s) => [s.id, s]))
  const lyricsById = new Map(lyrics.map((l) => [l.id, l]))
  const items = plan.items.filter((it) => it.kind === 'song')
  if (items.some((it) => it.songId && byId.has(it.songId) && !lyricsById.has(it.songId))) return undefined
  const width = Math.max(2, String(items.length).length)
  return items.map((it, i) => {
    const position = i + 1
    const song = it.songId ? byId.get(it.songId) : undefined
    const sections = lyricsById.get(it.songId ?? '')?.sections ?? []
    if (!song) return { position, title: it.title, problem: 'unlinked' }
    if (!sections.some(hasText)) return { position, title: song.title, problem: 'no-lyrics' }
    return {
      position,
      title: song.title,
      file: { name: `${String(position).padStart(width, '0')} - ${safeFileTitle(song.title)}.txt`, text: songToText({ sections }) + '\n' },
    }
  })
}

/** "paroles-2026-12-27-culte-de-noël.zip", with the day of the service at the church. */
export const planZipName = (plan: Pick<Plan, 'title' | 'date'>, timeZone: string) =>
  `paroles-${dayFormatter(timeZone)(plan.date)}-${lyricsFileName([...plan.title].slice(0, MAX_NAME).join('')).replace(/\.txt$/, '.zip')}`
