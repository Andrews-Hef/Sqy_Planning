/** Days are YYYY-MM-DD in the church's time zone, both included. */
export interface Period {
  from: string
  to: string
}

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

export function periodError({ from, to }: Period): string | undefined {
  if (!isDay(from) || !isDay(to)) return 'Choisissez une date de début et une date de fin.'
  if (from > to) return 'La date de fin ne peut pas être avant la date de début.'
}
