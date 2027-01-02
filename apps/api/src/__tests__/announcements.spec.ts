import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { beforeEach, describe, expect, it } from 'vitest'
import { AnnouncementsService, CreateAnnouncementDto, ReviewAnnouncementDto, UpdateAnnouncementDto } from '../announcements/announcements.controller'
import { announcementsWhere, changesForMembers, isOver, isShownOn } from '../announcements/rules'
import { today } from '../calendar/rules'
import { toAnnouncementFor } from '../common/mappers'
import type * as db from '../generated/prisma/client'
import type { PrismaService } from '../prisma/prisma.service'
import { creationTable } from './creations'

const admin: AuthUser = { id: 'u-admin', email: 'a@exemple.fr', role: 'admin', personId: 'p-admin' }
const sophie: AuthUser = { id: 'u1', email: 's@exemple.fr', role: 'member', personId: 'p1' }
const thomas: AuthUser = { id: 'u2', email: 't@exemple.fr', role: 'member', personId: 'p2' }

const valid = {
  title: 'Repas partagé',
  body: 'Chacun apporte un plat.',
  startDate: '2099-01-01',
  endDate: '2099-01-10',
  contact: 'Chloé, à l’accueil',
  channels: ['portail'],
}

async function check<T extends object>(cls: new () => T, body: object) {
  const dto = plainToInstance(cls, body)
  const errs = await validate(dto, { whitelist: true, forbidNonWhitelisted: true })
  return { dto, errors: errs.map((e) => e.property) }
}

describe('today (APP_TIME_ZONE = Europe/Paris)', () => {
  it('passe au jour suivant à minuit heure de Paris, pas à minuit UTC', () => {
    expect(today(new Date('2026-12-21T22:59:00Z'))).toBe('2026-12-21')
    expect(today(new Date('2026-12-21T23:00:00Z'))).toBe('2026-12-22')
  })
})

describe('isShownOn', () => {
  const a = { status: 'accepted', channels: ['portail'], startDate: '2026-12-20', endDate: '2026-12-24' }

  it('affiche le premier et le dernier jour de diffusion', () => {
    expect(isShownOn(a, '2026-12-20')).toBe(true)
    expect(isShownOn(a, '2026-12-24')).toBe(true)
  })

  it('n’affiche ni la veille ni le lendemain', () => {
    expect(isShownOn(a, '2026-12-19')).toBe(false)
    expect(isShownOn(a, '2026-12-25')).toBe(false)
  })

  it('n’affiche que les annonces acceptées prévues pour le portail', () => {
    expect(isShownOn({ ...a, status: 'pending' }, '2026-12-21')).toBe(false)
    expect(isShownOn({ ...a, status: 'rejected' }, '2026-12-21')).toBe(false)
    expect(isShownOn({ ...a, channels: ['culte', 'site'] }, '2026-12-21')).toBe(false)
  })

  it('une annonce d’un seul jour est affichée ce jour-là', () => {
    expect(isShownOn({ ...a, startDate: '2026-12-21', endDate: '2026-12-21' }, '2026-12-21')).toBe(true)
  })
})

describe('announcementsWhere (ce que /bootstrap charge)', () => {
  it('donne à un admin les demandes à traiter, les récentes et les siennes', () => {
    expect(announcementsWhere(admin, '2026-12-21', '2026-11-01')).toEqual({
      OR: [{ status: 'pending' }, { endDate: { gte: new Date('2026-11-01') } }, { authorId: admin.personId }],
    })
  })

  it('limite un membre à ses demandes et aux annonces du portail en cours ou à venir, bornes comprises', () => {
    const d = new Date('2026-12-21')
    expect(announcementsWhere(sophie, '2026-12-21', '2026-11-01')).toEqual({
      OR: [{ authorId: 'p1' }, { status: 'accepted', channels: { has: 'portail' }, OR: [{ endDate: { gte: d } }, { eventDate: { gte: d } }] }],
    })
  })
})

