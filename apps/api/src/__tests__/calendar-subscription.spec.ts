import { NotFoundException } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { hashToken } from '../auth/tokens'
import { escapeText, foldLine, icalDate, toIcal, type IcalEvent } from '../calendar/ical'
import { SubscriptionController, SubscriptionService } from '../calendar/subscription.controller'
import { IS_PUBLIC, ROLES } from '../auth/decorators'
import type { PrismaService } from '../prisma/prisma.service'

const NOW = new Date('2026-12-21T12:00:00Z')
/** Reads folded lines back, as a calendar app does. */
const unfold = (ics: string) => ics.replace(/\r\n /g, '')

const event = (over: Partial<IcalEvent> = {}): IcalEvent => ({ uid: 'e1@rassemble', start: new Date('2026-12-24T18:00:00Z'), durationMin: 60, summary: 'Veillée', status: 'CONFIRMED', ...over })

describe('iCalendar (RFC 5545)', () => {
  it('échappe virgules, points-virgules, barres et retours à la ligne, garde les accents', () => {
    expect(escapeText('Noël, à l’église ; salle A\\B')).toBe('Noël\\, à l’église \\; salle A\\\\B')
    expect(escapeText('un\r\ndeux\ntrois\rquatre')).toBe('un\\ndeux\\ntrois\\nquatre')
    expect(escapeText('a\u0000b\u0007c')).toBe('abc')
  })

  it('un titre ne peut pas ajouter une ligne au calendrier', () => {
    const ics = toIcal('Test', [event({ summary: 'Piège\r\nEND:VEVENT\r\nBEGIN:VEVENT' })], NOW)
    expect(ics.match(/^BEGIN:VEVENT\r$/gm)).toHaveLength(1)
  })

  it('coupe à 75 octets sans casser un caractère', () => {
    const line = `SUMMARY:${'é'.repeat(60)}${'🎶'.repeat(30)}${'a'.repeat(100)}`
    const folded = foldLine(line)
    const parts = folded.split('\r\n')
    expect(parts.length).toBeGreaterThan(3)
    for (const p of parts) expect(Buffer.byteLength(p)).toBeLessThanOrEqual(75)
    for (const p of parts.slice(1)) expect(p.startsWith(' ')).toBe(true)
    expect(folded).not.toContain('\uFFFD')
    expect(unfold(folded)).toBe(line)
    expect(foldLine('x'.repeat(75))).toBe('x'.repeat(75))
    expect(foldLine('x'.repeat(76))).toBe(`${'x'.repeat(75)}\r\n x`)
  })

  it('termine toutes les lignes par CRLF', () => {
    const ics = toIcal('Église', [event({ description: 'a\nb' })], NOW)
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
  })

  it('garde 10 h à Paris avant et après chaque changement d’heure', () => {
    const paris = (stamp: string) => {
      const iso = stamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z')
      return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
    }
    // Clocks change on 28 March and 31 October 2027.
    const sundays = [
      ['2027-03-21T10:00:00+01:00', '20270321T090000Z'],
      ['2027-03-28T10:00:00+02:00', '20270328T080000Z'],
      ['2027-10-24T10:00:00+02:00', '20271024T080000Z'],
      ['2027-10-31T10:00:00+01:00', '20271031T090000Z'],
    ]
    for (const [local, utc] of sundays) {
      expect(icalDate(new Date(local))).toBe(utc)
      expect(paris(utc)).toBe('10:00')
    }
  })

  it('la durée reste juste pendant la nuit du changement d’heure', () => {
    // 27 March 23:00 (UTC+1), 6 hours long: ends at 06:00 local time (UTC+2), not 05:00.
    const ics = toIcal('Nuit', [event({ start: new Date('2027-03-27T23:00:00+01:00'), durationMin: 360 })], NOW)
    expect(ics).toContain('DTSTART:20270327T220000Z\r\nDTEND:20270328T040000Z\r\n')
  })

  it('n’écrit pas de fin pour une durée nulle', () => {
    expect(toIcal('Test', [event({ durationMin: 0 })], NOW)).not.toContain('DTEND')
  })
})

