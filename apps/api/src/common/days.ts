/** A day of the calendar written YYYY-MM-DD. False for 2027-02-30, and for years outside 1900 to 8999, always a typing mistake. */
export const isRealDay = (d: string) => d >= '1900' && d < '9000' && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d

/** Full years on `today`. Both dates are YYYY-MM-DD; someone born on 29 February turns a year older on 1 March. */
export function ageOn(today: string, birthdate: string): number {
  return Number(today.slice(0, 4)) - Number(birthdate.slice(0, 4)) - (today.slice(5) < birthdate.slice(5) ? 1 : 0)
}