describe('mises à jour', () => {
  const read = toAnnouncementFor(admin)

  it('signale ce que les membres lisent, pas un réglage de diffusion', () => {
    const before = read(row())
    for (const change of [{ title: 'Autre' }, { eventDate: new Date('2026-12-23') }, { location: 'Salle 2' }]) expect(changesForMembers(before, read(row(change)))).toBe(true)
    for (const change of [{}, { endDate: new Date('2026-12-30') }, { channels: ['portail' as const, 'site' as const] }]) expect(changesForMembers(before, read(row(change)))).toBe(false)
  })

  it('une annonce est finie après sa diffusion et son événement', () => {
    expect(isOver({ endDate: '2026-12-24' }, '2026-12-24')).toBe(false)
    expect(isOver({ endDate: '2026-12-24' }, '2026-12-25')).toBe(true)
    expect(isOver({ endDate: '2026-12-24', eventDate: '2026-12-25' }, '2026-12-25')).toBe(false)
  })

  it('les dates de publication et de modification ne valent que pour une annonce acceptée', () => {
    const dates = { reviewedAt: new Date('2026-12-02T10:00:00Z'), changedAt: new Date('2026-12-03T10:00:00Z') }
    expect(toAnnouncementFor(sophie)(row(dates))).toMatchObject({ publishedAt: '2026-12-02T10:00:00.000Z', changedAt: '2026-12-03T10:00:00.000Z' })
    const refused = read(row({ ...dates, status: 'rejected' }))
    expect([refused.publishedAt, refused.changedAt]).toEqual([undefined, undefined])
  })
})

const row = (over: Partial<db.Announcement> = {}): db.Announcement => ({
  id: 'a1',
  kind: 'information',
  eventId: null,
  title: 'Titre',
  body: 'Texte',
  startDate: new Date('2026-12-20'),
  endDate: new Date('2026-12-24'),
  contact: 'Contact',
  eventDate: null,
  eventTime: null,
  location: '',
  audience: '',
  link: '',
  channels: ['portail'],
  status: 'accepted',
  rejectionReason: '',
  authorId: 'p2',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  reviewedAt: null,
  changedAt: null, notifiedAt: null,
  ...over,
})

describe('toAnnouncementFor', () => {
  it('cache l’auteur, la date de demande et le motif aux autres membres', () => {
    const a = toAnnouncementFor(sophie)(row({ rejectionReason: 'interne' }))
    expect(a.authorId).toBeUndefined()
    expect(a.createdAt).toBeUndefined()
    expect(a.rejectionReason).toBeUndefined()
    expect(a.title).toBe('Titre')
  })

  it('montre tout à l’auteur (dont son motif de refus) et aux admins', () => {
    const mine = row({ authorId: 'p1', status: 'rejected', rejectionReason: 'Déjà prévu' })
    expect(toAnnouncementFor(sophie)(mine)).toMatchObject({ authorId: 'p1', rejectionReason: 'Déjà prévu' })
    expect(toAnnouncementFor(admin)(mine)).toMatchObject({ authorId: 'p1', rejectionReason: 'Déjà prévu' })
  })
})

describe('CreateAnnouncementDto', () => {
  it('accepte une demande complète et retire les espaces', async () => {
    const r = await check(CreateAnnouncementDto, { ...valid, title: '  Repas  ', link: 'https://exemple.fr/repas', eventDate: '2099-01-11', eventTime: '12:30' })
    expect(r.errors).toEqual([])
    expect(r.dto.title).toBe('Repas')
  })

  it('exige titre, texte, dates, contact et au moins un lieu de diffusion', async () => {
    const r = await check(CreateAnnouncementDto, { title: ' ', body: '', contact: '', startDate: 'demain', channels: [] })
    expect(r.errors.sort()).toEqual(['body', 'channels', 'contact', 'endDate', 'startDate', 'title'])
  })

  it('n’accepte qu’un lien https://', async () => {
    for (const link of ['http://exemple.fr', 'javascript:alert(1)', 'https://', 'exemple.fr', 'https://exemple .fr', 'https://exemple.fr@autre.fr', 'https://localhost', 'https://a.b:999999']) {
      expect((await check(CreateAnnouncementDto, { ...valid, link })).errors, link).toEqual(['link'])
    }
    expect((await check(CreateAnnouncementDto, { ...valid, link: '' })).errors).toEqual([])
  })

  it('limite les longueurs', async () => {
    expect((await check(CreateAnnouncementDto, { ...valid, title: 'x'.repeat(121) })).errors).toEqual(['title'])
    expect((await check(CreateAnnouncementDto, { ...valid, body: 'x'.repeat(2001) })).errors).toEqual(['body'])
    expect((await check(CreateAnnouncementDto, { ...valid, body: 'x'.repeat(2000) })).errors).toEqual([])
  })

  it('refuse un canal inconnu, un doublon et un auteur envoyé par le formulaire', async () => {
    expect((await check(CreateAnnouncementDto, { ...valid, channels: ['radio'] })).errors).toEqual(['channels'])
    expect((await check(CreateAnnouncementDto, { ...valid, channels: ['culte', 'culte'] })).errors).toEqual(['channels'])
    expect((await check(CreateAnnouncementDto, { ...valid, authorId: 'p2' })).errors).toEqual(['authorId'])
    expect((await check(CreateAnnouncementDto, { ...valid, status: 'accepted' })).errors).toEqual(['status'])
  })

  it('refuse un état inconnu à la relecture', async () => {
    expect((await check(ReviewAnnouncementDto, { status: 'pending' })).errors).toEqual(['status'])
  })
})

