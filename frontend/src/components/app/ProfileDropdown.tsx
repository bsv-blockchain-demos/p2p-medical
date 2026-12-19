import { useState, useRef, useEffect } from 'react'
import { AlertTriangle, ChevronDown, LogOut, RotateCcw } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useWallet } from '@/context/WalletContext'
import { Button } from '@/components/ui/button'
import { CopyValue } from '@/components/ui/CopyValue'
import { Modal } from '@/components/ui/Modal'

export default function ProfileDropdown() {
  const { identityKey, profile, network, disconnect, resetProfile } = useWallet()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState(false)
  const [resetting, setResetting] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)

  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => {
    if (!open) return
    function closeOutside(event: Event) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        toggle.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  if (!profile || !identityKey) return null

  function closeReset() {
    setConfirming(false)
    setError(false)
    toggle.current?.focus()
  }

  async function reset() {
    if (resetting) return
    setError(false)
    setResetting(true)
    try {
      await resetProfile()
    } catch {
      setError(true)
    } finally {
      setResetting(false)
    }
  }

  const initials = profile.name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase()

  return (
    <div ref={ref} className="relative">
      <Button ref={toggle} className="gap-2 pl-1 pr-1.5" variant="ghost" aria-label={'Profile for ' + profile.name}
        aria-expanded={open} aria-controls={open ? 'profile-options' : undefined}
        onClick={() => setOpen(!open)}>
        <span className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-secondary text-sm font-bold text-secondary-foreground before:content-[attr(data-initials)]" aria-hidden="true" data-initials={initials} />
        <span className="hidden max-w-[7rem] truncate sm:block">{profile.name}</span>
        <ChevronDown aria-hidden="true" className="h-4 w-4" />
      </Button>
      {open && (
        <div id="profile-options" className="panel absolute right-0 top-full z-40 mt-2 max-h-[65dvh] w-[min(21.5rem,calc(100vw-36px))] space-y-4 overflow-auto shadow-xl sm:p-5">
          <div>
            <p className="font-bold">{profile.name}</p>
            <p className="hint mt-0.5 capitalize">{profile.role} · {network}</p>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">Public identity key</p>
            <CopyValue label="identity key" value={identityKey} />
          </div>
          <div className="border-t pt-2">
            <p className="hint px-2.5 py-1">Log out to change networks or wallets.</p>
            <Button variant="ghost" className="w-full justify-start px-2.5 text-muted-foreground"
              onClick={() => { toggle.current?.focus(); setOpen(false); setConfirming(true) }}>
              <RotateCcw aria-hidden="true" /> Reset profile
            </Button>
            <Button variant="ghost" className="w-full justify-start px-2.5" onClick={disconnect}>
              <LogOut aria-hidden="true" /> Log out
            </Button>
          </div>
        </div>
      )}
      {confirming && (
        <Modal titleId="reset-title" onDismiss={closeReset} busy={resetting}>
          <div className="space-y-4 p-6">
            <span className="icon-tile bg-amber-100 text-amber-900"><AlertTriangle aria-hidden="true" /></span>
            <h2 id="reset-title" className="text-2xl font-bold">Reset your demo profile?</h2>
            <p className="hint">This removes your name and role from the {network} directory and clears any unsent selections. Existing shares and view reports will remain linked to your wallet. You’ll need to create a new profile to continue.</p>
            {error && <p className="error-note" role="alert">Could not confirm the reset. Check your connection and retry.</p>}
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <Button variant="outline" disabled={resetting} onClick={closeReset}>Cancel</Button>
              <Button variant="destructive" disabled={resetting} onClick={reset}>{resetting ? 'Resetting…' : 'Reset profile'}</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
