import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'

export function CopyValue({ value, label, className }: { value: string, label: string, className?: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle')

  useEffect(() => { setStatus('idle') }, [value])
  useEffect(() => {
    if (status !== 'copied') return
    const timeout = setTimeout(() => setStatus('idle'), 2500)
    return () => clearTimeout(timeout)
  }, [status])

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setStatus('copied')
    } catch {
      setStatus('error')
    }
  }

  const copied = status === 'copied'
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex min-w-0 items-center gap-1.5 rounded-lg border bg-muted py-1 pl-3 pr-1">
        <code dir="ltr" className="min-w-0 flex-1 select-all break-all py-1.5 text-xs leading-relaxed">{value}</code>
        <Button type="button" size="icon" variant="ghost" onClick={copy}
          aria-label={copied ? 'Copied ' + label : 'Copy ' + label} title={copied ? 'Copied' : 'Copy ' + label}
          className={copied ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground'}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
      </div>
      <span role="status" className={status === 'error' ? 'mt-1 block text-sm text-destructive' : 'sr-only'}>
        {copied ? 'Copied ' + label : status === 'error' ? 'Could not copy. Select the text above and copy it manually.' : ''}
      </span>
    </div>
  )
}
