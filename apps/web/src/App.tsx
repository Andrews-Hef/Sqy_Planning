import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AdminArea } from './app/AdminArea'
import { loadAdminRoutes } from './app/loadAdminRoutes'
import { DataGate } from './auth/DataGate'
import { InvitationPage } from './auth/InvitationPage'
import { LoginPage } from './auth/LoginPage'
import { PortalForm } from './portal/PortalForm'
import { PortalDirectory } from './portal/PortalDirectory'
import { PortalGive } from './portal/PortalGive'
import { PortalGroup, PortalGroups } from './portal/PortalGroups'
import { PortalHome } from './portal/PortalHome'
import { PortalLayout } from './portal/PortalLayout'
import { PortalAnnouncements } from './portal/PortalAnnouncements'
import { PortalEvents } from './portal/PortalEvents'
import { RequestDeskPage } from './portal/RequestDeskPage'
import { PortalSchedule } from './portal/PortalSchedule'
import { PublicPage } from './public/PublicPage'
import { sessionKey } from './lib/sessionKey'
import { useFocusKeeper } from './lib/useFocusKeeper'
import { useAppStore } from './store/useAppStore'
import { useAuthStore } from './store/useAuthStore'

export default function App() {
  const session = useAuthStore((s) => s.session)
  const { pathname } = useLocation()
  const isAdmin = session?.user.role === 'admin'
  const delegated = useAppStore((s) => s.permissions.length > 0)
  useFocusKeeper()

  // Fetched with the data, and at hand when an admin leaves the portal. AdminArea shows a failure.
  useEffect(() => {
    if (isAdmin) loadAdminRoutes().catch(() => undefined)
  }, [isAdmin])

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
    <DataGate key={sessionKey(session.user)}>
      <Routes>
        <Route path="portal" element={<PortalLayout />}>
          <Route index element={<PortalHome />} />
          <Route path="schedule" element={<PortalSchedule />} />
          <Route path="events" element={<PortalEvents />} />
          <Route path="groups" element={<PortalGroups />} />
          <Route path="groups/:groupId" element={<PortalGroup />} />
          <Route path="directory" element={<PortalDirectory />} />
          <Route path="give" element={<PortalGive />} />
          <Route path="forms/:formId" element={<PortalForm />} />
          <Route path="requests" element={<RequestDeskPage />} />
          <Route path="announcements" element={<PortalAnnouncements />} />
        </Route>
        {/* Everything else is the back office: members are sent to their portal. */}
        <Route path="*" element={isAdmin || delegated ? <AdminArea /> : <Navigate to="/portal" replace />} />
      </Routes>
    </DataGate>
  )
}
