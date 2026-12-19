import { Body, Controller, Delete, HttpCode, Injectable, Module, NotFoundException, Param, Post } from '@nestjs/common'
import { IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator'
import { Roles } from '../auth/decorators'
import { toCheckIn, toEvent } from '../common/mappers'
import { PrismaService } from '../prisma/prisma.service'

const CATEGORIES = ['culte', 'jeunes', 'priere', 'formation', 'communaute'] as const

class CreateEventDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() @MinLength(1) @MaxLength(120) title: string
  @IsIn(CATEGORIES) category: (typeof CATEGORIES)[number]
  @IsDateString() start: string
  @IsInt() @Min(0) @Max(24 * 60) durationMin: number
  @IsOptional() @IsString() @MaxLength(200) location?: string
  @IsOptional() @IsString() @MaxLength(1000) description?: string
  @IsBoolean() checkInEnabled: boolean
}

class CheckInDto {
  @IsOptional() @IsUUID() id?: string
  @IsString() personId: string
  /** Id of a CalendarEvent or a Plan. */
  @IsString() eventId: string
  @IsString() @MaxLength(200) eventName: string
  @IsDateString() date: string
}

@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService) {}

  async createEvent(dto: CreateEventDto) {
    return toEvent(await this.prisma.calendarEvent.create({ data: { ...dto, start: new Date(dto.start) } }))
  }

  async removeEvent(id: string) {
    const { count } = await this.prisma.calendarEvent.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException('Événement introuvable')
  }

  /** Idempotent: checking someone in twice returns the existing check-in. */
  async checkIn(dto: CheckInDto) {
    const existing = await this.prisma.checkIn.findUnique({ where: { personId_eventId: { personId: dto.personId, eventId: dto.eventId } } })
    if (existing) return toCheckIn(existing)
    const created = await this.prisma.checkIn.create({ data: { ...dto, date: new Date(dto.date), checkedInAt: new Date() } })
    return toCheckIn(created)
  }

  async undoCheckIn(id: string) {
    const { count } = await this.prisma.checkIn.deleteMany({ where: { id } })
    if (!count) throw new NotFoundException('Pointage introuvable')
  }
}

@Roles('admin')
@Controller()
export class CalendarController {
  constructor(private readonly service: CalendarService) {}

  @Post('events')
  createEvent(@Body() dto: CreateEventDto) {
    return this.service.createEvent(dto)
  }

  @Delete('events/:id') @HttpCode(204)
  removeEvent(@Param('id') id: string) {
    return this.service.removeEvent(id)
  }

  @Post('check-ins')
  checkIn(@Body() dto: CheckInDto) {
    return this.service.checkIn(dto)
  }

  @Delete('check-ins/:id') @HttpCode(204)
  undoCheckIn(@Param('id') id: string) {
    return this.service.undoCheckIn(id)
  }
}

@Module({ controllers: [CalendarController], providers: [CalendarService] })
export class CalendarModule {}
