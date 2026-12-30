import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { pushKeys, wake } from './push'
import { FARTHEST_MS, reminderDue } from './rules'

const EVERY_MS = 5 * 60_000
/** People woken up at the same time. */
const TOGETHER = 10

/** Looks regularly for reminders to send. Does nothing until the keys are set (.env.production.example). */
@Injectable()
export class RemindersService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(RemindersService.name)
  readonly keys = pushKeys()
  private timer?: NodeJS.Timeout
  private running: Promise<unknown> | null = null

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    if (!this.keys) return
    this.timer = setInterval(() => {
      // One round at a time.
      this.running ??= this.send().catch((err: Error) => this.logger.error(`Rappels non envoyés (${(err as { code?: string }).code ?? err.name})`)).finally(() => (this.running = null))
    }, EVERY_MS)
    this.timer.unref()
  }

  /** The database closes after this. */
  async onApplicationShutdown() {
    clearInterval(this.timer)
    await this.running
  }

  /** Returns the number of people reminded. */
  async send(now = new Date()): Promise<number> {
    const { keys } = this
    if (!keys) return 0
    const assignments = await this.prisma.assignment.findMany({
      where: { status: { not: 'declined' }, plan: { date: { gt: now, lt: new Date(now.getTime() + FARTHEST_MS) } }, person: { user: { reminderDevices: { some: {} } } } },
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

    const devices = await this.prisma.reminderDevice.findMany({ where: { user: { personId: { in: people } } }, select: { id: true, endpoint: true } })
    let failed = 0
    for (let i = 0; i < devices.length; i += TOGETHER) {
      await Promise.all(
        devices.slice(i, i + TOGETHER).map(async ({ id, endpoint }) => {
          const outcome = await wake(keys, endpoint)
          if (outcome === 'gone') await this.prisma.reminderDevice.deleteMany({ where: { id, endpoint } })
          if (outcome === 'failed') failed++
        }),
      )
    }
    // Numbers only: an address is enough to reach a device.
    if (failed) this.logger.warn(`${failed} notification(s) refusée(s) sur ${devices.length}`)
    return people.length
  }
}
