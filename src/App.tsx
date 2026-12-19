import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { CalendarPage } from './modules/calendar/CalendarPage'
import { CheckInPage } from './modules/calendar/CheckInPage'
import { GroupDetailPage } from './modules/groups/GroupDetailPage'
import { GroupsPage } from './modules/groups/GroupsPage'
import { HomePage } from './modules/home/HomePage'
import { PeoplePage } from './modules/people/PeoplePage'
import { PersonDetailPage } from './modules/people/PersonDetailPage'
import { ModulePlaceholder } from './modules/placeholder/ModulePlaceholder'
import { PlanPage } from './modules/services/PlanPage'
import { ServicesPage } from './modules/services/ServicesPage'
import { PortalPage } from './portal/PortalPage'

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="people" element={<PeoplePage />} />
        <Route path="people/:personId" element={<PersonDetailPage />} />
        <Route path="services" element={<ServicesPage />} />
        <Route path="services/plans/:planId" element={<PlanPage />} />
        <Route path="groups" element={<GroupsPage />} />
        <Route path="groups/:groupId" element={<GroupDetailPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="calendar/check-in" element={<CheckInPage />} />
        <Route path="giving" element={<ModulePlaceholder id="giving" />} />
      </Route>
      <Route path="portal" element={<PortalPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
