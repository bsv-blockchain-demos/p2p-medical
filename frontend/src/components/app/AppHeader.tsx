import { NavLink } from 'react-router-dom'
import { History, Inbox, Send } from 'lucide-react'
import Brand from '@/components/Brand'
import ThemeToggle from '@/components/ThemeToggle'
import { useWallet } from '@/context/WalletContext'
import { cn } from '@/lib/utils'
import ProfileDropdown from './ProfileDropdown'

const tabs = [
  { to: '/app/share', label: 'Share', icon: Send },
  { to: '/app/inbox', label: 'Inbox', icon: Inbox },
  { to: '/app/audit', label: 'Audit', icon: History },
]

interface HeaderProps {
  inboxCount?: number
  countUnavailable?: boolean
  refreshCount?: () => void
}

export default function AppHeader({ inboxCount, countUnavailable, refreshCount }: HeaderProps) {
  const { network } = useWallet()
  const mainnet = network === 'mainnet'
  return (
    <header className="border-b bg-card">
      <div className="app-width flex flex-wrap items-center justify-between gap-x-1 gap-y-2 py-3 sm:gap-x-3 lg:py-4">
        <Brand compact />
        <nav aria-label="Demo" className="order-last grid w-full grid-cols-3 gap-1 rounded-[14px] bg-muted p-1 lg:order-none lg:flex lg:w-auto">
          {tabs.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => cn(
              'inline-flex min-h-11 items-center justify-center gap-1 rounded-[10px] px-1 text-sm font-semibold transition-colors sm:gap-2 sm:px-4',
              isActive ? 'bg-card text-primary shadow-sm ring-1 ring-inset ring-border' : 'text-muted-foreground hover:bg-card/70 hover:text-foreground',
            )}>
              <Icon aria-hidden="true" className="hidden h-[17px] w-[17px] min-[430px]:inline" />
              {label}
              {label === 'Inbox' && inboxCount != null && inboxCount > 0 && (
                <span className="rounded-full bg-primary px-1.5 text-xs font-bold leading-5 text-primary-foreground" aria-label={inboxCount + ' pending'}>
                  {inboxCount > 99 ? '99+' : inboxCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="account-tools ml-auto flex min-w-0 flex-wrap items-center justify-end gap-0.5 sm:gap-3 lg:ml-0">
          <p className={cn('flex items-center gap-1.5 text-xs font-semibold',
            mainnet ? 'text-amber-900 dark:text-amber-200' : 'text-muted-foreground')}>
            <span aria-hidden="true" className={cn('h-2 w-2 rounded-full',
              mainnet ? 'bg-amber-600 dark:bg-amber-400' : 'bg-teal-600 dark:bg-teal-400')} />
            {mainnet ? 'Mainnet' : 'Testnet'}
          </p>
          <ThemeToggle />
          <ProfileDropdown />
        </div>
      </div>
      {countUnavailable && (
        <div className="border-t bg-background text-center text-sm text-muted-foreground" role="status">
          Inbox count unavailable. <button type="button" className="text-link min-h-11 px-1" onClick={refreshCount}>Retry count</button>
        </div>
      )}
    </header>
  )
}
