import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AdminArea } from './app/AdminArea'
import { loadAdminRoutes } from './app/loadAdminRoutes'
import { DataGate } from './auth/DataGate'
import { InvitationPage } from './auth/InvitationPage'
import { LoginPage } from './auth/LoginPage'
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

export default function App() {
  const session = useAuthStore((s) => s.session)
  const clear = useAppStore((s) => s.clear)
  const { pathname } = useLocation()
  const isAdmin = session?.user.role === 'admin'

  // Never show one user's data to the next one on the same browser.
  useEffect(() => {
    if (!session) clear()
  }, [session, clear])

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
    <DataGate key={session.user.id}>
      <Routes>
        <Route path="portal" element={<PortalLayout />}>
          <Route index element={<PortalHome />} />
          <Route path="schedule" element={<PortalSchedule />} />
          <Route path="events" element={<PortalEvents />} />
          <Route path="groups" element={<PortalGroups />} />
          <Route path="groups/:groupId" element={<PortalGroup />} />
          <Route path="give" element={<PortalGive />} />
          <Route path="announcements" element={<PortalAnnouncements />} />
        </Route>
        {/* Everything else is the back office: members are sent to their portal. */}
        <Route path="*" element={isAdmin ? <AdminArea /> : <Navigate to="/portal" replace />} />
      </Routes>
    </DataGate>
  )
}
