import type { Person, Registration } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { registrationsCsv } from './registrationsCsv'

const person = { id: 'p1', lastName: 'Essai', firstName: 'Ana', email: 'ana@exemple.fr', phone: '' } as Person
const signUp = (answer: string): Registration => ({ id: 'r1', eventId: 'e1', personId: 'p1', seats: 2, answer, status: 'confirmed', createdAt: '2026-12-01T10:00:00.000Z' })

describe('export des inscriptions', () => {
  it('neutralise une formule écrite dans la réponse d’un membre', () => {
    const csv = registrationsCsv([signUp('=HYPERLINK("http://exemple.invalid")')], new Map([['p1', person]]), '=Question')
    expect(csv).toContain(`"'=HYPERLINK(""http://exemple.invalid"")"`)
    expect(csv).toContain(`"'=Question"`)
    expect(csv).toContain('"Essai";"Ana";"ana@exemple.fr";"";"2";"Confirmé"')
    expect(csv).toContain('"01/12/2026 11:00:00"')
  })

  it('garde une ligne quand la fiche a disparu', () => {
    expect(registrationsCsv([signUp('Oui')], new Map()).split('\r\n')[1]).toMatch(/^"";"";"";"";"2";"Confirmé";"Oui"/)
  })
})
