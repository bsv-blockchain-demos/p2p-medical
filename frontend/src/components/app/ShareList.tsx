import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, ChevronRight, CircleAlert, Clock3, Eye, History,
  Inbox, LoaderCircle, RefreshCw, Search, SearchX,
} from 'lucide-react'
import { useWallet } from '@/context/WalletContext'
import { useInbox } from '@/pages/MainApp'
import { cn, formatTimestamp, truncateKey } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { queryShares, resolveNames } from '@/services/tokens'
import type { MedicalToken } from '@/services/types'
import ImageViewer from './ImageViewer'
import { useExpiry, usePageFocus, usePages } from './usePages'

type Kind = 'inbox' | 'audit'
type Row = { token: MedicalToken, names: Map<string, string> | null }

function EmptyList({ inbox, filtered, period, more, reset }: {
  inbox: boolean, filtered: boolean, period: number, more: boolean, reset: () => void
}) {
  const { role } = useWallet()
  const showAudit = inbox && role === 'doctor'
  const Icon = filtered ? SearchX : inbox ? Inbox : History
  const title = filtered ? 'No matches in the loaded shares.' : inbox ? 'No pending files.'
    : period ? 'No activity in this period.' : 'No shares yet.'
  const message = filtered
    ? more ? 'Load more shares to search further, or clear your filters.' : 'Try a different name, key or date range.'
    : period ? 'Choose a longer date range to see older activity.'
    : showAudit ? 'Refresh when someone sends a file. You can reopen files with a view report in Audit.'
    : inbox ? 'Only demo doctors receive files. As a patient, you can share a sample with a doctor.'
    : 'Once you send or receive a file, its details and reported views will appear here.'
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-5 py-12 text-center sm:py-16">
      <div className="mb-5 grid h-20 w-20 place-items-center rounded-full border border-dashed border-primary/30 bg-secondary/50">
        <div className="grid h-14 w-14 place-items-center rounded-full bg-secondary text-primary">
          <Icon aria-hidden="true" className="h-7 w-7" strokeWidth={1.7} />
        </div>
      </div>
      <h2 className="text-lg font-semibold tracking-tight"><span role="status">{title}</span></h2>
      <p className="hint mt-1.5">{message}</p>
      {filtered || period > 0 ? <Button variant="outline" className="mt-5" onClick={reset}>Clear filters</Button> : (
        <Link to={showAudit ? '/app/audit' : '/app/share'}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-primary hover:underline">
          {showAudit ? 'Open audit trail' : 'Share a demo file'} <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      )}
    </div>
  )
}

const columns = 'md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_8.75rem] md:items-center md:gap-4'
const gutter = 'px-4 sm:px-6'

function RecordRow({ row, inbox, outgoing, onView, buttonRef }: {
  row: Row, inbox: boolean, outgoing: boolean, onView: () => void, buttonRef: (el: HTMLButtonElement | null) => void
}) {
  const { token, names } = row
  const expired = useExpiry(token.expiresAt)
  const viewed = token.status === 'decrypted'
  const peer = outgoing ? token.recipientKey : token.senderKey
  const Icon = outgoing ? ArrowUpRight : ArrowDownLeft
  const label = 'share-' + token.shareId
  return (
    <li className={cn(columns, gutter, 'space-y-3 py-4 transition-colors hover:bg-muted/50 focus-within:bg-muted/50 md:space-y-0')}>
      <div id={label} className="flex min-w-0 items-center gap-3">
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full',
          outgoing ? 'bg-secondary text-primary' : 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200')}>
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[0.9375rem] font-semibold leading-snug [overflow-wrap:anywhere]">
            <span className="font-normal text-muted-foreground">{outgoing ? 'To' : 'From'} </span>
            <bdi>{names?.get(peer) || 'Wallet'}</bdi>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <code dir="ltr" title={peer}>{truncateKey(peer, 6)}</code>
            <span title={token.shareId}>
              <span className="sr-only">Share </span>ID <code dir="ltr">{token.shareId.slice(0, 8)}</code>
            </span>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 text-sm md:block">
        <span className="text-muted-foreground md:sr-only">{inbox ? 'Received' : 'Latest activity'}</span>
        <time dateTime={new Date(token.timestamp).toISOString()}>{formatTimestamp(token.timestamp)}</time>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm md:justify-start">
        {inbox ? (
          <>
            <span className="text-muted-foreground md:sr-only">Requested expiry</span>
            {!expired && <time dateTime={new Date(token.expiresAt).toISOString()}>{formatTimestamp(token.expiresAt)}</time>}
          </>
        ) : viewed ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
            <Eye aria-hidden="true" className="h-3.5 w-3.5" /> View reported
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
            <Clock3 aria-hidden="true" className="h-3.5 w-3.5" /> No views reported
          </span>
        )}
        {expired && <span className="font-medium text-amber-800 dark:text-amber-200">Expired</span>}
      </div>
      <Button id={'view-' + token.shareId} aria-describedby={label} variant="outline" ref={buttonRef}
        className="w-full gap-1.5 px-3 text-primary md:justify-self-end" onClick={onView}>
        View details <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    </li>
  )
}