/** In-memory stand-in for the few Prisma calls the service makes. */
function fakePrisma() {
  const rows = new Map<string, db.Announcement>()
  const matches = (r: db.Announcement, where: Record<string, unknown>) => Object.entries(where).every(([k, v]) => r[k as keyof db.Announcement] === v)
  const prisma = {
    $transaction: (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
    $queryRaw: async () => [],
    creation: creationTable(),
    announcement: {
      create: async ({ data }: { data: Partial<db.Announcement> }) => {
        const r = row({ ...data, id: data.id ?? `gen-${rows.size + 1}`, createdAt: new Date() } as Partial<db.Announcement>)
        rows.set(r.id, r)
        return r
      },
      findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => rows.get(where.id)!,
      update: async ({ where, data }: { where: { id: string }; data: Partial<db.Announcement> }) => {
        await prisma.announcement.updateMany({ where, data })
        return rows.get(where.id)!
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<db.Announcement> }) => {
        const list = [...rows.values()].filter((r) => matches(r, where))
        // Like Prisma, undefined leaves the column as it is.
        const written = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined))
        for (const r of list) rows.set(r.id, { ...r, ...written })
        return { count: list.length }
      },
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
        const list = [...rows.values()].filter((r) => matches(r, where))
        for (const r of list) rows.delete(r.id)
        return { count: list.length }
      },
    },
  }
  return { rows, service: new AnnouncementsService(prisma as unknown as PrismaService) }
}

const dto = (over: object = {}) => plainToInstance(CreateAnnouncementDto, { ...valid, ...over })
const patch = (over: object) => plainToInstance(UpdateAnnouncementDto, over)

