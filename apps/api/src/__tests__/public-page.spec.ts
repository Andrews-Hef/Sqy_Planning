import { ValidationPipe, type INestApplication } from '@nestjs/common'
import { APP_GUARD, Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { Test } from '@nestjs/testing'
import { ThrottlerModule } from '@nestjs/throttler'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { siteAnnouncementsWhere } from '../announcements/rules'
import { JwtAuthGuard, RolesGuard } from '../auth/guards'
import { BootstrapService } from '../bootstrap/bootstrap.controller'
import { today } from '../calendar/rules'
import type { OrganizationService } from '../organization/organization.controller'
import { PublicPageController, PublicPageService, toPublicPageSettings, UpdatePublicPageDto } from '../organization/public-page.controller'
import type { PrismaService } from '../prisma/prisma.service'

const DONATION = 'https://pay.sumup.com/b2c/QEXEMPLE'
const ORGANIZATION = {
  id: 1,
  name: 'Église test',
  city: 'Lyon',
  email: 'secretariat@exemple.fr',
  phone: '04 00 00 00 00',
  website: 'https://prive.exemple.fr',
  address: '1 rue des Essais',
  donationUrl: DONATION,
  updatedAt: new Date(),
}
const PAGE = {
  id: 1,
  enabled: false,
  intro: 'Bienvenue',
  schedule: 'Dimanche à 10 h',
  showDonation: false,
  showAnnouncements: false,
  links: [{ url: 'https://exemple.fr', label: 'Notre site' }] as unknown,
  updatedAt: new Date(),
}
const ANNOUNCEMENT = {
  id: 'annonce-1',
  title: 'Repas partagé',
  body: 'Chacun apporte un plat.',
  startDate: new Date('2026-12-01'),
  endDate: new Date('2026-12-31'),
  contact: 'Chloé 06 00 00 00 00',
  eventDate: new Date('2026-12-27'),
  eventTime: '12:30',
  location: 'Salle 2',
  audience: 'Tout le monde',
  link: 'https://exemple.fr/repas',
  channels: ['site'],
  status: 'accepted',
  rejectionReason: 'motif interne',
  authorId: 'auteur-1',
  createdAt: new Date(),
  reviewedAt: new Date(),
}

/** Keeps the selected columns, like Prisma: an unselected column is never read. */
const pick = (row: object, select?: Record<string, boolean>) => (select ? Object.fromEntries(Object.entries(row).filter(([k]) => select[k])) : row)

/** In-memory database: one page, one church, one announcement. */
function database(page: Partial<typeof PAGE> = {}, organization: Partial<typeof ORGANIZATION> = {}) {
  const db = {
    page: { ...PAGE, ...page },
    calls: [] as string[],
    announcementQuery: undefined as { where?: unknown; take?: number } | undefined,
  }
  const prisma = {
    publicPage: {
      findUnique: async () => db.page,
      upsert: async ({ update }: { update: object }) => (db.page = { ...db.page, ...update }),
    },
    organization: {
      findUnique: async ({ select }: { select: Record<string, boolean> }) => {
        db.calls.push('organization')
        return pick({ ...ORGANIZATION, ...organization }, select)
      },
    },
    announcement: {
      findMany: async (query: { select: Record<string, boolean>; where: unknown; take: number }) => {
        db.calls.push('announcement')
        db.announcementQuery = query
        return [pick(ANNOUNCEMENT, query.select)]
      },
    },
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id, email: 'x@exemple.fr', role: where.id, personId: 'p1', tokenVersion: 0 }),
    },
  }
  const tx = { ...prisma, $queryRaw: async () => [] }
  return { db, prisma: { ...prisma, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as unknown as PrismaService }
}
const read = async (page: Partial<typeof PAGE>, organization?: Partial<typeof ORGANIZATION>) => {
  const { db, prisma } = database(page, organization)
  // As sent on the wire: undefined fields disappear.
  return { db, body: JSON.parse(JSON.stringify(await new PublicPageService(prisma).getPublic())) }
}

const BASE_FIELDS = ['address', 'city', 'enabled', 'intro', 'links', 'name', 'schedule']

