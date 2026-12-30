import type { GroupMeeting } from '@rassemble/shared'
import { describe, expect, it, vi } from 'vitest'
import { answerLines, countsLabel, formatMeetingDay, lastDate, splitMeetings, withAnswer, withoutPerson } from './meetingUtils'

const meeting = (id: string, start: string, end: string) => ({ id, start, end }) as GroupMeeting

describe('meetingUtils', () => {
  it('accorde les totaux', () => {
    expect(countsLabel({ yes: 3, maybe: 1, no: 0 })).toBe('3 présents · 1 peut-être · 0 absent')
    expect(countsLabel({ yes: 1, maybe: 2, no: 2 })).toBe('1 présent · 2 peut-être · 2 absents')
  })

  it('ajoute l’année seulement si ce n’est pas l’année en cours', () => {
    const now = new Date('2026-12-21T12:00:00')
    vi.useFakeTimers({ now })
    expect(formatMeetingDay('2026-12-22', now)).toBe('Mardi 22 décembre')
    expect(formatMeetingDay('2027-01-05', now)).toBe('Mardi 5 janvier 2027')
    expect(formatMeetingDay('2027-09-07', now)).toBe('Mardi 7 septembre 2027')
    vi.useRealTimers()
  })

  it('calcule la dernière date d’une série', () => {
    expect(lastDate('2027-03-23', 1, 1)).toBe('2027-03-23')
    expect(lastDate('2027-03-23', 2, 3)).toBe('2027-04-20')
  })

  it('range les rencontres : à venir ou en cours, puis passées de la plus récente à la plus ancienne', () => {
    const list = [
      meeting('demain', '2026-12-22T18:00:00.000Z', '2026-12-22T20:00:00.000Z'),
      meeting('ancienne', '2026-12-01T18:00:00.000Z', '2026-12-01T20:00:00.000Z'),
      meeting('en-cours', '2026-12-21T11:00:00.000Z', '2026-12-21T13:00:00.000Z'),
      meeting('hier', '2026-12-20T18:00:00.000Z', '2026-12-20T20:00:00.000Z'),
    ]
    const { upcoming, past } = splitMeetings(list, new Date('2026-12-21T12:00:00Z'))
    expect(upcoming.map((m) => m.id)).toEqual(['en-cours', 'demain'])
    expect(past.map((m) => m.id)).toEqual(['hier', 'ancienne'])
  })

  const answered: GroupMeeting = {
    ...meeting('m', '2026-12-22T18:00:00.000Z', '2026-12-22T20:00:00.000Z'),
    counts: { yes: 1, maybe: 0, no: 1 },
    myAnswer: 'yes',
    responses: [
      { personId: 'moi', answer: 'yes' },
      { personId: 'paul', answer: 'no' },
    ],
  }

  it('change ma réponse sans compter deux fois', () => {
    const next = withAnswer(answered, 'moi', 'no')
    expect(next).toMatchObject({ counts: { yes: 0, maybe: 0, no: 2 }, myAnswer: 'no' })
    expect(next.responses).toEqual([
      { personId: 'paul', answer: 'no' },
      { personId: 'moi', answer: 'no' },
    ])
  })

  it('compte une première réponse sans inventer les noms pour un simple membre', () => {
    const next = withAnswer({ ...answered, myAnswer: undefined, responses: undefined }, 'moi', 'maybe')
    expect(next.counts).toEqual({ yes: 1, maybe: 1, no: 1 })
    expect(next.responses).toBeUndefined()
  })

  it('retire la réponse d’une personne supprimée', () => {
    expect(withoutPerson(answered, 'paul')).toMatchObject({ counts: { yes: 1, maybe: 0, no: 0 }, responses: [{ personId: 'moi', answer: 'yes' }] })
    expect(withoutPerson(answered, 'autre')).toBe(answered)
  })

  it('liste les noms par réponse, et les sans-réponse seulement avant la fin', () => {
    const members = ['moi', 'paul', 'lea']
    expect(answerLines(answered, members, new Date('2026-12-21T12:00:00Z'))).toEqual([
      { label: 'Présent', ids: ['moi'] },
      { label: 'Absent', ids: ['paul'] },
      { label: 'Sans réponse', ids: ['lea'] },
    ])
    expect(answerLines(answered, members, new Date('2026-12-23T12:00:00Z')).map((l) => l.label)).toEqual(['Présent', 'Absent'])
  })
})
