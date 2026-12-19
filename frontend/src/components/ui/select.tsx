import * as React from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => (
    <span className="relative block min-w-0">
      <select ref={ref} className={cn('form-control appearance-none pr-10', className)} {...props}>
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute bottom-3.5 right-3 h-4 w-4 text-muted-foreground forced-colors:hidden" />
    </span>
  ),
)
Select.displayName = 'Select'

export { Select }
