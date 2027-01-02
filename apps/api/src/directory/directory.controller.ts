import { Body, ConflictException, Controller, Get, Injectable, Module, Put } from '@nestjs/common'
import type { AuthUser, Directory, DirectoryChoices } from '@rassemble/shared'
import { IsBoolean } from 'class-validator'
import { CurrentUser } from '../auth/decorators'
import { VisibleAs } from '../auth/view-as'
import { today } from '../calendar/rules'
import { PrismaService } from '../prisma/prisma.service'
import { Concerns } from '../realtime/audience'
import { isMinor, listedWhere, SHOWN_SELECT, toDirectoryPerson } from './rules'

export class DirectoryChoicesDto implements DirectoryChoices {
  /** false: leaves the directory, and the other choices are forgotten. */
  @IsBoolean() listed: boolean
  @IsBoolean() showPhone: boolean
  @IsBoolean() showEmail: boolean
  @IsBoolean() showCity: boolean
  @IsBoolean() showBirthday: boolean
}

const CHOICES = { showPhone: true, showEmail: true, showCity: true, showBirthday: true } as const

@Injectable()
export class DirectoryService {
  constructor(private readonly prisma: PrismaService) {}

  async read(user: AuthUser): Promise<Directory> {
    const day = today()
    const [me, mine, entries] = await Promise.all([
      this.prisma.person.findUniqueOrThrow({ where: { id: user.personId }, select: { birthdate: true } }),
      this.prisma.directoryEntry.findUnique({ where: { userId: user.id }, select: CHOICES }),
      this.prisma.directoryEntry.findMany({
        where: listedWhere(day),
        select: { ...CHOICES, user: { select: { person: { select: SHOWN_SELECT } } } },
        orderBy: [{ user: { person: { lastName: 'asc' } } }, { user: { person: { firstName: 'asc' } } }, { userId: 'asc' }],
      }),
    ])
    return { mine, minor: isMinor(me.birthdate, day), people: entries.map(({ user, ...chosen }) => toDirectoryPerson(user.person, chosen)) }
  }

  async choose(user: AuthUser, { listed, ...choices }: DirectoryChoicesDto): Promise<Directory> {
    if (!listed) await this.prisma.directoryEntry.deleteMany({ where: { userId: user.id } })
    else {
      const { birthdate } = await this.prisma.person.findUniqueOrThrow({ where: { id: user.personId }, select: { birthdate: true } })
      if (isMinor(birthdate, today())) throw new ConflictException('L’annuaire est réservé aux personnes majeures.')
      await this.prisma.directoryEntry.upsert({ where: { userId: user.id }, create: { userId: user.id, ...choices }, update: choices })
    }
    return this.read(user)
  }
}

/** Open to every account. Only the person decides whether they appear: an admin cannot do it for them. */
@Controller('directory')
export class DirectoryController {
  constructor(private readonly service: DirectoryService) {}

  @VisibleAs()
  @Get()
  read(@CurrentUser() user: AuthUser) {
    return this.service.read(user)
  }

  // Read again each time the page opens: nobody is told.
  @Concerns(() => ({ id: { in: [] } }))
  @Put('me')
  choose(@CurrentUser() user: AuthUser, @Body() dto: DirectoryChoicesDto) {
    return this.service.choose(user, dto)
  }
}

@Module({ controllers: [DirectoryController], providers: [DirectoryService] })
export class DirectoryModule {}
