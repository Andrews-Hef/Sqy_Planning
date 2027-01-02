import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AdminArea } from './app/AdminArea'
import { loadAdminRoutes } from './app/loadAdminRoutes'
import { DataGate } from './auth/DataGate'
import { InvitationPage } from './auth/InvitationPage'
import { LoginPage } from './auth/LoginPage'
import { SignUpPage } from './auth/SignUpPage'
import { LivePage } from './modules/services/LivePage'
import { PortalMessages } from './portal/messages/PortalMessages'
import { PortalForm } from './portal/PortalForm'
import { PortalDirectory } from './portal/PortalDirectory'
import { PortalGive } from './portal/PortalGive'
import { PortalGroup, PortalGroups } from './portal/PortalGroups'
import { PortalHome } from './portal/PortalHome'
import { PortalLayout } from './portal/PortalLayout'
import { PortalAgenda } from './portal/PortalAgenda'
import { PortalNews } from './portal/PortalNews'
import { RequestDeskPage } from './portal/RequestDeskPage'
import { PublicPage } from './public/PublicPage'
import { sessionKey } from './lib/sessionKey'
import { useFocusKeeper } from './lib/useFocusKeeper'
import { useAppStore } from './store/useAppStore'
import { useCurrentUser } from './store/useAuthStore'

export default function App() {
  const user = useCurrentUser()
  const { pathname } = useLocation()
  const isAdmin = user?.role === 'admin'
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

  if (!user) {
    return (
      <Routes>
        <Route path="inscription" element={<SignUpPage />} />
        <Route path="*" element={<LoginPage />} />
      </Routes>
    )
  }

  return (
    <DataGate key={sessionKey(user)}>
      <Routes>
        <Route path="portal" element={<PortalLayout />}>
          <Route index element={<PortalHome />} />
          <Route path="agenda" element={<PortalAgenda />} />
          <Route path="news" element={<PortalNews />} />
          <Route path="groups" element={<PortalGroups />} />
          <Route path="groups/:groupId" element={<PortalGroup />} />
          <Route path="directory" element={<PortalDirectory />} />
          <Route path="messages/:personId?" element={<PortalMessages />} />
          <Route path="give" element={<PortalGive />} />
          <Route path="forms/:formId" element={<PortalForm />} />
          <Route path="requests" element={<RequestDeskPage />} />
          {/* Former addresses: bookmarks, and notifications sent to a device not updated yet. */}
          <Route path="schedule" element={<Navigate to="/portal/agenda" replace />} />
          <Route path="announcements" element={<Navigate to="/portal/news" replace />} />
          <Route path="events" element={<Navigate to="/portal/news?show=events" replace />} />
        </Route>
        {/* Outside both shells: the whole screen, for leaders and watchers alike. */}
        <Route path="live/:planId" element={<LivePage />} />
        {/* Everything else is the back office: members are sent to their portal. */}
        <Route path="*" element={isAdmin || delegated ? <AdminArea /> : <Navigate to="/portal" replace />} />
      </Routes>
    </DataGate>
  )
}
