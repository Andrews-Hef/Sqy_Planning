import type { ButtonHTMLAttributes } from 'react'
import { cn } from '../../lib/format'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md'

const variants: Record<Variant, string> = {
  // Primary follows the current module's accent colour.
  primary: 'bg-(--accent) text-white shadow-sm hover:brightness-110',
  secondary: 'bg-white text-ink border border-line shadow-sm hover:bg-slate-50',
  ghost: 'text-ink-soft hover:bg-slate-100 hover:text-ink',
  danger: 'bg-white text-red-600 border border-red-200 hover:bg-red-50',
}

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
}

export function Button({ variant = 'primary', size = 'md', className, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center rounded-full font-semibold transition disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    />
  )
}

/** Square icon-only button; always pass an aria-label. */
export function IconButton({ className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex size-8 items-center justify-center rounded-lg text-ink-soft transition hover:bg-slate-100 hover:text-ink disabled:pointer-events-none disabled:opacity-30',
        className,
      )}
      {...rest}
    />
  )
}
