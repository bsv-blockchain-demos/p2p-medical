import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Loader2, Search, SearchX, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CopyValue } from '@/components/ui/CopyValue'
import { Input } from '@/components/ui/input'
import { useWallet } from '@/context/WalletContext'
import { searchIdentity, type IdentityResult } from '@/services/identity'

interface RecipientProps {
  recipient: IdentityResult | null
  onSelect: (recipient: IdentityResult | null) => void
}

function Doctor({ name }: { name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
        <UserRound className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <bdi className="block font-semibold">{name}</bdi>
        <span className="block text-sm text-muted-foreground">Doctor (unverified)</span>
      </span>
    </span>
  )
}

export default function RecipientSearch({ recipient, onSelect }: RecipientProps) {
  const { identityKey } = useWallet()
  const [query, setQuery] = useState('')
  const [retry, setRetry] = useState(0)
  const [results, setResults] = useState<IdentityResult[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const input = useRef<HTMLInputElement>(null)
  const change = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const restoreFocus = useRef(false)
  const term = query.trim()
  const self = term.toLowerCase() === identityKey?.toLowerCase()

  useEffect(() => {
    if (!restoreFocus.current) return
    restoreFocus.current = false
    if (recipient) change.current?.focus()
    else input.current?.focus()
  }, [recipient])

  function choose(next: IdentityResult | null) {
    restoreFocus.current = true
    setStatus('loading')
    setQuery('')
    onSelect(next)
  }

  useEffect(() => {
    if (term.length < 2 || recipient || self) return
    let active = true
    const timer = window.setTimeout(async () => {
      try {
        const found = await searchIdentity(term)
        if (!active) return
        setResults(found.filter((entry) => entry.role === 'doctor' && entry.publicKey.toLowerCase() !== identityKey?.toLowerCase()))
        setStatus('ready')
      } catch {
        if (active) setStatus('error')
      }
    }, 300)
    return () => { active = false; window.clearTimeout(timer) }
  }, [term, retry, recipient, self, identityKey])

  function searchFeedback() {
    if (self) return <p className="info-note">This is your wallet. Choose a different recipient.</p>
    if (!term) return null
    if (term.length === 1) return <p className="hint">Enter at least two characters.</p>
    if (status === 'error') return null
    if (status === 'loading') {
      return (
        <p className="hint flex items-center gap-2">
          <Loader2 aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" /> Searching the demo directory…
        </p>
      )
    }
    if (results.length === 0) {
      return (
        <div className="flex gap-3 rounded-xl bg-muted p-4">
          <SearchX aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
          <div>
            <p className="text-sm font-semibold">No matching demo doctors.</p>
            <p className="hint mt-1">Check the name or key and ask the recipient to register as a doctor.</p>
          </div>
        </div>
      )
    }
    const count = results.length === 25 ? 'First 25 matches. Refine your search if needed.'
      : results.length === 1 ? '1 match.' : results.length + ' matches.'
    return <p className="hint">{count} Check the full key before choosing.</p>
  }

  return (
    <section className="panel space-y-4" aria-labelledby="recipient-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="recipient-heading" className="flex items-center gap-3 text-lg font-semibold tracking-tight">
          <span className="step-number">1</span> Choose recipient
        </h2>
        {recipient && (
          <Button ref={change} type="button" variant="outline" size="sm" onClick={() => choose(null)}
            aria-label="Change recipient">Change</Button>
        )}
      </div>
      {recipient ? (
        <div className="space-y-3">
          <div role="status"><Doctor name={recipient.name} /></div>
          <p className="hint">Confirm the full public key with the recipient outside this demo. Anyone can register as a doctor.</p>
          <CopyValue label="recipient public key" value={recipient.publicKey} />
        </div>
      ) : (
        <>
          <div>
            <label htmlFor="recipient-search" className="mb-2 block text-sm font-medium">Doctor’s demo name or full public key</label>
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
              <Input id="recipient-search" ref={input} type="search" className="pl-10" placeholder="Search the directory" value={query}
                aria-describedby="directory-help" autoComplete="off" spellCheck={false} maxLength={80}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown' && list.current) {
                    event.preventDefault()
                    list.current.querySelector('button')?.focus()
                  }
                }}
                onChange={(event) => {
                  const next = event.target.value
                  if (next.trim() !== term) setStatus('loading')
                  setQuery(next)
                }} />
            </div>
            <p id="directory-help" className="hint mt-2">Only registered demo doctors appear. Their roles are self-declared.</p>
          </div>
          <div role="status" aria-atomic="true" className="empty:hidden">{searchFeedback()}</div>
          {term.length >= 2 && !self && status === 'error' && (
            <div className="error-note" role="alert">
              The directory is unavailable.{' '}
              <button type="button" className="text-link" onClick={() => {
                setStatus('loading')
                setRetry(retry + 1)
                input.current?.focus()
              }}>Retry search</button>
            </div>
          )}
          {term.length >= 2 && !self && status === 'ready' && results.length > 0 && (
            <ul ref={list} aria-label="Matching demo doctors" className="max-h-80 divide-y overflow-y-auto rounded-xl border"
              onKeyDown={(event) => {
                if (event.key === 'Escape') input.current?.focus()
              }}>
              {results.map((entry) => (
                <li key={entry.publicKey}>
                  <button type="button"
                    className="block w-full space-y-2 p-3.5 text-left transition-colors hover:bg-secondary focus-visible:-outline-offset-2"
                    onClick={() => choose(entry)}>
                    <span className="flex items-center justify-between gap-3">
                      <Doctor name={entry.name} />
                      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
                    </span>
                    <code className="block break-all text-xs leading-relaxed text-muted-foreground">{entry.publicKey}</code>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
