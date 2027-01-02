import { Controller, Get, Module } from '@nestjs/common'
import { AnnouncementsModule } from './announcements/announcements.controller'
import { AccessRolesModule } from './access-roles/access-roles.controller'
import { AccountRequestsModule } from './account-requests/account-requests.controller'
import { AccountsModule } from './accounts/accounts.controller'
import { AuthModule } from './auth/auth.module'
import { Public } from './auth/decorators'
import { BootstrapModule } from './bootstrap/bootstrap.controller'
import { CalendarModule } from './calendar/calendar.controller'
import { DepartmentRequestsModule } from './department-requests/department-requests.controller'
import { EventRequestsModule } from './event-requests/event-requests.controller'
import { FormsModule } from './forms/forms.controller'
import { GivingModule } from './giving/giving.controller'
import { GroupsModule } from './groups/groups.controller'
import { HeadcountsModule } from './headcounts/headcounts.controller'
import { JournalModule } from './journal/journal.controller'
import { ListChoicesModule } from './list-choices/list-choices.controller'
import { OrganizationModule } from './organization/organization.controller'
import { AutomationsModule } from './automations/automations.controller'
import { ExternalModule } from './external/external.module'
import { FilesModule } from './files/files.controller'
import { DirectoryModule } from './directory/directory.controller'
import { PastoralModule } from './pastoral/pastoral.controller'
import { PathwaysModule } from './pathways/pathways.controller'
import { PeopleModule } from './people/people.controller'
import { PrivateMessagesModule } from './private-messages/private-messages.controller'
import { PrismaModule, PrismaService } from './prisma/prisma.service'
import { RealtimeModule } from './realtime/realtime.gateway'
import { RemindersModule } from './reminders/reminders.controller'
import { ServicesModule } from './services/plans.controller'
import { StatsModule } from './stats/stats.controller'
import { TasksModule } from './tasks/tasks.controller'

@Controller('health')
class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Used by Docker's healthcheck: checks that the database answers. */
  @Public()
  @Get()
  async check() {
    await this.prisma.$queryRaw`SELECT 1`
    return { status: 'ok' }
  }
}

@Module({
  imports: [PrismaModule, AuthModule, AccountsModule, AccountRequestsModule, AccessRolesModule, RealtimeModule, BootstrapModule, OrganizationModule, PeopleModule, ServicesModule, GroupsModule, CalendarModule, HeadcountsModule, GivingModule, AnnouncementsModule, EventRequestsModule, DepartmentRequestsModule, PrivateMessagesModule, TasksModule, AutomationsModule, DirectoryModule, FilesModule, FormsModule, PastoralModule, PathwaysModule, JournalModule, ListChoicesModule, StatsModule, RemindersModule, ExternalModule],
  controllers: [HealthController],
})
export class AppModule {}