describe('AnnouncementsService : droits et changements d’état', () => {
  let rows: Map<string, db.Announcement>
  let service: AnnouncementsService
  beforeEach(() => {
    ;({ rows, service } = fakePrisma())
  })

  it('un membre crée une demande reçue, à son nom', async () => {
    const a = await service.create(sophie, dto({ id: 'x1' }))
    expect(a).toMatchObject({ status: 'pending', authorId: 'p1' })
  })

  it('un membre ne peut pas créer une annonce déjà acceptée', async () => {
    await expect(service.create(sophie, dto({ accept: true }))).rejects.toThrow(ForbiddenException)
    expect(rows.size).toBe(0)
  })

  it('un admin peut créer une annonce directement acceptée', async () => {
    expect(await service.create(admin, dto({ accept: true }))).toMatchObject({ status: 'accepted', authorId: 'p-admin' })
    expect(await service.create(admin, dto())).toMatchObject({ status: 'pending' })
  })

  it('refuse une fin avant le début, une heure sans date et une fin déjà passée pour un membre', async () => {
    await expect(service.create(sophie, dto({ startDate: '2099-01-10', endDate: '2099-01-09' }))).rejects.toThrow(BadRequestException)
    await expect(service.create(sophie, dto({ eventTime: '10:00' }))).rejects.toThrow(BadRequestException)
    await expect(service.create(sophie, dto({ startDate: '2000-01-01', endDate: '2000-01-02' }))).rejects.toThrow(BadRequestException)
    for (const endDate of ['2099-02-30', '9999-12-31']) await expect(service.create(sophie, dto({ endDate }))).rejects.toThrow(BadRequestException)
  })

  it('un membre modifie et retire sa demande tant qu’elle n’est pas traitée', async () => {
    await service.create(sophie, dto({ id: 'x1' }))
    expect(await service.update(sophie, 'x1', patch({ title: 'Nouveau titre' }))).toMatchObject({ title: 'Nouveau titre', status: 'pending' })
    await service.remove(sophie, 'x1')
    expect(rows.has('x1')).toBe(false)
  })

  it('un membre ne touche pas à la demande d’un autre', async () => {
    await service.create(thomas, dto({ id: 'x2' }))
    await expect(service.update(sophie, 'x2', patch({ title: 'Piraté' }))).rejects.toThrow(ForbiddenException)
    await expect(service.remove(sophie, 'x2')).rejects.toThrow(ForbiddenException)
    expect(rows.get('x2')?.title).toBe(valid.title)
  })

  it('un membre ne peut ni accepter, ni modifier, ni retirer une demande déjà traitée', async () => {
    await service.create(sophie, dto({ id: 'x1' }))
    await expect(service.update(sophie, 'x1', patch({ accept: true }))).rejects.toThrow(BadRequestException)
    await service.review('x1', { status: 'accepted' })
    await expect(service.update(sophie, 'x1', patch({ title: 'Changé' }))).rejects.toThrow(ConflictException)
    await expect(service.remove(sophie, 'x1')).rejects.toThrow(ConflictException)
    await service.review('x1', { status: 'rejected', reason: 'Complet' })
    await expect(service.update(sophie, 'x1', patch({ title: 'Changé' }))).rejects.toThrow(ConflictException)
    expect(rows.get('x1')).toMatchObject({ title: valid.title, status: 'rejected' })
  })

  it('un refus exige un motif ; une acceptation l’efface', async () => {
    await service.create(sophie, dto({ id: 'x1' }))
    await expect(service.review('x1', { status: 'rejected' })).rejects.toThrow(BadRequestException)
    expect(await service.review('x1', { status: 'rejected', reason: 'Déjà annoncé' })).toMatchObject({ status: 'rejected', rejectionReason: 'Déjà annoncé' })
    const accepted = await service.review('x1', { status: 'accepted' })
    expect(accepted.status).toBe('accepted')
    expect(accepted.rejectionReason).toBeUndefined()
  })

  it('un admin corrige le texte d’une demande, même déjà traitée', async () => {
    await service.create(sophie, dto({ id: 'x1' }))
    await service.review('x1', { status: 'accepted' })
    expect(await service.update(admin, 'x1', patch({ body: 'Texte corrigé' }))).toMatchObject({ body: 'Texte corrigé', status: 'accepted', authorId: 'p1' })
  })

  it('un ancien lien refusé aujourd’hui n’empêche ni de lire l’annonce ni d’enregistrer le reste', async () => {
    const OLD = 'https://exemple.fr@autre.fr'
    rows.set('x1', row({ id: 'x1', authorId: 'p1', status: 'pending', link: OLD }))
    expect(toAnnouncementFor(sophie)(rows.get('x1')!).link).toBe(OLD)
    // The form sends every field back, the link included.
    const body = { title: 'Corrigé', link: OLD }
    expect((await check(UpdateAnnouncementDto, body)).errors).toEqual([])
    expect(await service.update(sophie, 'x1', patch(body))).toMatchObject({ title: 'Corrigé', link: OLD })
    expect(await service.update(admin, 'x1', patch({ body: 'Texte' }))).toMatchObject({ body: 'Texte', link: OLD })
    expect(await service.review('x1', { status: 'accepted' })).toMatchObject({ status: 'accepted', link: OLD })
  })

  it('un nouveau lien doit être en https://, un lien vidé est retiré', async () => {
    await service.create(sophie, dto({ id: 'x1', link: 'https://exemple.fr' }))
    for (const link of ['http://exemple.fr', 'javascript:alert(1)', 'https://exemple.fr@autre.fr', 'voir l’affiche']) {
      await expect(service.update(sophie, 'x1', patch({ title: 'Changé', link })), link).rejects.toThrow('Le lien doit être une adresse https://.')
    }
    expect(rows.get('x1')).toMatchObject({ title: valid.title, link: 'https://exemple.fr' })
    expect(await service.update(sophie, 'x1', patch({ link: ' https://exemple.fr/repas ' }))).toMatchObject({ link: 'https://exemple.fr/repas' })
    expect(await service.update(sophie, 'x1', patch({ link: '' }))).toMatchObject({ link: '' })
  })

  it('retirer la date de l’événement retire aussi l’heure', async () => {
    await service.create(sophie, dto({ id: 'x1', eventDate: '2099-01-11', eventTime: '12:30' }))
    const a = await service.update(sophie, 'x1', patch({ eventDate: null }))
    expect(a.eventDate).toBeUndefined()
    expect(a.eventTime).toBeUndefined()
  })
})
