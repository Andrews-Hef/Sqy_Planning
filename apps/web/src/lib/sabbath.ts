import type { ServiceType } from '@rassemble/shared'
import { addDays, nextWeekday, todayIn } from './churchTime'
import { sunset, type Place } from './sunset'

const SATURDAY = 6

/** The main type of service, first of the list, is on Saturdays. A single Saturday evening elsewhere in the list is not enough. */
export const keepsSabbath = (types: Pick<ServiceType, 'category' | 'defaultWeekday'>[]) => types.find((t) => t.category === 'culte')?.defaultWeekday === SATURDAY

/** From the sunset on Friday to the one on Saturday: the sabbath under way, or the next one. */
export function sabbathAround(place: Place, timeZone: string, now = new Date()): { start: string; end: string } | undefined {
  const today = todayIn(timeZone, now)
  // Yesterday's next Saturday may be today.
  const saturday = nextWeekday(addDays(today, -1), SATURDAY)
  for (const day of [saturday, addDays(saturday, 7)]) {
    const start = sunset(addDays(day, -1), place)
    const end = sunset(day, place)
    if (!start || !end) return undefined
    if (Date.parse(end) > now.getTime()) return { start, end }
  }
}
