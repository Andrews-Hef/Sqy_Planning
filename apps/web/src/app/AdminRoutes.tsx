import { Navigate, Route, Routes } from 'react-router-dom'
import { DelegatedPerson } from '../modules/people/DelegatedPerson'
import { useAppStore } from '../store/useAppStore'
import { WORKSPACES } from './delegations'
import { useAccess } from './useAccess'
import { AppLayout } from '../components/layout/AppLayout'
import { AnnouncementsPage } from '../modules/announcements/AnnouncementsPage'
import { CalendarPage } from '../modules/calendar/CalendarPage'
import { CheckInPage } from '../modules/calendar/CheckInPage'
import { EventRequestsPage } from '../modules/calendar/EventRequestsPage'
import { EventRegistrationsPage } from '../modules/calendar/EventRegistrationsPage'
import { HeadcountsPage } from '../modules/calendar/HeadcountsPage'
import { ResourcesPage } from '../modules/calendar/ResourcesPage'
import { FormDetailPage } from '../modules/forms/FormDetailPage'
import { FormEditPage } from '../modules/forms/FormEditPage'
import { FormsPage } from '../modules/forms/FormsPage'
import { GivingPage } from '../modules/giving/GivingPage'
import { GroupDetailPage } from '../modules/groups/GroupDetailPage'
import { GroupsPage } from '../modules/groups/GroupsPage'
import { HomePage } from '../modules/home/HomePage'
import { PastoralPage } from '../modules/people/pastoral/PastoralPage'
import { PathwaysPage } from '../modules/people/pathways/PathwaysPage'
import { InactivePage } from '../modules/people/InactivePage'
import { PeoplePage } from '../modules/people/PeoplePage'
import { PersonDetailPage } from '../modules/people/PersonDetailPage'
import { StatsPage } from '../modules/people/StatsPage'
import { PlanPage } from '../modules/services/PlanPage'
import { ServicesGridPage } from '../modules/services/ServicesGridPage'
import { ServicesPage } from '../modules/services/ServicesPage'
import { ServicesSetupPage } from '../modules/services/ServicesSetupPage'
import { SongReportPage } from '../modules/services/SongReportPage'
import { SongsPage } from '../modules/services/SongsPage'
import { AccountRequestsPage } from '../modules/settings/accountRequests/AccountRequestsPage'
import { JournalPage } from '../modules/settings/JournalPage'
import { PrivateReportsPage } from '../modules/settings/privateReports/PrivateReportsPage'
import { RequestSettingsPage } from '../modules/settings/RequestSettingsPage'
import { SettingsPage } from '../modules/settings/SettingsPage'
import { AutomationsPage } from '../modules/tasks/AutomationsPage'
import { TasksPage } from '../modules/tasks/TasksPage'

/** Every page of the back office. Loaded by AdminArea, for admins only. */
export default function AdminRoutes() {
  const { full, can } = useAccess()
  const permissions = useAppStore((s) => s.permissions)
  const first = permissions.map((permission) => WORKSPACES[permission]?.path).find(Boolean) ?? '/portal'
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={full ? <HomePage /> : <Navigate to={first} replace />} />
        {can('people') && <Route path="people" element={<PeoplePage />} />}
        {can('stats') && <Route path="people/stats" element={<StatsPage />} />}
        {can('pathways') && <Route path="people/pathways" element={<PathwaysPage />} />}
        {can('pastoral') && <Route path="people/notes" element={<PastoralPage />} />}
        {full && <Route path="people/inactive" element={<InactivePage />} />}
        {can('people') && <Route path="people/:personId" element={full ? <PersonDetailPage /> : <DelegatedPerson />} />}
        {can('planning') && <Route path="services" element={<ServicesPage />} />}
        {can('planning') && <Route path="services/plans/:planId" element={<PlanPage />} />}
        {can('planning') && <Route path="services/grid" element={<ServicesGridPage />} />}
        {can('songs') && <Route path="services/songs" element={<SongsPage />} />}
        {can('songs') && <Route path="services/songs/report" element={<SongReportPage />} />}
        {can('teams') && <Route path="services/setup" element={<ServicesSetupPage />} />}
        {full && <Route path="groups" element={<GroupsPage />} />}
        {full && <Route path="groups/:groupId" element={<GroupDetailPage />} />}
        {(can('events') || can('attendance')) && <Route path="calendar" element={<CalendarPage />} />}
        {can('attendance') && <Route path="calendar/check-in" element={<CheckInPage />} />}
        {can('attendance') && <Route path="calendar/headcounts" element={<HeadcountsPage />} />}
        {can('events') && <Route path="calendar/resources" element={<ResourcesPage />} />}
        {can('events') && <Route path="calendar/requests" element={<EventRequestsPage />} />}
        {(can('events') || can('attendance')) && <Route path="calendar/events/:eventId" element={<EventRegistrationsPage />} />}
        {can('giving') && <Route path="giving" element={<GivingPage />} />}
        {can('announcements') && <Route path="announcements" element={<AnnouncementsPage />} />}
        {can('forms') && <Route path="forms" element={<FormsPage />} />}
        {can('forms') && <Route path="forms/new" element={<FormEditPage />} />}
        {can('forms') && <Route path="forms/:formId" element={<FormDetailPage />} />}
        {can('forms') && <Route path="forms/:formId/edit" element={<FormEditPage />} />}
        {full && <Route path="tasks/automations" element={<AutomationsPage />} />}
        {full && <Route path="tasks" element={<TasksPage />} />}
        {full && <Route path="settings" element={<SettingsPage />} />}
        {full && <Route path="settings/accounts" element={<AccountRequestsPage />} />}
        {full && <Route path="settings/reports" element={<PrivateReportsPage />} />}
        {full && <Route path="settings/requests" element={<RequestSettingsPage />} />}
        {full && <Route path="settings/journal" element={<JournalPage />} />}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
