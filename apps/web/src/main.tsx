import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/figtree'
import './index.css'
import App from './App.tsx'
import { ViewAsBanner } from './auth/ViewAsBanner'
import { UpdateBanner } from './components/layout/UpdateBanner'
import { setupInstall } from './lib/install'
import { setupReminders } from './lib/reminders'
import { setupSession } from './lib/session'

setupInstall()
setupSession()
setupReminders()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ViewAsBanner />
      <App />
    </BrowserRouter>
    <UpdateBanner />
  </StrictMode>,
)
