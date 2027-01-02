import type { Plan, Song } from '@rassemble/shared'
import { toCsv } from '../../lib/csv'
import { dayFormatter } from '../../lib/churchTime'
import { isUpcoming, normalize } from '../../lib/format'
import type { Period } from '../../lib/period'
import { songUsage, usageBy, type Usage } from './songUsage'

/** A past celebration where the song was scheduled, `count` times in its order of service. */
export interface ReportDate {
  planId: string
  day: string
  count: number
}

/** Never holds lyrics or chord charts. One entry of `dates` per celebration, oldest first. */
export interface ReportRow {
  id: string
  title: string
  author: string
  ccli: string
  dates: ReportDate[]
}

export interface SongReport {
  withCcli: ReportRow[]
  withoutCcli: ReportRow[]
  /** "Song" items that point to no song of the library, grouped by title. */
  unlinked: ReportRow[]
}

/** The current year. */
export function defaultPeriod(timeZone: string, now = new Date()): Period {
  const year = dayFormatter(timeZone)(now.toISOString()).slice(0, 4)
  return { from: `${year}-01-01`, to: `${year}-12-31` }
}

const mostUsedFirst = (a: ReportRow, b: ReportRow) => b.dates.length - a.dates.length || a.title.localeCompare(b.title, 'fr')

/** Past celebrations of the period only. A song counts once per celebration, even when it is there several times. */
export function buildSongReport(allPlans: Plan[], songs: Song[], period: Period, timeZone: string): SongReport {
  const dayOf = dayFormatter(timeZone)
  const plans = allPlans.filter((p) => {
    const day = dayOf(p.date)
    return !isUpcoming(p.date) && period.from <= day && day <= period.to
  })
  const toDates = (uses: Usage[]) => uses.map(({ plan, count }) => ({ planId: plan.id, day: dayOf(plan.date), count })).reverse()

  const usage = songUsage(plans)
  const used = songs
    .filter((song) => usage.has(song.id))
    .map(({ id, title, author, ccli }): ReportRow => ({ id, title, author, ccli: ccli.trim(), dates: toDates(usage.get(id) ?? []) }))
    .sort(mostUsedFirst)

  const inLibrary = new Set(songs.map((s) => s.id))
  const titles = new Map<string, string>()
  const unlinked = usageBy(plans, (it) => {
    if (it.kind !== 'song' || (it.songId && inLibrary.has(it.songId))) return undefined
    // « Chant de repentance » names the moment: the song itself is in its content.
    const title = (it.role && it.description?.split('\n')[0].trim()) || it.title.trim() || 'Sans titre'
    const key = normalize(title)
    if (!titles.has(key)) titles.set(key, title)
    return key
  })

  return {
    withCcli: used.filter((r) => r.ccli),
    withoutCcli: used.filter((r) => !r.ccli),
    unlinked: [...unlinked].map(([id, uses]) => ({ id, title: titles.get(id) ?? id, author: '', ccli: '', dates: toDates(uses) })).sort(mostUsedFirst),
  }
}

/** "2026-01-04" → "04/01/2026" */
const frenchDay = (day: string) => day.split('-').reverse().join('/')

export function songReportCsv({ withCcli, withoutCcli, unlinked }: SongReport): string {
  const lines = (rows: ReportRow[], remark: string) =>
    rows.map((r) => [
      r.title,
      r.author,
      r.ccli,
      String(r.dates.length),
      r.dates.map((d) => frenchDay(d.day) + (d.count > 1 ? ` (${d.count} fois dans le déroulé)` : '')).join(', '),
      remark,
    ])
  return toCsv([
    ['Titre', 'Auteur', 'Numéro CCLI', 'Nombre de cultes', 'Dates', 'Remarque'],
    ...lines(withCcli, ''),
    ...lines(withoutCcli, 'Sans numéro CCLI'),
    ...lines(unlinked, 'Non relié à la bibliothèque'),
  ])
}
