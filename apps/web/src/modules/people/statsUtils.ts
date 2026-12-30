import type { CommunityStats } from '@rassemble/shared'
import type { BarRow } from '../../components/charts/BarList'
import type { Column } from '../../components/charts/ColumnChart'
import { ALL_STATUSES, MEMBERSHIP_LABEL } from '../../components/ui/Badge'
import { toCsv } from '../../lib/csv'
import { dayFormatter } from '../../lib/churchTime'
import { formatMonth } from '../../lib/format'
import type { Period } from '../../lib/period'

/** This month and the eleven before it. */
export function lastTwelveMonths(timeZone: string, now = new Date()): Period {
  const to = dayFormatter(timeZone)(now.toISOString())
  const first = new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 12, 1))
  return { from: first.toISOString().slice(0, 10), to }
}

const row = (key: string, label: string, value: number, whole: number): BarRow => ({ key, label, value, share: whole ? value / whole : 0 })

export const statusRows = ({ statuses, total }: CommunityStats) => ALL_STATUSES.map((s) => row(s, MEMBERSHIP_LABEL[s], statuses[s], total))

const ageLabel = ({ min, max }: { min: number; max?: number }) => (max === undefined ? `${min} ans et plus` : `${min} à ${max} ans`)

/** The fiches without a birth date come last: the parts then add up to the whole. */
export const ageRows = ({ active }: CommunityStats) => [
  ...active.ages.map((a) => row(String(a.min), ageLabel(a), a.count, active.total)),
  row('unknown', 'Sans date de naissance', active.withoutBirthdate, active.total),
]

export const participationRows = ({ active }: CommunityStats) => [
  row('group', 'Dans un groupe', active.inGroup, active.total),
  row('team', 'Dans une équipe', active.inTeam, active.total),
  row('household', 'Dans un foyer', active.inHousehold, active.total),
]

/** "2026-01" → "01/26" */
const shortMonth = (month: string) => `${month.slice(5)}/${month.slice(2, 4)}`

export const peopleColumns = ({ months }: CommunityStats) =>
  months.map(
    (m): Column => ({
      key: m.month,
      label: shortMonth(m.month),
      title: formatMonth(m.month),
      value: m.people,
      details: [
        { label: 'Fiches', value: String(m.people) },
        { label: 'Arrivées', value: String(m.arrivals) },
      ],
    }),
  )

const counted = (n: number | null) => (n === null ? 'non compté' : String(n))

export const attendanceColumns = ({ months }: CommunityStats) =>
  months.map(
    (m): Column => ({
      key: m.month,
      label: shortMonth(m.month),
      title: formatMonth(m.month),
      value: m.attendance,
      details: [
        { label: 'Présences', value: counted(m.attendance) },
        { label: 'Comptages', value: String(m.headcounts) },
        { label: 'Moyenne', value: counted(m.averageAttendance) },
      ],
    }),
  )

/** One figure per line. A month without headcount has an empty attendance: it does not mean zero. */
export function statsCsv(stats: CommunityStats): string {
  const today = (section: string, rows: BarRow[]) => rows.map((r) => [section, 'Aujourd’hui', r.label, String(r.value)])
  const monthly = (section: string, label: string, valueOf: (m: CommunityStats['months'][number]) => number | null) =>
    stats.months.map((m) => [section, formatMonth(m.month), label, String(valueOf(m) ?? '')])
  return toCsv([
    ['Rubrique', 'Période', 'Mesure', 'Valeur'],
    ['Fiches', 'Aujourd’hui', 'Toutes les fiches', String(stats.total)],
    ['Fiches', 'Aujourd’hui', 'Fiches actives (sans les inactifs)', String(stats.active.total)],
    ...today('Statut', statusRows(stats)),
    ...today('Âge (fiches actives)', ageRows(stats)),
    ...today('Participation (fiches actives)', participationRows(stats)),
    ...monthly('Arrivées', 'Fiches arrivées dans le mois', (m) => m.arrivals),
    ...monthly('Arrivées', 'Fiches au total', (m) => m.people),
    ...monthly('Comptages', 'Nombre de comptages', (m) => m.headcounts),
    ...monthly('Comptages', 'Présences comptées', (m) => m.attendance),
    ...monthly('Comptages', 'Moyenne par comptage', (m) => m.averageAttendance),
  ])
}