const sophie: AuthUser = { id: 'u1', email: 's@exemple.fr', role: 'member', personId: 'p1' }
const thomas: AuthUser = { id: 'u2', email: 't@exemple.fr', role: 'member', personId: 'p2' }

/** Just enough of Prisma, applying the filters the service relies on. */
class FakeDb {
  users = [sophie, thomas]
  subscriptions: { userId: string; tokenHash: string; createdAt: Date }[] = []
  assignments = [
    { id: 'a1', personId: 'p1', position: 'Chant, chœur', status: 'confirmed', team: { name: 'Louange' }, plan: { title: 'Culte de Noël', date: new Date('2026-12-25T09:30:00Z'), items: [{ durationMin: 50 }, { durationMin: 25 }] } },
    { id: 'a2', personId: 'p1', position: 'Accueil', status: 'pending', team: { name: 'Accueil' }, plan: { title: 'Culte', date: new Date('2027-01-03T09:00:00Z'), items: [] } },
    { id: 'a3', personId: 'p1', position: 'Son', status: 'declined', team: { name: 'Technique' }, plan: { title: 'Refusé', date: new Date('2027-01-10T09:00:00Z'), items: [] } },
    { id: 'a4', personId: 'p2', position: 'Piano', status: 'confirmed', team: { name: 'Louange' }, plan: { title: 'Autre personne', date: new Date('2027-01-10T09:00:00Z'), items: [] } },
    { id: 'a5', personId: 'p1', position: 'Chant', status: 'confirmed', team: { name: 'Louange' }, plan: { title: 'Trop ancien', date: new Date('2026-06-07T08:00:00Z'), items: [] } },
  ]
  /** Column selections asked for, to check what may leave the database. */
  selects: unknown[] = []

  organization = { findUnique: async () => ({ name: 'Église de démonstration' }) }
  calendarSubscription = {
    findUnique: async ({ where }: { where: { userId?: string; tokenHash?: string } }) => {
      const row = this.subscriptions.find((s) => (where.userId ? s.userId === where.userId : s.tokenHash === where.tokenHash))
      return row ? { ...row, user: { personId: this.users.find((u) => u.id === row.userId)!.personId } } : null
    },
    upsert: async ({ where, create, update }: { where: { userId: string }; create: FakeDb['subscriptions'][0]; update: Partial<FakeDb['subscriptions'][0]> }) => {
      const row = this.subscriptions.find((s) => s.userId === where.userId)
      if (row) Object.assign(row, update)
      else this.subscriptions.push(create)
    },
    deleteMany: async ({ where }: { where: { userId: string } }) => {
      const before = this.subscriptions.length
      this.subscriptions = this.subscriptions.filter((s) => s.userId !== where.userId)
      return { count: before - this.subscriptions.length }
    },
  }
  $transaction = <T>(fn: (tx: this) => Promise<T>) => fn(this)
  assignment = {
    findMany: async ({ where, select }: { where: { personId: string; status: { not: string }; plan: { date: { gte: Date } } }; select: unknown }) => {
      this.selects.push(select)
      return this.assignments.filter((a) => a.personId === where.personId && a.status !== where.status.not && a.plan.date >= where.plan.date.gte)
    },
  }
  calendarEvent = {
    findMany: async ({ select }: { select: unknown }) => {
      this.selects.push(select)
      return [{ id: 'e1', title: 'Repas; partage', start: new Date('2026-12-31T19:00:00Z'), durationMin: 180, location: 'Grande salle' }]
    },
  }

  /** What the database cascade does when an admin removes the access. */
  removeUser(id: string) {
    this.users = this.users.filter((u) => u.id !== id)
    this.subscriptions = this.subscriptions.filter((s) => s.userId !== id)
  }
}

