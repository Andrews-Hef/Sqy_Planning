import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/figtree'
import './index.css'
import App from './App.tsx'
import { UpdateBanner } from './components/layout/UpdateBanner'
import { setupInstall } from './lib/install'
import { setupSession } from './lib/session'

setupInstall()
setupSession()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
    <UpdateBanner />
  </StrictMode>,
)
