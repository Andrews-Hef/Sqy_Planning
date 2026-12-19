import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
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
        <Route path="groups" element={<ModulePlaceholder id="groups" />} />
        <Route path="calendar" element={<ModulePlaceholder id="calendar" />} />
        <Route path="giving" element={<ModulePlaceholder id="giving" />} />
      </Route>
      <Route path="portal" element={<PortalPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