function LoadingRows() {
  return (
    <div role="status">
      <span className="sr-only">Loading shares…</span>
      <div aria-hidden="true" className="divide-y motion-safe:animate-pulse">
        {[1, 2, 3].map(n => (
          <div key={n} className={cn(gutter, 'flex items-center gap-3 py-5')}>
            <div className="h-10 w-10 rounded-full bg-muted" />
            <div className="flex-1 space-y-2">
              <div className="h-3 max-w-40 rounded-full bg-muted" />
              <div className="h-2.5 max-w-24 rounded-full bg-muted" />
            </div>
            <div className="hidden h-10 w-32 rounded-lg bg-muted sm:block" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function ShareList({ kind }: { kind: Kind }) {
  const { identityKey } = useWallet()
  const { refreshCount } = useInbox()
  const [selected, setSelected] = useState<Row>()
  const [period, setPeriod] = useState(0)
  const [status, setStatus] = useState('all')
  const [search, setSearch] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const inbox = kind === 'inbox'
  const name = inbox ? 'Inbox' : 'Audit'
  const since = useRef<number>()
  const fetchPage = useCallback(async (cursor?: string) => {
    if (!cursor) since.current = period ? Date.now() - period * 86_400_000 : undefined
    const page = await queryShares(kind, cursor, since.current)
    const keys = [...new Set(page.items.flatMap(item => [item.senderKey, item.recipientKey]))]
    const names = keys.length ? await resolveNames(keys).catch(() => null) : new Map<string, string>()
    return { items: page.items.map(token => ({ token, names })), nextCursor: page.nextCursor }
  }, [kind, period])
  const { items, cursor, loading, phase, loadedAt, load } = usePages(fetchPage)
  const focus = usePageFocus(phase)
  const refresh = useCallback(() => {
    void load()
    refreshCount()
  }, [load, refreshCount])

  // Browser Back and the in-app back button share a history entry. Keep wallet data out of the URL and history.
  const detail = location.state?.showShare === kind ? selected : undefined
  const openedId = useRef<string>()
  const changed = useRef(false)
  useEffect(() => {
    if (detail) {
      openedId.current = detail.token.shareId
    } else if (openedId.current) {
      const previous = document.getElementById('view-' + openedId.current)
      openedId.current = undefined
      if (changed.current) {
        changed.current = false
        heading.current?.focus()
        refresh()
      } else {
        const target = previous ?? heading.current
        target?.focus()
      }
    }
  }, [detail, refresh])

  if (detail) {
    return (
      <ImageViewer token={detail.token} names={detail.names ?? new Map()} backLabel={'Back to ' + name}
        onChange={() => { changed.current = true }} onBack={() => navigate(-1)} />
    )
  }

  const query = search.trim().toLowerCase()
  const hasFilters = !!query || status !== 'all' || period !== 0
  const filtered = items.filter(({ token, names }) => {
    if (status !== 'all' && token.status !== status) return false
    return [token.shareId, token.senderKey, token.recipientKey, token.proof?.txid,
      names?.get(token.senderKey), names?.get(token.recipientKey)]
      .some(field => field?.toLowerCase().includes(query))
  })
  function reset() {
    setSearch('')
    setStatus('all')
    setPeriod(0)
    searchInput.current?.focus()
  }

  return (
    <div className="space-y-6">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2">
        <h1 ref={heading} tabIndex={-1} className="page-heading">{inbox ? 'Inbox' : 'Audit trail'}</h1>
        <p className="page-subtitle col-span-2 row-start-2 sm:col-span-1">
          {inbox ? 'Incoming files awaiting a view report. Refresh to check for new shares.'
            : 'Sent and received files, ordered by the latest share or view report.'}
        </p>
        <Button variant="outline" className="col-start-2 row-start-1 gap-2 sm:row-span-2" onClick={refresh} disabled={loading}>
          <RefreshCw aria-hidden="true" className={cn('h-4 w-4', phase === 'loading' && 'motion-safe:animate-spin')} />
          {phase === 'loading' && loadedAt ? 'Refreshing…' : 'Refresh'}
        </Button>
      </header>

      <section className="panel overflow-hidden p-0 sm:p-0" aria-label={inbox ? 'Pending files' : 'Share activity'}>
        {!inbox && (
          <div className={cn(gutter, 'grid gap-4 border-b py-5 sm:grid-cols-2 lg:grid-cols-[2fr_1.1fr_1fr]')}>
            <label className="min-w-0 text-sm font-semibold sm:col-span-2 lg:col-span-1">
              Search loaded shares
              <span className="relative mt-2 block">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input type="search" className="pl-9 font-normal" ref={searchInput} value={search} autoComplete="off"
                  placeholder="Name, key or ID" title="Search by name, wallet key, share ID or transaction ID" onChange={e => setSearch(e.target.value)} />
              </span>
            </label>
            <label className="min-w-0 text-sm font-semibold">
              View reports
              <Select className="mt-2 font-normal" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="all">All shares</option>
                <option value="encrypted">No views reported</option>
                <option value="decrypted">View reported</option>
              </Select>
            </label>
            <label className="min-w-0 text-sm font-semibold">
              Latest activity
              <Select className="mt-2 font-normal" value={period} onChange={e => setPeriod(Number(e.target.value))}>
                <option value={0}>All time</option>
                {[7, 30, 90].map(days => <option key={days} value={days}>Last {days} days</option>)}
              </Select>
            </label>
          </div>
        )}

        {phase === 'failed' && (
          <div role="alert" className="error-note m-4 flex flex-wrap items-center justify-between gap-2 sm:m-6">
            <p className="flex flex-1 basis-56 items-start gap-2">
              <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Could not load {name}. {loadedAt && 'Previously loaded results may be out of date.'}</span>
            </p>
            <Button variant="outline" onClick={refresh}>Retry refresh</Button>
          </div>
        )}
        {items.some(row => !row.names) && (
          <p role="status" className="info-note m-4 sm:m-6">Names unavailable. Check the wallet keys or refresh.</p>
        )}
        {phase === 'loading' && !loadedAt && <LoadingRows />}
        {!filtered.length && phase === 'ready' && (
          <EmptyList inbox={inbox} filtered={!!query || status !== 'all'} period={period} more={!!cursor} reset={reset} />
        )}
        {!!filtered.length && (
          <>
            <div aria-hidden="true" className={cn(columns, gutter, 'hidden border-b bg-muted/60 py-3 text-xs font-semibold text-muted-foreground')}>
              <span>{inbox ? 'Sender' : 'Wallet'}</span>
              <span>{inbox ? 'Received' : 'Latest activity'}</span>
              <span>{inbox ? 'Requested expiry' : 'View reports'}</span>
            </div>
            <ul className="divide-y" aria-label={name} aria-busy={loading}>
              {filtered.map((row, index) => (
                <RecordRow key={row.token.shareId} row={row} inbox={inbox} outgoing={row.token.senderKey === identityKey}
                  buttonRef={el => focus.mark(index, el)}
                  onView={() => {
                    setSelected(row)
                    void navigate('.', { state: { showShare: kind } })
                  }} />
              ))}
            </ul>
          </>
        )}
        {loadedAt && (
          <div className={cn(gutter, 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t py-3')}>
            <span role="status" className="text-sm text-muted-foreground">
              {phase === 'loading' ? 'Refreshing shares…' : phase === 'more' ? 'Loading more shares…'
                : <>{filtered.length !== items.length && filtered.length + ' of '}{items.length} {items.length === 1 ? 'share' : 'shares'} loaded{cursor && ' · More available'}</>}
            </span>
            {hasFilters && !!filtered.length && <button className="text-link min-h-11 text-sm" onClick={reset}>Clear filters</button>}
            {phase === 'failed-more' && <p role="alert" className="error-note">Could not load the next page. Your results are still here.</p>}
            {cursor && <Button variant="outline" disabled={loading} onClick={event => {
              focus.remember(event.currentTarget, filtered.length)
              void load(cursor)
            }}>
              {phase === 'more' && <LoaderCircle aria-hidden="true" className="mr-2 h-4 w-4 motion-safe:animate-spin" />}
              {phase === 'failed-more' ? 'Retry loading shares' : 'Load more shares'}
            </Button>}
            <span className="text-xs text-muted-foreground">
              Last refreshed <time dateTime={new Date(loadedAt).toISOString()}>{formatTimestamp(loadedAt)}</time>
            </span>
          </div>
        )}
      </section>
      {!inbox && <p className="hint">The demo records views reported by the app. Downloads and failed reports can leave gaps in this history.</p>}
    </div>
  )
}
