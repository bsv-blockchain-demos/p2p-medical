import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { X } from 'lucide-react'
import { Button } from './button'
import { cn } from '@/lib/utils'

interface ModalProps {
  children: ReactNode
  titleId: string
  onDismiss: () => void
  className?: string
  busy?: boolean
  initialFocus?: RefObject<HTMLElement>
}

export function Modal({ children, titleId, onDismiss, className, busy, initialFocus }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    const previous = document.activeElement
    if (dialog.showModal) dialog.showModal()
    else dialog.setAttribute('open', '')
    initialFocus?.current?.focus()
    return () => {
      dialog.close?.()
      if (previous instanceof window.HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog ref={ref} className={cn('modal', className)} aria-labelledby={titleId} aria-modal="true"
      onCancel={event => { event.preventDefault(); if (!busy) onDismiss() }}
      onClick={event => { if (event.target === ref.current && !busy) onDismiss() }}>
      <div className="relative">
        <Button type="button" variant="ghost" size="icon" aria-label="Close" disabled={busy}
          className="absolute right-2.5 top-2.5 z-10 rounded-full text-muted-foreground sm:right-4 sm:top-4"
          onClick={onDismiss}><X aria-hidden="true" /></Button>
        {children}
      </div>
    </dialog>
  )
}
