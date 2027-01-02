import type { DirectoryChoices, DirectoryPerson } from '@rassemble/shared'
import type { Prisma } from '../generated/prisma/client'

const ADULT = 18

/** Born on that day or before: an adult on `day` (YYYY-MM-DD). 29 February becomes 1 March. */
export const adultIfBornBy = (day: string) => new Date(Date.UTC(Number(day.slice(0, 4)) - ADULT, Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))))

export const isMinor = (birthdate: Date | null, day: string) => !!birthdate && birthdate > adultIfBornBy(day)

/** Same rule as `isMinor`: without a date of birth, an adult. */
export const adultWhere = (day: string) => ({ OR: [{ birthdate: null }, { birthdate: { lte: adultIfBornBy(day) } }] }) satisfies Prisma.PersonWhereInput

/** Checked at each reading: a date of birth or a departure noted later takes the person out. */
export const listedWhere = (day: string): Prisma.DirectoryEntryWhereInput => ({
  user: { person: { status: { not: 'inactif' }, ...adultWhere(day) } },
})

export const SHOWN_SELECT = { id: true, firstName: true, lastName: true, phone: true, email: true, city: true, birthdate: true } satisfies Prisma.PersonSelect

/** Only what the person chose to show. */
export const toDirectoryPerson = (p: Prisma.PersonGetPayload<{ select: typeof SHOWN_SELECT }>, chosen: DirectoryChoices): DirectoryPerson => ({
  id: p.id,
  firstName: p.firstName,
  lastName: p.lastName,
  phone: (chosen.showPhone && p.phone) || undefined,
  email: (chosen.showEmail && p.email) || undefined,
  city: (chosen.showCity && p.city) || undefined,
  birthday: (chosen.showBirthday && p.birthdate?.toISOString().slice(5, 10)) || undefined,
})
