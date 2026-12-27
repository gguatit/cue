import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import './index.css'
import Landing, { LegalPage } from './Landing.tsx'
import { SiteProvider } from './i18n.tsx'

function Root() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/'
  if (path === '/privacy') return <LegalPage kind="privacy" />
  if (path === '/terms') return <LegalPage kind="terms" />
  if (path === '/legal') return <LegalPage kind="legal" />
  return <Landing />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SiteProvider>
      <Root />
    </SiteProvider>
  </StrictMode>,
)
