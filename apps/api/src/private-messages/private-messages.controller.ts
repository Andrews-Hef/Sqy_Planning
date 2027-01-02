import { Body, Controller, Delete, Get, Header, HttpCode, Injectable, Module, Param, Post, Put, Query, UseGuards } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import type { AuthUser, PrivateMessageReport } from '@rassemble/shared'
import { CurrentUser, Roles } from '../auth/decorators'
import { Concerns, namedAudience } from '../realtime/audience'
import { RemindersModule } from '../reminders/reminders.controller'
import { NewPrivateMessageDto, PrivateBlockDto, PrivatePageDto, PrivateReadDto, PrivateReportDto } from './dto'
import { PrivateMessagesService } from './private-messages.service'

/** Per account: the whole room may share one address. */
@Injectable()
class AccountThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: { user: AuthUser }) {
    return Promise.resolve(req.user.id)
  }

  protected override getErrorMessage() {
    return Promise.resolve('Vous envoyez beaucoup de messages. Réessayez dans une minute.')
  }
}

/**
 * Open to every adult account, for their own conversations only. No @VisibleAs, no @Delegate, no @ForKeys here, and nothing of
 * it in /bootstrap but a number: a super-admin reads the reported messages, and no other.
 */
@Controller('private-messages')
export class PrivateMessagesController {
  constructor(private readonly service: PrivateMessagesService) {}

  @Header('cache-control', 'no-store')
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.service.list(user)
  }

  @Header('cache-control', 'no-store')
  @Get('contacts')
  contacts(@CurrentUser() user: AuthUser) {
    return this.service.contacts(user)
  }

  @Roles('admin')
  @Header('cache-control', 'no-store')
  @Get('reports')
  reports(@CurrentUser() user: AuthUser) {
    return this.service.reports(user)
  }

  @Concerns<PrivateMessageReport>(({ authorId }) => ({ role: 'admin', personId: { not: authorId } }))
  @Roles('admin')
  @Post('reports/:id/handle') @HttpCode(200)
  handle(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.handle(user, id)
  }

  @Header('cache-control', 'no-store')
  @Get(':id')
  page(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query() { before }: PrivatePageDto) {
    return this.service.page(user, id, before)
  }

  @UseGuards(AccountThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Concerns(namedAudience)
  @Post()
  send(@CurrentUser() user: AuthUser, @Body() dto: NewPrivateMessageDto) {
    return this.service.send(user, dto)
  }

  @Concerns(namedAudience)
  @Post(':id/read') @HttpCode(200)
  read(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() { upTo }: PrivateReadDto) {
    return this.service.read(user, id, upTo)
  }

  @Concerns(namedAudience)
  @Put(':id/block')
  block(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() { blocked }: PrivateBlockDto) {
    return this.service.block(user, id, blocked)
  }

  @Concerns(namedAudience)
  @Delete(':id/messages/:messageId')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('messageId') messageId: string) {
    return this.service.remove(user, id, messageId)
  }

  @Concerns(namedAudience)
  @Post(':id/messages/:messageId/report') @HttpCode(200)
  report(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('messageId') messageId: string, @Body() { reason = '' }: PrivateReportDto) {
    return this.service.report(user, id, messageId, reason)
  }
}

@Module({ imports: [RemindersModule], controllers: [PrivateMessagesController], providers: [PrivateMessagesService] })
export class PrivateMessagesModule {}