describe('GET /public-page', () => {
  it('désactivée : ne renvoie que cet état, même si les options sont cochées, et ne lit rien d’autre', async () => {
    const { body, db } = await read({ enabled: false, showDonation: true, showAnnouncements: true })
    expect(body).toEqual({ enabled: false })
    expect(db.calls).toEqual([])
  })

  it('activée : exactement les champs prévus, sans don ni annonces ni coordonnées', async () => {
    const { body, db } = await read({ enabled: true })
    expect(body).toEqual({
      enabled: true,
      name: 'Église test',
      city: 'Lyon',
      address: '1 rue des Essais',
      intro: 'Bienvenue',
      schedule: 'Dimanche à 10 h',
      links: [{ label: 'Notre site', url: 'https://exemple.fr' }],
    })
    expect(db.calls).toEqual(['organization'])
  })

  it('option don : ajoute seulement le lien de don', async () => {
    const { body } = await read({ enabled: true, showDonation: true })
    expect(Object.keys(body).sort()).toEqual([...BASE_FIELDS, 'donationUrl'].sort())
    expect(body.donationUrl).toBe(DONATION)
  })

  it('option don cochée sans lien réglé, ou avec un lien qui n’est pas https : rien n’est publié', async () => {
    for (const donationUrl of ['', 'http://pay.sumup.com/x', 'javascript:alert(1)']) {
      const { body } = await read({ enabled: true, showDonation: true }, { donationUrl })
      expect(Object.keys(body).sort(), donationUrl).toEqual(BASE_FIELDS)
    }
  })

  it('option annonces : exactement les champs publics, jamais le contact, l’auteur, l’état ni le motif', async () => {
    const { body, db } = await read({ enabled: true, showAnnouncements: true })
    expect(Object.keys(body).sort()).toEqual([...BASE_FIELDS, 'announcements'].sort())
    expect(body.announcements).toEqual([
      {
        title: 'Repas partagé',
        body: 'Chacun apporte un plat.',
        eventDate: '2026-12-27',
        eventTime: '12:30',
        location: 'Salle 2',
        audience: 'Tout le monde',
        link: 'https://exemple.fr/repas',
      },
    ])
    expect(db.announcementQuery?.where).toEqual(siteAnnouncementsWhere(today()))
    expect(db.announcementQuery?.take).toBe(50)
  })

  it('un lien enregistré qui n’est pas https n’est pas publié', async () => {
    const { body } = await read({ enabled: true, links: [{ label: 'x', url: 'javascript:alert(1)' }, { label: 'y', url: 'http://exemple.fr' }] })
    expect(body.links).toEqual([])
  })
})

describe('siteAnnouncementsWhere', () => {
  it('garde les annonces acceptées, prévues pour le site, dont les dates incluent le jour', () => {
    const d = new Date('2026-12-21')
    expect(siteAnnouncementsWhere('2026-12-21')).toEqual({ status: 'accepted', channels: { has: 'site' }, startDate: { lte: d }, endDate: { gte: d } })
  })
})

describe('toPublicPageSettings', () => {
  it('sans ligne en base, tout est désactivé', () => {
    expect(toPublicPageSettings(null)).toEqual({ enabled: false, intro: '', schedule: '', showDonation: false, showAnnouncements: false, links: [] })
  })
})

describe('UpdatePublicPageDto', () => {
  const errors = async (body: object) => {
    const dto = plainToInstance(UpdatePublicPageDto, body)
    return { dto, errors: (await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property) }
  }
  const link = (url: string) => ({ links: [{ label: 'Lien', url }] })

  it('accepte des liens https et retire les espaces autour', async () => {
    const { dto, errors: e } = await errors({ links: [{ label: ' Notre site ', url: ' https://exemple.fr/a?b=1 ' }] })
    expect(e).toEqual([])
    expect(dto.links).toEqual([{ label: 'Notre site', url: 'https://exemple.fr/a?b=1' }])
  })

  it('refuse javascript:, http:, data:, une adresse sans protocole ou qui en imite une autre', async () => {
    for (const url of ['javascript:alert(1)', 'JavaScript:alert(1)//https://exemple.fr', 'http://exemple.fr', 'data:text/html,x', '//exemple.fr', 'exemple.fr', 'https://', '', 'https://exemple.fr@autre.fr'])
      expect((await errors(link(url))).errors, url).toEqual(['links'])
  })

  it('refuse un lien sans nom, trop long, avec un champ inconnu, ou qui n’est pas un objet', async () => {
    const url = 'https://exemple.fr'
    for (const l of [{ label: '  ', url }, { url }, { label: 'x'.repeat(61), url }, { label: 'x', url: `${url}/${'x'.repeat(500)}` }, { label: 'x', url, id: 1 }, null, 'x', [], [{ label: 'x', url }]])
      expect((await errors({ links: [l] })).errors, JSON.stringify(l)).toEqual(['links'])
    expect((await errors({ links: 'x' })).errors).toEqual(['links'])
  })

  it('limite le nombre de liens et la longueur des textes', async () => {
    const links = (n: number) => ({ links: Array.from({ length: n }, () => ({ label: 'x', url: 'https://exemple.fr' })) })
    expect((await errors(links(8))).errors).toEqual([])
    expect((await errors(links(9))).errors).toEqual(['links'])
    expect((await errors({ intro: 'x'.repeat(2001), schedule: 'x'.repeat(1001) })).errors.sort()).toEqual(['intro', 'schedule'])
  })

  it('refuse null, les cases qui ne sont pas des booléens et les champs inconnus', async () => {
    expect((await errors({ enabled: null, showDonation: 'true', showAnnouncements: 1, links: null })).errors.sort()).toEqual(['enabled', 'links', 'showAnnouncements', 'showDonation'])
    expect((await errors({ id: 2 })).errors).toEqual(['id'])
  })
})

