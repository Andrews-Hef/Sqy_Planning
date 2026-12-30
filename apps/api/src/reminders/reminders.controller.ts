import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Module, Post, Put } from '@nestjs/common'
import type { AuthUser, ReminderSettings } from '@rassemble/shared'
import { IsString, MaxLength } from 'class-validator'
import { CurrentUser } from '../auth/decorators'
import { replayed } from '../common/once'
import { PrismaService } from '../prisma/prisma.service'
import { Concerns } from '../realtime/audience'
import { isPushAddress } from './push'
import { RemindersService } from './reminders.service'

/** The oldest one leaves its place. */
const DEVICES_MAX = 10

export class ReminderDeviceDto {
  /** Address given by the browser of this device. */
  @IsString() @MaxLength(1000) endpoint: string
}

/** Everyone, for their own devices. Never gives an address back. */
@Controller('reminders')
export class RemindersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reminders: RemindersService,
  ) {}

  @Get()
  settings(): ReminderSettings {
    return { publicKey: this.reminders.keys?.publicKey ?? null }
  }

  /** Also sent each time the card opens: the same device again changes nothing. */
  @Concerns(() => ({ id: { in: [] } }))
  @Put('devices')
  async add(@CurrentUser() user: AuthUser, @Body() { endpoint }: ReminderDeviceDto) {
    if (!this.reminders.keys) throw new ConflictException('Les rappels ne sont pas activés sur ce site.')
    if (!isPushAddress(endpoint)) throw new BadRequestException('Ce navigateur n’est pas pris en charge pour les rappels.')
    const known = await this.prisma.reminderDevice.findUnique({ where: { endpoint }, select: { userId: true } })
    if (known?.userId === user.id) return replayed({ on: true })
    // Someone else used this device before: it now belongs to whoever is signed in.
    await this.prisma.reminderDevice.upsert({ where: { endpoint }, create: { endpoint, userId: user.id }, update: { userId: user.id, createdAt: new Date() } })
    const extra = await this.prisma.reminderDevice.findMany({ where: { userId: user.id }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: DEVICES_MAX, select: { id: true } })
    if (extra.length) await this.prisma.reminderDevice.deleteMany({ where: { id: { in: extra.map((d) => d.id) } } })
    return { on: true }
  }

  @Concerns(() => ({ id: { in: [] } }))
  @Post('devices/remove')
  @HttpCode(200)
  async remove(@CurrentUser() user: AuthUser, @Body() { endpoint }: ReminderDeviceDto) {
    const { count } = await this.prisma.reminderDevice.deleteMany({ where: { endpoint, userId: user.id } })
    return count ? { on: false } : replayed({ on: false })
  }
}

@Module({ controllers: [RemindersController], providers: [RemindersService] })
export class RemindersModule {}
