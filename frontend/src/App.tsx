import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Routes, Route, Navigate, Link, useLocation } from 'react-router-dom'
import { CircleAlert, FlaskConical, LoaderCircle, MapPinOff } from 'lucide-react'
import { WalletProvider, useWallet } from '@/context/WalletContext'
import { Button } from '@/components/ui/button'
import LandingPage from '@/pages/LandingPage'

const MainApp = lazy(() => import('@/pages/MainApp'))
const RegisterProfile = lazy(() => import('@/components/app/RegisterProfile'))
const PatientDashboard = lazy(() => import('@/components/app/PatientDashboard'))
const DoctorInbox = lazy(() => import('@/components/app/DoctorInbox'))
const AuditTimeline = lazy(() => import('@/components/app/AuditTimeline'))

function Loading() {
  return (
    <main id="main" tabIndex={-1} className="grid min-h-[58vh] place-items-center">
      <p role="status" className="flex items-center gap-3 font-medium text-muted-foreground">
        <LoaderCircle className="h-6 w-6 animate-spin text-primary" aria-hidden="true" /> Loading demo…
      </p>
    </main>
  )
}

function Unavailable({ missing = false }: { missing?: boolean }) {
  const Icon = missing ? MapPinOff : CircleAlert
  return (
    <main id="main" tabIndex={-1} className="mx-auto grid min-h-[70vh] max-w-lg place-items-center px-4 py-10">
      <section className="panel space-y-4 text-center" role={missing ? undefined : 'alert'}>
        <span className="icon-tile"><Icon aria-hidden="true" /></span>
        <h1 className="text-2xl font-bold">{missing ? 'Page not found' : 'This screen couldn’t load'}</h1>
        <p className="hint">{missing ? 'Check the address or return to the demo.' :
          'Reload the demo and reconnect your wallet. Check Audit for any saved share before sending again.'}</p>
        {missing ? <Link to="/" className="text-link inline-block py-3">Return home</Link> :
          <Button onClick={() => window.location.reload()}>Reload demo</Button>}
      </section>
    </main>
  )
}

class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <Unavailable /> : this.props.children }
}

function ProtectedRoute() {
  const { connected, registered, identityKey, network } = useWallet()
  if (!connected || !identityKey) return <Navigate to="/" replace />
  // Changing accounts or networks unmounts private data and unfinished shares.
  const key = network + '/' + identityKey
  return registered ? <MainApp key={key} /> : <RegisterProfile key={key} />
}

function DefaultRedirect() {
  const { role } = useWallet()
  return <Navigate to={role === 'doctor' ? '/app/inbox' : '/app/share'} replace />
}

const pageNames: Record<string, string> = {
  '/': 'Synthetic files only', '/app': 'Wallet', '/app/share': 'Share', '/app/inbox': 'Inbox', '/app/audit': 'Audit',
}

function Pages() {
  const { pathname } = useLocation()
  const { registered, endingSoon } = useWallet()
  useEffect(() => {
    const name = !registered && pathname.startsWith('/app') ? 'Create profile' : pageNames[pathname] || 'Page not found'
    document.title = 'P2P Medical Demo | ' + name
    if (location.hash) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView()
      return
    }
    if (pathname !== '/') document.getElementById('main')?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, registered])

  return (
    <>
      {endingSoon && <p role="status" className="bg-amber-100 px-4 py-3 text-center text-sm font-semibold text-amber-950">
        Your session ends in less than two minutes. Unsent files and selections will be cleared.
      </p>}
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/app" element={<ProtectedRoute />}>
          <Route index element={<DefaultRedirect />} />
          <Route path="share" element={<PatientDashboard />} />
          <Route path="inbox" element={<DoctorInbox />} />
          <Route path="audit" element={<AuditTimeline />} />
        </Route>
        <Route path="*" element={<Unavailable missing />} />
      </Routes>
    </>
  )
}

export default function App() {
  return (
    <WalletProvider>
      <a className="skip-link" href="#main">Skip to content</a>
      <aside aria-label="Demo warning" className="demo-strip">
        <FlaskConical aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span><strong>Demo only</strong><span aria-hidden="true" className="px-2 opacity-60">·</span>Use synthetic files and names. Never enter real patient data.</span>
      </aside>
      <ScreenBoundary>
        <Suspense fallback={<Loading />}><Pages /></Suspense>
      </ScreenBoundary>
    </WalletProvider>
  )
}
