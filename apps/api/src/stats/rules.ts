/**
 * Statistiques : des totaux sur les fiches et les comptages, jamais un nom ni un identifiant.
 * Règles pures, et seule source : le front ne fait que les afficher.
 */
import type { CommunityStats, MembershipStatus, StatsMonth } from '@rassemble/shared'
import { ageOn } from '../people/lists'
import { isInTeam } from '../services/rules'

/** Five years: beyond that, the monthly charts can no longer be read. */
export const MAX_MONTHS = 60

/** First age of each bracket; the last one has no end. */
const BRACKET_STARTS = [0, 12, 18, 30, 45, 60, 75]

/** Days are YYYY-MM-DD on the church's clock, both included. */
export interface StatsPeriod {
  from: string
  to: string
}

export interface StatsPerson {
  id: string
  status: MembershipStatus
  tags: string[]
  birthdate?: string
  joinedAt: string
}

export interface StatsSource {
  today: string
  people: StatsPerson[]
  teams: { tag: string; leaderId: string | null }[]
  /** Everyone who is in a group, in a household. */
  groupedIds: ReadonlySet<string>
  housedIds: ReadonlySet<string>
  /** One per headcount, on the day of its event or service. */
  headcounts: { day: string; total: number }[]
}

const monthOf = (day: string) => day.slice(0, 7)
const monthIndex = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1
const monthCount = ({ from, to }: StatsPeriod) => monthIndex(to) - monthIndex(from) + 1

/** Every month touched by the period, as YYYY-MM, oldest first. */
function monthsOf(period: StatsPeriod): string[] {
  const first = monthIndex(period.from)
  return Array.from({ length: monthCount(period) }, (_, i) => {
    const index = first + i
    return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`
  })
}

/** The period without the days to come: they would look like months where nothing happened. */
export const untilToday = ({ from, to }: StatsPeriod, today: string): StatsPeriod => ({ from, to: to > today ? today : to })

/** Why the figures cannot be worked out for this period, or null when they can. */
export function periodRefusal(period: StatsPeriod, today: string): string | null {
  if (period.from > period.to) return 'La date de fin ne peut pas être avant la date de début.'
  if (period.from > today) return 'La période commence dans le futur.'
  if (monthCount(untilToday(period, today)) > MAX_MONTHS) return `Choisissez une période de ${MAX_MONTHS} mois au plus.`
  return null
}

const inPeriod = (day: string, { from, to }: StatsPeriod) => from <= day && day <= to

/** A month without headcount has no attendance (null), which is not zero. */
function monthlyStats(period: StatsPeriod, { people, headcounts }: StatsSource): StatsMonth[] {
  let total = people.filter((p) => p.joinedAt < period.from).length
  return monthsOf(period).map((month) => {
    const arrivals = people.filter((p) => inPeriod(p.joinedAt, period) && monthOf(p.joinedAt) === month).length
    const counted = headcounts.filter((h) => inPeriod(h.day, period) && monthOf(h.day) === month)
    const attendance = counted.reduce((sum, h) => sum + h.total, 0)
    total += arrivals
    return {
      month,
      arrivals,
      people: total,
      headcounts: counted.length,
      attendance: counted.length ? attendance : null,
      averageAttendance: counted.length ? Math.round(attendance / counted.length) : null,
    }
  })
}

/** A birth date in the future is a typing error: counted as missing rather than as a newborn. */
function ageStats(people: StatsPerson[], today: string) {
  const ages = people.flatMap(({ birthdate }) => (birthdate && birthdate <= today ? [ageOn(today, birthdate)] : []))
  return {
    ages: BRACKET_STARTS.map((min, i) => {
      const next = BRACKET_STARTS.at(i + 1)
      return { min, ...(next !== undefined && { max: next - 1 }), count: ages.filter((age) => age >= min && (next === undefined || age < next)).length }
    }),
    withoutBirthdate: people.length - ages.length,
  }
}

/** Check `periodRefusal` first. Inactive people only count in `total`, `statuses` and the months. */
export function communityStats(asked: StatsPeriod, source: StatsSource): CommunityStats {
  const { today, people, teams, groupedIds, housedIds } = source
  const period = untilToday(asked, today)
  const withStatus = (status: MembershipStatus) => people.filter((p) => p.status === status).length
  const active = people.filter((p) => p.status !== 'inactif')
  return {
    ...period,
    total: people.length,
    statuses: { membre: withStatus('membre'), participant: withStatus('participant'), visiteur: withStatus('visiteur'), inactif: withStatus('inactif') },
    active: {
      total: active.length,
      ...ageStats(active, today),
      inGroup: active.filter((p) => groupedIds.has(p.id)).length,
      inTeam: active.filter((p) => teams.some((team) => isInTeam(p, team))).length,
      inHousehold: active.filter((p) => housedIds.has(p.id)).length,
    },
    months: monthlyStats(period, source),
  }
}