describe('SubscriptionService', () => {
  let db: FakeDb
  let service: SubscriptionService
  const read = async (token: string) => unfold(await service.feed(`${token}.ics`, NOW))

  beforeEach(() => {
    db = new FakeDb()
    service = new SubscriptionService(db as unknown as PrismaService)
  })

  it('crée un jeton de 32 octets et ne garde que son hash ; l’état ne le redonne jamais', async () => {
    expect(await service.status(sophie)).toEqual({ active: false })
    const { token, createdAt } = await service.renew(sophie)
    expect(Buffer.from(token, 'base64url')).toHaveLength(32)
    expect(db.subscriptions[0].tokenHash).toBe(hashToken(token))
    expect(JSON.stringify(db.subscriptions)).not.toContain(token)
    expect(await service.status(sophie)).toEqual({ active: true, createdAt })
  })

  it('contient ses services non refusés et les événements, et rien de quelqu’un d’autre', async () => {
    const ics = await read((await service.renew(sophie)).token)
    expect(ics).toContain('SUMMARY:Chant\\, chœur (Culte de Noël)\r\n')
    expect(ics).toContain('DTSTART:20261225T093000Z\r\nDTEND:20261225T104500Z\r\n')
    expect(ics).toContain('SUMMARY:À confirmer : Accueil (Culte)\r\n')
    expect(ics).toContain('STATUS:TENTATIVE')
    expect(ics).toContain('SUMMARY:Repas\\; partage\r\nLOCATION:Grande salle\r\n')
    expect(ics).not.toMatch(/Refusé|Autre personne|Piano|Trop ancien/)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3)
  })

  it('ne lit ni notes, ni descriptions, ni personnes', async () => {
    await read((await service.renew(sophie)).token)
    expect(JSON.stringify(db.selects)).not.toMatch(/person|description|notes|email|phone/i)
  })

  it('garde les mêmes identifiants d’une lecture à l’autre', async () => {
    const { token } = await service.renew(sophie)
    const uids = async () => (await read(token)).match(/^UID:.*$/gm)
    expect(await uids()).toEqual(await uids())
    expect(new Set(await uids()).size).toBe(3)
  })

  it('renouveler annule l’ancienne adresse', async () => {
    const old = await service.renew(sophie)
    const next = await service.renew(sophie)
    expect(next.token).not.toBe(old.token)
    await expect(read(old.token)).rejects.toThrow(NotFoundException)
    expect(await read(next.token)).toContain('Culte de Noël')
  })

  it('supprimer ne touche que son propre abonnement', async () => {
    const mine = await service.renew(sophie)
    const other = await service.renew(thomas)
    await service.remove(sophie)
    await expect(read(mine.token)).rejects.toThrow(NotFoundException)
    expect(await read(other.token)).toContain('Autre personne')
  })

  it('un compte retiré n’a plus de calendrier', async () => {
    const { token } = await service.renew(sophie)
    db.removeUser(sophie.id)
    await expect(read(token)).rejects.toThrow(NotFoundException)
  })

  it('répond la même erreur pour un jeton inconnu, renouvelé ou mal formé', async () => {
    const old = await service.renew(sophie)
    await service.renew(sophie)
    const answers = []
    for (const file of [`${old.token}.ics`, `${'A'.repeat(43)}.ics`, old.token, 'x.ics', '', `${old.token}.ics\n`, `${db.subscriptions[0].tokenHash}.ics`]) {
      answers.push(await service.feed(file, NOW).then(() => 'servi', (e: NotFoundException) => JSON.stringify(e.getResponse())))
    }
    expect(new Set(answers).size).toBe(1)
    expect(answers[0]).toContain('Calendrier introuvable')
  })
})

describe('droits des routes', () => {
  const { status, renew, remove, feed } = SubscriptionController.prototype

  it('seule la lecture par adresse secrète est publique', () => {
    expect(Reflect.getMetadata(IS_PUBLIC, feed)).toBe(true)
    for (const route of [status, renew, remove]) expect(Reflect.getMetadata(IS_PUBLIC, route)).toBeUndefined()
    expect(Reflect.getMetadata(IS_PUBLIC, SubscriptionController)).toBeUndefined()
  })

  it('un membre y a accès comme un admin', () => {
    for (const target of [SubscriptionController, status, renew, remove]) expect(Reflect.getMetadata(ROLES, target)).toBeUndefined()
  })
})