describe('GET /bootstrap : réglages de la page publique', () => {
  const prisma = new Proxy({}, { get: (_, model) => model === '$queryRaw' ? async () => [] : ({ findMany: async () => (model === 'publicPage' ? [PAGE] : []), groupBy: async () => [] }) }) as unknown as PrismaService
  const load = (role: 'admin' | 'member') => new BootstrapService(prisma, { get: async () => ORGANIZATION } as unknown as OrganizationService).load({ id: 'u1', email: 'x@exemple.fr', role, personId: 'p1' })

  it('sont envoyés à un admin, jamais à un membre', async () => {
    expect((await load('admin')).publicPage).toEqual({ enabled: false, intro: 'Bienvenue', schedule: 'Dimanche à 10 h', showDonation: false, showAnnouncements: false, links: [{ label: 'Notre site', url: 'https://exemple.fr' }] })
    expect(await load('member')).not.toHaveProperty('publicPage')
  })
})

describe('par HTTP, avec les vraies gardes', () => {
  let app: INestApplication
  let base: string
  const { db, prisma } = database()
  const jwt = new JwtService({})
  const previousSecret = process.env.JWT_ACCESS_SECRET

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'secret-de-test'
    const reflector = new Reflector()
    const service = new PublicPageService(prisma)
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 60 }] })],
      controllers: [PublicPageController],
      providers: [
        { provide: PublicPageService, useValue: service },
        { provide: APP_GUARD, useValue: new JwtAuthGuard(jwt, reflector, prisma) },
        { provide: APP_GUARD, useValue: new RolesGuard(reflector) },
      ],
    }).compile()
    app = module.createNestApplication({ logger: false })
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
    await app.listen(0, '127.0.0.1')
    base = `${await app.getUrl()}/public-page`
  })
  afterAll(async () => {
    await app?.close()
    if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET
    else process.env.JWT_ACCESS_SECRET = previousSecret
  })
  beforeEach(() => {
    db.page = { ...PAGE }
  })

  const patch = async (role: 'admin' | 'member' | null, body: object) => {
    const token = role && (await jwt.signAsync({ sub: role, ver: 0 }, { secret: 'secret-de-test' }))
    return fetch(base, { method: 'PATCH', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) })
  }

  it('refuse l’écriture sans connexion (401) et à un membre (403), sans rien changer', async () => {
    expect((await patch(null, { enabled: true })).status).toBe(401)
    expect((await patch('member', { enabled: true })).status).toBe(403)
    expect(db.page.enabled).toBe(false)
  })

  it('un admin active la page, lisible ensuite sans connexion', async () => {
    expect(await (await fetch(base)).json()).toEqual({ enabled: false })
    expect((await patch('admin', { enabled: true })).status).toBe(200)
    expect(await (await fetch(base)).json()).toMatchObject({ enabled: true, name: 'Église test' })
  })

  it('refuse les liens javascript: et http: d’un admin (400), sans rien changer', async () => {
    for (const url of ['javascript:alert(1)', 'http://exemple.fr']) expect((await patch('admin', { links: [{ label: 'x', url }] })).status, url).toBe(400)
    expect(db.page.links).toEqual(PAGE.links)
  })

  it('limite le débit de la lecture publique (429)', async () => {
    const statuses = await Promise.all(Array.from({ length: 125 }, async () => (await fetch(base)).status))
    expect(statuses).toContain(200)
    expect(statuses).toContain(429)
  })
})
