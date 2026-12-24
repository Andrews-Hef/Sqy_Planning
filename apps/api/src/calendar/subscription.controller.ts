import { Controller, Delete, Get, Header, HttpCode, Injectable, NotFoundException, Param, Post, UseGuards } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import type { AuthUser, CalendarSubscription, CalendarSubscriptionLink } from '@rassemble/shared'
import { CurrentUser, Public } from '../auth/decorators'
import { hashToken, newLinkToken } from '../auth/tokens'
import { replayed } from '../common/once'
import { snapshot } from '../common/snapshot'
import { PrismaService } from '../prisma/prisma.service'
import { type IcalEvent, toIcal } from './ical'

/** How far back the feed goes, so that recent services stay in the calendar. */
const PAST_DAYS = 90
/** What newLinkToken() produces (32 bytes in base64url), plus the extension calendar apps expect. */
const FEED_FILE = /^([A-Za-z0-9_-]{43})\.ics$/
/** One message for every refusal: never tells a malformed address from a removed one. */
const NOT_FOUND = 'Calendrier introuvable'

/**
 * Secret address a person gives to their calendar app. One per account, deleted
 * with it. It survives a password change: it has its own secret, shows no more
 * than the person's own schedule, and is cut by renewing or deleting it.
 */
@Injectable()
export class SubscriptionService {
  constructor(private readonly prisma: PrismaService) {}

  async status(user: AuthUser): Promise<CalendarSubscription> {
    const row = await this.prisma.calendarSubscription.findUnique({ where: { userId: user.id }, select: { createdAt: true } })
    return row ? { active: true, createdAt: row.createdAt.toISOString() } : { active: false }
  }

  /** New address; replaces the previous one, which stops working at once. */
  async renew(user: AuthUser): Promise<CalendarSubscriptionLink> {
    const { token, hash: tokenHash } = newLinkToken()
    const createdAt = new Date()
    await this.prisma.calendarSubscription.upsert({
      where: { userId: user.id },
      create: { userId: user.id, tokenHash, createdAt },
      update: { tokenHash, createdAt },
    })
    return { token, createdAt: createdAt.toISOString() }
  }

  async remove(user: AuthUser) {
    const { count } = await this.prisma.calendarSubscription.deleteMany({ where: { userId: user.id } })
    if (!count) return replayed({})
  }

  /**
   * The calendar behind an address: the person's own services (except those they
   * declined) and the events, which every member can see. Columns are selected one
   * by one: nobody else's name, no note, no free-text description (it may hold contacts).
   */
  async feed(file: string, now = new Date()): Promise<string> {
    const token = FEED_FILE.exec(file)?.[1]
    const subscription = token
      ? await this.prisma.calendarSubscription.findUnique({ where: { tokenHash: hashToken(token) }, select: { user: { select: { personId: true } } } })
      : null
    if (!subscription?.user) throw new NotFoundException(NOT_FOUND)

    const since = new Date(now.getTime() - PAST_DAYS * 24 * 3600_000)
    const [organization, assignments, events] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: 1 }, select: { name: true } }),
      snapshot(this.prisma, (tx) =>
        tx.assignment.findMany({
          where: { personId: subscription.user.personId, status: { not: 'declined' }, plan: { date: { gte: since } } },
          select: {
            id: true,
            position: true,
            status: true,
            team: { select: { name: true } },
            plan: { select: { title: true, date: true, items: { select: { durationMin: true } } } },
          },
          orderBy: { plan: { date: 'asc' } },
        }),
      ),
      this.prisma.calendarEvent.findMany({
        where: { start: { gte: since } },
        select: { id: true, title: true, start: true, durationMin: true, location: true },
        orderBy: { start: 'asc' },
      }),
    ])

    const entries: IcalEvent[] = [
      ...assignments.map(
        (a): IcalEvent => ({
          uid: `service-${a.id}@rassemble`,
          start: a.plan.date,
          durationMin: a.plan.items.reduce((n, it) => n + it.durationMin, 0),
          summary: `${a.status === 'pending' ? 'À confirmer : ' : ''}${a.position} (${a.plan.title})`,
          description: `Équipe : ${a.team.name}\n${a.status === 'pending' ? 'En attente de votre réponse dans Rassemble.' : 'Service confirmé.'}`,
          status: a.status === 'pending' ? 'TENTATIVE' : 'CONFIRMED',
        }),
      ),
      ...events.map(
        (e): IcalEvent => ({ uid: `event-${e.id}@rassemble`, start: e.start, durationMin: e.durationMin, summary: e.title, location: e.location, status: 'CONFIRMED' }),
      ),
    ]
    return toIcal(organization?.name || 'Rassemble', entries, now)
  }
}

/** Open to every signed-in user, always for their own subscription. */
@UseGuards(ThrottlerGuard)
@Controller('calendar')
export class SubscriptionController {
  constructor(private readonly service: SubscriptionService) {}

  @Get('subscription')
  status(@CurrentUser() user: AuthUser) {
    return this.service.status(user)
  }

  /** Create or renew: the only answer that ever contains the token. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('subscription')
  @Header('Cache-Control', 'no-store')
  renew(@CurrentUser() user: AuthUser) {
    return this.service.renew(user)
  }

  @Delete('subscription')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser) {
    return this.service.remove(user)
  }

  /** Read by calendar apps, which cannot sign in: the address is the secret. Never log it. */
  @Public()
  @Get('feed/:file')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Content-Disposition', 'inline; filename="rassemble.ics"')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  feed(@Param('file') file: string) {
    return this.service.feed(file)
  }
}
