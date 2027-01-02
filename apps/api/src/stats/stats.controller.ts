import { BadRequestException, Controller, Get, Header, Injectable, Module, Query } from '@nestjs/common'
import type { CommunityStats } from '@rassemble/shared'
import { IsDateString, Matches } from 'class-validator'
import { Delegate, Roles } from '../auth/decorators'
import { VisibleAs } from '../auth/view-as'
import { today } from '../calendar/rules'
import { wallClock, zonedInstant } from '../groups/rules'
import { listChoices } from '../list-choices/choices'
import { PrismaService } from '../prisma/prisma.service'
import { communityStats, periodRefusal, untilToday, type StatsPeriod } from './rules'

const DAY = /^\d{4}-\d{2}-\d{2}$/

export class StatsQueryDto {
  @Matches(DAY) @IsDateString({ strict: true }) from: string
  @Matches(DAY) @IsDateString({ strict: true }) to: string
}

const DAY_MS = 24 * 3_600_000

const isoDay = (date: Date) => date.toISOString().slice(0, 10)

@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService) {}

  async community(asked: StatsPeriod): Promise<CommunityStats> {
    const day = today()
    const refusal = periodRefusal(asked, day)
    if (refusal) throw new BadRequestException(refusal)

    const [people, statuses, teams, grouped, housed, headcounts] = await Promise.all([
      this.prisma.person.findMany({ select: { id: true, status: true, tags: true, birthdate: true, joinedAt: true } }),
      listChoices(this.prisma, 'statuses'),
      this.prisma.team.findMany({ select: { tag: true, leaderId: true } }),
      this.prisma.groupMember.findMany({ distinct: ['personId'], select: { personId: true } }),
      this.prisma.householdMember.findMany({ select: { personId: true } }),
      this.headcounts(untilToday(asked, day)),
    ])
    return communityStats(asked, {
      today: day,
      people: people.map((p) => ({ ...p, birthdate: p.birthdate ? isoDay(p.birthdate) : undefined, joinedAt: isoDay(p.joinedAt) })),
      statuses,
      teams,
      groupedIds: new Set(grouped.map((m) => m.personId)),
      housedIds: new Set(housed.map((m) => m.personId)),
      headcounts,
    })
  }

  /** Headcounts of the period, on the day shown by the church's clock. Their title is not read. */
  private async headcounts({ from, to }: StatsPeriod) {
    const dayAfter = isoDay(new Date(Date.parse(to) + DAY_MS))
    const range = { gte: zonedInstant(from, '00:00'), lt: zonedInstant(dayAfter, '00:00') }
    const rows = await this.prisma.headcount.findMany({
      where: { OR: [{ event: { start: range } }, { plan: { date: range } }] },
      select: { total: true, event: { select: { start: true } }, plan: { select: { date: true } } },
    })
    return rows.flatMap(({ total, event, plan }) => {
      const start = event?.start ?? plan?.date
      return start ? [{ day: wallClock(start).date, total }] : []
    })
  }
}

/** Totals only: no name and no id ever leaves this route. No figure on the gifts either, they have their own page. */
@Roles('admin')
@Delegate('stats')
@Controller('stats')
export class StatsController {
  constructor(private readonly service: StatsService) {}

  @VisibleAs()
  @Get()
  @Header('cache-control', 'no-store')
  community(@Query() query: StatsQueryDto) {
    return this.service.community(query)
  }
}

@Module({ controllers: [StatsController], providers: [StatsService] })
export class StatsModule {}
