import type { HTMLAttributes } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva('inline-flex items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1 text-xs font-semibold leading-4', {
  variants: {
    variant: {
      default: 'bg-secondary text-secondary-foreground',
      secondary: 'bg-muted text-muted-foreground',
      destructive: 'bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200',
      outline: 'border-border text-foreground',
      success: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
      warning: 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
    },
  },
  defaultVariants: { variant: 'default' },
})

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
