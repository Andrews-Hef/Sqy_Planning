import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { shownOnPortalWhere } from '../announcements/rules'
import { pushKeys, wake, type Device, type MessageKind } from './push'
import { announcementsDay, FARTHEST_MS, reminderDue } from './rules'

const EVERY_MS = 5 * 60_000
/** People woken up at the same time. */
const TOGETHER = 10
const DEVICE = { id: true, endpoint: true, p256dh: true, auth: true } as const

/** Looks regularly for reminders and new announcements to send. Does nothing until the keys are set (.env.production.example). */
@Injectable()
export class RemindersService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(RemindersService.name)
  readonly keys = pushKeys()
  private timer?: NodeJS.Timeout
  private running: Promise<unknown> | null = null
  /** Notifications of private messages on their way. */
  private readonly leaving = new Set<Promise<void>>()

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    if (!this.keys) return
    this.timer = setInterval(() => {
      // One round at a time.
      this.running ??= this.round().finally(() => (this.running = null))
    }, EVERY_MS)
    this.timer.unref()
  }

  /** The database closes after this. */
  async onApplicationShutdown() {
    clearInterval(this.timer)
    await this.running
    await Promise.all(this.leaving)
  }

  /** One failing does not hold back the other. */
  private async round() {
    const failed = (what: string) => (err: Error) => this.logger.error(`${what} (${(err as { code?: string }).code ?? err.name})`)
    await this.send().catch(failed('Rappels non envoyés'))
    await this.sendAnnouncements().catch(failed('Annonces non signalées'))
  }

  /** Returns the number of people reminded. */
  async send(now = new Date()): Promise<number> {
    if (!this.keys) return 0
    const assignments = await this.prisma.assignment.findMany({
      where: { status: { not: 'declined' }, plan: { date: { gt: now, lt: new Date(now.getTime() + FARTHEST_MS) } }, person: { user: { reminderDevices: { some: { services: true } } } } },
      select: { id: true, personId: true, status: true, plan: { select: { date: true } } },
    })
    const due = assignments.flatMap(({ id, personId, status, plan }) => {
      // The plan may have been deleted between two reads (common/snapshot.ts).
      const reminder = plan && reminderDue({ date: plan.date, status }, now)
      return reminder ? [{ assignmentId: id, personId, kind: reminder.kind, day: new Date(reminder.day) }] : []
    })
    const people: string[] = []
    for (const { personId, ...reminder } of due) {
      // Written first: a reminder lost is better than the same one again every five minutes.
      const { count } = await this.prisma.reminderSent.createMany({ data: [reminder], skipDuplicates: true }).catch((err: { code?: string }) => {
        // The assignment has just been removed.
        if (err.code === 'P2003') return { count: 0 }
        throw err
      })
      if (count && !people.includes(personId)) people.push(personId)
    }
    if (!people.length) return 0

    await this.deliver(await this.prisma.reminderDevice.findMany({ where: { services: true, user: { personId: { in: people } } }, select: DEVICE }), 'service')
    return people.length
  }

  /**
   * One notification for all the announcements that have just appeared on the portal. Each is told once, even when
   * nobody wanted it yet: turning notifications on does not bring back the past.
   */
  async sendAnnouncements(now = new Date()): Promise<number> {
    const day = announcementsDay(now)
    if (!this.keys || !day) return 0
    // Written first, like the reminders.
    const { count } = await this.prisma.announcement.updateMany({ where: { ...shownOnPortalWhere(day), notifiedAt: null }, data: { notifiedAt: now } })
    if (!count) return 0
    const devices = await this.prisma.reminderDevice.findMany({ where: { announcements: true }, select: DEVICE })
    await this.deliver(devices, 'announcement')
    return devices.length
  }

  /** Whether this person has asked, on a device, to be told of private messages. */
  async wantsMessages(tx: Prisma.TransactionClient, personId: string): Promise<boolean> {
    return !!this.keys && (await tx.reminderDevice.count({ where: { messages: true, user: { personId } } })) > 0
  }

  /** « Nouveau message », once the message is saved: whoever sends it does not wait. */
  notifyMessage(personId: string) {
    const sending = this.sendMessage(personId)
      .catch((err: Error) => this.logger.error(`Message non signalé (${(err as { code?: string }).code ?? err.name})`))
      .finally(() => this.leaving.delete(sending))
    this.leaving.add(sending)
  }

  private async sendMessage(personId: string) {
    await this.deliver(await this.prisma.reminderDevice.findMany({ where: { messages: true, user: { personId } }, select: DEVICE }), 'message')
  }

  private async deliver(devices: (Device & { id: string })[], kind: MessageKind) {
    const { keys } = this
    if (!keys) return
    let failed = 0
    for (let i = 0; i < devices.length; i += TOGETHER) {
      await Promise.all(
        devices.slice(i, i + TOGETHER).map(async ({ id, ...device }) => {
          const outcome = await wake(keys, device, kind)
          if (outcome === 'gone') await this.prisma.reminderDevice.deleteMany({ where: { id, endpoint: device.endpoint } })
          if (outcome === 'failed') failed++
        }),
      )
    }
    // Numbers only: an address is enough to reach a device.
    if (failed) this.logger.warn(`${failed} notification(s) refusée(s) sur ${devices.length}`)
  }
}
