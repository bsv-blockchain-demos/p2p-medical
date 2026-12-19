import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

export default function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" aria-label="P2P Medical demo home" className="brand inline-flex min-h-11 max-w-full shrink-0 items-center gap-2.5 rounded-lg">
      <img src="/favicon.svg" width="37" height="37" alt="" className="h-8 w-8 sm:h-[37px] sm:w-[37px]" />
      <span className={cn('text-xl font-extrabold tracking-[-.045em] sm:text-[1.375rem]', compact && 'compact-wordmark text-lg')}>P2P Medical</span>
    </Link>
  )
}
