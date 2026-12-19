import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useOutletContext } from 'react-router-dom'
import AppHeader from '@/components/app/AppHeader'
import { getInboxCount } from '@/services/tokens'

interface InboxContext {
  refreshCount: () => void
}

export function useInbox() {
  return useOutletContext<InboxContext>()
}

export default function MainApp() {
  const { pathname } = useLocation()
  const [count, setCount] = useState<number | null>()
  const request = useRef(0)
  const refreshCount = useCallback(() => {
    const id = ++request.current
    void getInboxCount().then(
      next => { if (id === request.current) setCount(next) },
      () => { if (id === request.current) setCount(null) },
    )
  }, [])

  useEffect(() => {
    refreshCount()
    return () => { request.current++ }
  }, [refreshCount, pathname])

  return (
    <>
      <AppHeader inboxCount={count ?? undefined} countUnavailable={count === null} refreshCount={refreshCount} />
      <main id="main" tabIndex={-1} className="app-width pb-16 pt-6 sm:pt-9 lg:pt-10">
        <Outlet context={{ refreshCount }} />
      </main>
    </>
  )
}
