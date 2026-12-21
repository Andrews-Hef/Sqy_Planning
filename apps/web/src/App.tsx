import { useEffect } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { DataGate } from './auth/DataGate'
import { InvitationPage } from './auth/InvitationPage'
import { LoginPage } from './auth/LoginPage'
import { AppLayout } from './components/layout/AppLayout'
import { AnnouncementsPage } from './modules/announcements/AnnouncementsPage'
import { CalendarPage } from './modules/calendar/CalendarPage'
import { CheckInPage } from './modules/calendar/CheckInPage'
import { EventRequestsPage } from './modules/calendar/EventRequestsPage'
import { EventRegistrationsPage } from './modules/calendar/EventRegistrationsPage'
import { HeadcountsPage } from './modules/calendar/HeadcountsPage'
import { ResourcesPage } from './modules/calendar/ResourcesPage'
import { GivingPage } from './modules/giving/GivingPage'
import { GroupDetailPage } from './modules/groups/GroupDetailPage'
import { GroupsPage } from './modules/groups/GroupsPage'
import { HomePage } from './modules/home/HomePage'
import { PeoplePage } from './modules/people/PeoplePage'
import { PersonDetailPage } from './modules/people/PersonDetailPage'
import { PlanPage } from './modules/services/PlanPage'
import { ServicesGridPage } from './modules/services/ServicesGridPage'
import { ServicesPage } from './modules/services/ServicesPage'
import { ServicesSetupPage } from './modules/services/ServicesSetupPage'
import { SongReportPage } from './modules/services/SongReportPage'
import { SongsPage } from './modules/services/SongsPage'
import { JournalPage } from './modules/settings/JournalPage'
import { SettingsPage } from './modules/settings/SettingsPage'
import { PortalGive } from './portal/PortalGive'
import { PortalGroup, PortalGroups } from './portal/PortalGroups'
import { PortalHome } from './portal/PortalHome'
import { PortalLayout } from './portal/PortalLayout'
import { PortalAnnouncements } from './portal/PortalAnnouncements'
import { PortalEvents } from './portal/PortalEvents'
import { PortalSchedule } from './portal/PortalSchedule'
import { PublicPage } from './public/PublicPage'
import { useAppStore } from './store/useAppStore'
import { useAuthStore } from './store/useAuthStore'

/** Back-office routes are for admins; members are sent to their portal. */
function RequireAdmin() {
  const isAdmin = useAuthStore((s) => s.session?.user.role === 'admin')
  return isAdmin ? <Outlet /> : <Navigate to="/portal" replace />
}

export default function App() {
  const session = useAuthStore((s) => s.session)
  const clear = useAppStore((s) => s.clear)
  const { pathname } = useLocation()

  // Never show one user's data to the next one on the same browser.
  useEffect(() => {
    if (!session) clear()
  }, [session, clear])

  // Invitation / reset links work whether someone is signed in on this browser or not.
  if (pathname.startsWith('/invitation/')) {
    return (
      <Routes>
        <Route path="invitation/:token" element={<InvitationPage />} />
      </Routes>
    )
  }

  // Public page: same content for everyone, signed in or not.
  if (/^\/bienvenue\/?$/.test(pathname)) return <PublicPage />

  if (!session) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    )
  }

  return (
    <DataGate key={session.user.id}>
      <Routes>
        <Route element={<RequireAdmin />}>
          <Route element={<AppLayout />}>
            <Route index element={<HomePage />} />
            <Route path="people" element={<PeoplePage />} />
            <Route path="people/:personId" element={<PersonDetailPage />} />
            <Route path="services" element={<ServicesPage />} />
            <Route path="services/plans/:planId" element={<PlanPage />} />
            <Route path="services/grid" element={<ServicesGridPage />} />
            <Route path="services/songs" element={<SongsPage />} />
            <Route path="services/songs/report" element={<SongReportPage />} />
            <Route path="services/setup" element={<ServicesSetupPage />} />
            <Route path="groups" element={<GroupsPage />} />
            <Route path="groups/:groupId" element={<GroupDetailPage />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="calendar/check-in" element={<CheckInPage />} />
            <Route path="calendar/headcounts" element={<HeadcountsPage />} />
            <Route path="calendar/resources" element={<ResourcesPage />} />
            <Route path="calendar/requests" element={<EventRequestsPage />} />
            <Route path="calendar/events/:eventId" element={<EventRegistrationsPage />} />
            <Route path="giving" element={<GivingPage />} />
            <Route path="announcements" element={<AnnouncementsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="settings/journal" element={<JournalPage />} />
          </Route>
        </Route>
        <Route path="portal" element={<PortalLayout />}>
          <Route index element={<PortalHome />} />
          <Route path="schedule" element={<PortalSchedule />} />
          <Route path="events" element={<PortalEvents />} />
          <Route path="groups" element={<PortalGroups />} />
          <Route path="groups/:groupId" element={<PortalGroup />} />
          <Route path="give" element={<PortalGive />} />
          <Route path="announcements" element={<PortalAnnouncements />} />
        </Route>
        <Route path="*" element={<Navigate to={session.user.role === 'admin' ? '/' : '/portal'} replace />} />
      </Routes>
    </DataGate>
  )
}
