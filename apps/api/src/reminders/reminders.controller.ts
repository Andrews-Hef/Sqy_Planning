import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Module, Post, Put } from '@nestjs/common'
import type { AuthUser, ReminderChoices, ReminderDevice, ReminderSettings } from '@rassemble/shared'
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator'
import { CurrentUser } from '../auth/decorators'
import { replayed } from '../common/once'
import { PrismaService } from '../prisma/prisma.service'
import { Concerns } from '../realtime/audience'
import { areDeviceKeys, isPushAddress } from './push'
import { RemindersService } from './reminders.service'

/** The oldest one leaves its place. */
const DEVICES_MAX = 10

class DeviceAddressDto {
  /** Address given by the browser of this device. */
  @IsString() @MaxLength(1000) endpoint: string
}

export class ReminderDeviceDto extends DeviceAddressDto implements ReminderDevice, Partial<ReminderChoices> {
  @IsString() @MaxLength(100) p256dh: string
  @IsString() @MaxLength(100) auth: string
  /** Left out: the choice already made for this device is kept. */
  @IsOptional() @IsBoolean() services?: boolean
  @IsOptional() @IsBoolean() announcements?: boolean
  @IsOptional() @IsBoolean() messages?: boolean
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

  /** Also sent each time the card opens, without the choices: gives them back, and the same device again changes nothing. */
  @Concerns(() => ({ id: { in: [] } }))
  @Put('devices')
  async add(@CurrentUser() user: AuthUser, @Body() { endpoint, p256dh, auth, services, announcements, messages }: ReminderDeviceDto): Promise<ReminderChoices> {
    if (!this.reminders.keys) throw new ConflictException('Les rappels ne sont pas activés sur ce site.')
    if (!isPushAddress(endpoint) || !areDeviceKeys(p256dh, auth)) throw new BadRequestException('Ce navigateur n’est pas pris en charge pour les rappels.')
    const known = await this.prisma.reminderDevice.findFirst({ where: { endpoint, userId: user.id } })
    const choices = { services: services ?? known?.services ?? true, announcements: announcements ?? known?.announcements ?? false, messages: messages ?? known?.messages ?? false }
    const device = { p256dh, auth, ...choices }
    if (known && Object.entries(device).every(([key, value]) => known[key as keyof typeof device] === value)) return replayed(choices)
    // Someone else used this device before: it now belongs to whoever is signed in.
    await this.prisma.reminderDevice.upsert({ where: { endpoint }, create: { endpoint, userId: user.id, ...device }, update: { userId: user.id, ...device, ...(!known && { createdAt: new Date() }) } })
    const extra = await this.prisma.reminderDevice.findMany({ where: { userId: user.id }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: DEVICES_MAX, select: { id: true } })
    if (extra.length) await this.prisma.reminderDevice.deleteMany({ where: { id: { in: extra.map((d) => d.id) } } })
    return choices
  }

  @Concerns(() => ({ id: { in: [] } }))
  @Post('devices/remove')
  @HttpCode(200)
  async remove(@CurrentUser() user: AuthUser, @Body() { endpoint }: DeviceAddressDto) {
    const { count } = await this.prisma.reminderDevice.deleteMany({ where: { endpoint, userId: user.id } })
    return count ? { on: false } : replayed({ on: false })
  }
}

@Module({ controllers: [RemindersController], providers: [RemindersService], exports: [RemindersService] })
export class RemindersModule {}
