/** A day of the calendar written YYYY-MM-DD. False for 2027-02-30, and for years outside 1900 to 8999, always a typing mistake. */
export const isRealDay = (d: string) => d >= '1900' && d < '9000' && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d

/** Full years on `today`. Both dates are YYYY-MM-DD; someone born on 29 February turns a year older on 1 March. */
export function ageOn(today: string, birthdate: string): number {
  return Number(today.slice(0, 4)) - Number(birthdate.slice(0, 4)) - (today.slice(5) < birthdate.slice(5) ? 1 : 0)
}

/** The day `n` days after this one, both YYYY-MM-DD. */
export function addDays(day: string, n: number): string {
  const date = new Date(day)
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}

/** Days from `from` to `to`, both YYYY-MM-DD; negative when `to` comes first. */
export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000
