import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { describe, expect, it } from 'vitest'
import { CreateEventDto } from '../calendar/calendar.controller'
import { CreateRegistrationDto } from '../calendar/registrations.controller'
import { CreateResourceDto } from '../calendar/resources.controller'
import { bookingConflicts, eventFields, formatSlot, initialStatus, overlaps, toPromote, type ResourceInfo } from '../calendar/rules'

const at = (hh: number, mm = 0) => new Date(Date.UTC(2027, 0, 9, hh, mm))

describe('formatSlot', () => {
  it('écrit « 1er » le premier jour du mois, au fuseau de l’église', () => {
    expect(formatSlot(new Date('2026-12-31T23:30:00Z'), 60)).toBe('ven. 1er janv., 00:30–01:30')
    expect(formatSlot(new Date('2026-12-21T18:30:00Z'), 150)).toBe('lun. 21 déc., 19:30–22:00')
  })
})

describe('overlaps', () => {
  it('détecte un chevauchement, pas deux créneaux qui se suivent', () => {
    expect(overlaps({ start: at(19), durationMin: 120 }, { start: at(20), durationMin: 60 })).toBe(true)
    expect(overlaps({ start: at(19), durationMin: 60 }, { start: at(20), durationMin: 60 })).toBe(false)
  })

  it('compte un événement sans durée comme occupant sa première minute', () => {
    expect(overlaps({ start: at(19), durationMin: 0 }, { start: at(18), durationMin: 90 })).toBe(true)
  })
})

describe('bookingConflicts', () => {
  const resources: ResourceInfo[] = [
    { id: 'salle', name: 'Salle 2', kind: 'room', quantity: 1 },
    { id: 'tables', name: 'Tables', kind: 'equipment', quantity: 20 },
  ]
  const slot = { start: at(19), durationMin: 120 }

  it('refuse une salle déjà prise sur le créneau', () => {
    const others = [{ resourceId: 'salle', quantity: 1, title: 'Soirée jeunes', start: at(20), durationMin: 60 }]
    const problems = bookingConflicts(slot, [{ resourceId: 'salle', quantity: 1 }], resources, others)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('« Salle 2 » est déjà réservée pour « Soirée jeunes »')
  })

  it('accepte la même salle juste après', () => {
    const others = [{ resourceId: 'salle', quantity: 1, title: 'Avant', start: at(17), durationMin: 120 }]
    expect(bookingConflicts(slot, [{ resourceId: 'salle', quantity: 1 }], resources, others)).toEqual([])
  })

  it('additionne le matériel pris par les événements qui se chevauchent', () => {
    const others = [{ resourceId: 'tables', quantity: 15, title: 'Repas', start: at(18), durationMin: 180 }]
    expect(bookingConflicts(slot, [{ resourceId: 'tables', quantity: 5 }], resources, others)).toEqual([])
    expect(bookingConflicts(slot, [{ resourceId: 'tables', quantity: 6 }], resources, others)[0]).toContain('Il ne reste que 5 « Tables »')
  })

  it('refuse plus de matériel qu’il n’en existe', () => {
    expect(bookingConflicts(slot, [{ resourceId: 'tables', quantity: 21 }], resources, [])[0]).toContain('Il n’y a que 20 « Tables »')
  })
})

describe('liste d’attente', () => {
  it('confirme tout le monde sans limite de places', () => {
    expect(initialStatus(null, 500, 0, 4)).toBe('confirmed')
  })

  it('met en attente quand les places manquent ou que d’autres attendent déjà', () => {
    expect(initialStatus(10, 8, 0, 2)).toBe('confirmed')
    expect(initialStatus(10, 8, 0, 3)).toBe('waitlist')
    expect(initialStatus(10, 2, 1, 1)).toBe('waitlist')
  })

  it('confirme dans l’ordre d’arrivée sans laisser doubler', () => {
    const waiting = [
      { id: 'a', seats: 1 },
      { id: 'b', seats: 3 },
      { id: 'c', seats: 1 },
    ]
    expect(toPromote(10, 8, waiting)).toEqual(['a'])
    expect(toPromote(10, 5, waiting)).toEqual(['a', 'b', 'c'])
    expect(toPromote(null, 100, waiting)).toEqual(['a', 'b', 'c'])
  })
})

async function errors<T extends object>(cls: new () => T, body: object) {
  const dto = plainToInstance(cls, body)
  return { dto, props: (await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property) }
}

describe('DTO', () => {
  const event = { title: ' Repas ', category: 'communaute', start: '2027-01-09T11:30:00.000Z', durationMin: 120, checkInEnabled: false }

  it('accepte un événement avec réservations et inscriptions', async () => {
    const r = await errors(CreateEventDto, {
      ...event,
      bookings: [{ resourceId: 'res-cafeteria', quantity: 1 }],
      registration: { capacity: 60, deadline: '2027-01-05', maxPerSignup: 6, question: ' Plat ? ' },
    })
    expect(r.props).toEqual([])
    expect(r.dto.title).toBe('Repas')
    expect(r.dto.registration?.question).toBe('Plat ?')
  })

  it('accepte de fermer les inscriptions (null) et refuse des réglages invalides', async () => {
    expect((await errors(CreateEventDto, { ...event, registration: null })).props).toEqual([])
    expect((await errors(CreateEventDto, { ...event, registration: { capacity: 0, maxPerSignup: 1, question: '' } })).props).toEqual(['registration'])
    expect((await errors(CreateEventDto, { ...event, bookings: [{ resourceId: 'x', quantity: 0 }] })).props).toEqual(['bookings'])
  })

  it('valide une salle et une inscription', async () => {
    expect((await errors(CreateResourceDto, { name: '  ', kind: 'room' })).props).toEqual(['name'])
    expect((await errors(CreateResourceDto, { name: 'Tables', kind: 'equipment', quantity: 20 })).props).toEqual([])
    expect((await errors(CreateRegistrationDto, { seats: 0 })).props).toEqual(['seats'])
    expect((await errors(CreateRegistrationDto, { seats: 2, answer: ' Végétarien ' })).dto.answer).toBe('Végétarien')
  })
})

describe('eventFields : ce qui se compare entre deux saisies', () => {
  it('ni l’ordre des salles, ni les places déjà prises', () => {
    const [a, b] = [{ resourceId: 'a', quantity: 1 }, { resourceId: 'b', quantity: 2 }]
    expect(eventFields({ bookings: [b, a] })).toEqual({ bookings: [a, b] })
    expect(eventFields({ registration: { maxPerSignup: 1, question: '', confirmedSeats: 4, waitlistSeats: 1 } })).toEqual({ registration: { capacity: null, deadline: null, maxPerSignup: 1, question: '' } })
  })

  it('ne rajoute pas un champ absent, garde la fermeture des inscriptions et supporte une valeur mal formée', () => {
    expect(eventFields({ title: 'x' })).toEqual({ title: 'x' })
    expect(eventFields({ registration: null })).toEqual({ registration: null })
    expect(eventFields({ bookings: [null, 3] })).toEqual({ bookings: [null, 3] })
  })
})
