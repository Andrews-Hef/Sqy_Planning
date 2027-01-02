import { Controller, Get, Header, Injectable } from '@nestjs/common'
import { ApiBearerAuth } from '@nestjs/swagger'
import type { ExternalAnnouncement, ExternalEvent, ExternalService } from '@rassemble/shared'
import { ANNOUNCEMENTS_ORDER } from '../announcements/rules'
import { snapshot } from '../common/snapshot'
import { PUBLIC_ANNOUNCEMENT, toPublicAnnouncement } from '../organization/public-page.controller'
import { PrismaService } from '../prisma/prisma.service'
import { ForKeys } from './api-key.guard'
import { EVENT_COLUMNS, externalAnnouncementsWhere, periodWhere, RESULTS_MAX, SERVICE_COLUMNS, toExternalEvent, toExternalService } from './rules'

@Injectable()
export class ExternalContentService {
  constructor(private readonly prisma: PrismaService) {}

  async events(): Promise<ExternalEvent[]> {
    const rows = await snapshot(this.prisma, (tx) => tx.calendarEvent.findMany({ where: { start: periodWhere() }, select: EVENT_COLUMNS, orderBy: [{ start: 'asc' }, { id: 'asc' }], take: RESULTS_MAX }))
    return rows.map(toExternalEvent)
  }

  async services(): Promise<ExternalService[]> {
    const rows = await snapshot(this.prisma, (tx) => tx.plan.findMany({ where: { date: periodWhere() }, select: SERVICE_COLUMNS, orderBy: [{ date: 'asc' }, { id: 'asc' }], take: RESULTS_MAX }))
    return rows.map(toExternalService)
  }

  async announcements(): Promise<ExternalAnnouncement[]> {
    const rows = await this.prisma.announcement.findMany({ where: externalAnnouncementsWhere(), select: PUBLIC_ANNOUNCEMENT, orderBy: ANNOUNCEMENTS_ORDER, take: RESULTS_MAX })
    return rows.map(toPublicAnnouncement)
  }
}

/** Read by other tools (website, welcome screen) with an access key. Read only, and nothing from the directory. */
@ApiBearerAuth()
@Controller('external')
export class ExternalController {
  constructor(private readonly service: ExternalContentService) {}

  @ForKeys('events')
  @Get('events')
  @Header('Cache-Control', 'no-store')
  events() {
    return this.service.events()
  }

  @ForKeys('services')
  @Get('services')
  @Header('Cache-Control', 'no-store')
  services() {
    return this.service.services()
  }

  @ForKeys('announcements')
  @Get('announcements')
  @Header('Cache-Control', 'no-store')
  announcements() {
    return this.service.announcements()
  }
}
