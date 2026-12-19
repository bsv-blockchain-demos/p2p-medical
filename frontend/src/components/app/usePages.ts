import { useCallback, useEffect, useRef, useState } from 'react'
import type { Page } from '@/services/types'

type Phase = 'loading' | 'more' | 'ready' | 'failed' | 'failed-more'

// A failed refresh keeps its rows. A failed append also keeps the exact cursor for retry.
export function usePages<T>(fetchPage: (cursor?: string) => Promise<Page<T>>) {
  const [items, setItems] = useState<T[]>([])
  const [cursor, setCursor] = useState<string>()
  const [loadedAt, setLoadedAt] = useState<number>()
  const [phase, setPhase] = useState<Phase>('loading')
  const request = useRef(0)

  const load = useCallback(async (after?: string) => {
    const id = ++request.current
    setPhase(after ? 'more' : 'loading')
    try {
      const page = await fetchPage(after)
      if (id !== request.current) return
      setItems(previous => after ? [...previous, ...page.items] : page.items)
      setCursor(page.nextCursor)
      if (!after) setLoadedAt(Date.now())
      setPhase('ready')
    } catch {
      if (id === request.current) setPhase(after ? 'failed-more' : 'failed')
    }
  }, [fetchPage])

  useEffect(() => {
    // A change of date range is a new query. Keep the controls mounted and focused.
    setItems([])
    setLoadedAt(undefined)
    setCursor(undefined)
    void load()
    return () => { request.current++ }
  }, [load])

  return { items, cursor, phase, loading: phase === 'loading' || phase === 'more', loadedAt, load }
}

// A keyboard user should continue at the first new result, even when the last
// page replaces the Load more button. Never take focus back from another field.
export function usePageFocus(phase: Phase) {
  const next = useRef<{ index: number, button: HTMLButtonElement }>()
  const first = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const request = next.current
    if (!request || phase === 'more') return
    next.current = undefined
    if (phase === 'ready' && (document.activeElement === request.button || document.activeElement === document.body)) {
      first.current?.focus()
    }
    first.current = null
  }, [phase])

  return {
    remember(button: HTMLButtonElement, count: number) {
      if (document.activeElement === button) next.current = { index: count, button }
    },
    mark(index: number, item: HTMLElement | null) {
      if (next.current?.index === index) first.current = item
    },
  }
}

// Browsers cap timer delays. Shares can last up to ten years.
export function useExpiry(expiresAt: number | undefined) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!expiresAt || expiresAt <= now) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(2_000_000_000, expiresAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [expiresAt, now])
  return expiresAt != null && expiresAt <= now
}
