import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex max-w-full shrink-0 items-center justify-center gap-2 rounded-[10px] text-center text-sm font-semibold leading-5 transition-[background-color,border-color,box-shadow,color,transform] duration-150 motion-safe:active:enabled:scale-[0.985] disabled:cursor-not-allowed disabled:shadow-none [&>svg]:shrink-0 [&>svg:not([class*=h-])]:h-[18px] [&>svg:not([class*=w-])]:w-[18px]',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-[0_2px_4px_rgb(20_71_163_/_12%)] enabled:hover:bg-primary/90 disabled:bg-muted disabled:text-muted-foreground disabled:ring-1 disabled:ring-inset disabled:ring-border',
        destructive: 'bg-destructive text-destructive-foreground enabled:hover:bg-destructive/90 disabled:opacity-60',
        outline: 'border border-input bg-card text-foreground shadow-sm enabled:hover:border-primary/60 enabled:hover:bg-secondary enabled:hover:text-primary disabled:opacity-60',
        secondary: 'bg-secondary text-secondary-foreground enabled:hover:bg-primary/15 disabled:opacity-60',
        ghost: 'enabled:hover:bg-secondary enabled:hover:text-primary disabled:opacity-60',
        link: 'text-primary underline-offset-4 enabled:hover:underline disabled:opacity-60',
      },
      size: {
        default: 'min-h-11 px-4 py-2.5',
        sm: 'min-h-10 px-3 py-2',
        lg: 'min-h-[52px] px-6 py-3.5 text-base',
        icon: 'h-11 w-11',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  },
)
Button.displayName = 'Button'

export { Button, buttonVariants }
