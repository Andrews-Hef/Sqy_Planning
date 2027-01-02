import { ExternalLink } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '../../lib/format'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md'

const variants: Record<Variant, string> = {
  // Primary follows the current module's accent colour.
  primary: 'accent-fill text-white shadow-clay-color hover:brightness-110',
  secondary: 'bg-white text-ink shadow-clay-sm hover:text-(--accent)',
  ghost: 'text-ink-soft hover:bg-(--accent)/8 hover:text-ink',
  danger: 'bg-white text-red-700 shadow-clay-sm hover:bg-red-50',
}

/** A minimum height: a label that wraps on a narrow screen makes the button taller. `h-fit` keeps a taller neighbour from stretching it. */
const sizes: Record<Size, string> = {
  sm: 'h-fit min-h-8 px-3 py-1 text-sm gap-1.5',
  md: 'h-fit min-h-10 px-4 py-2 text-sm gap-2',
}

const base =
  'inline-flex items-center justify-center rounded-2xl text-center font-semibold transition active:translate-y-px active:shadow-clay-in motion-reduce:active:translate-y-0 disabled:pointer-events-none disabled:opacity-50 [&>svg]:shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  ref?: Ref<HTMLButtonElement>
}

export function Button({ variant = 'primary', size = 'md', className, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      className={cn(
        base,
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    />
  )
}

/** A link that looks like a button: `to` for a page of the app, `href` for another site (new tab). Long labels wrap. */
export function ButtonLink({
  variant = 'primary',
  className,
  children,
  'aria-label': label,
  ...target
}: { variant?: Variant; className?: string; children: ReactNode; 'aria-label'?: string } & ({ to: string } | { href: string })) {
  const classes = cn(base, variants[variant], sizes.md, 'h-auto min-h-11 py-2.5', className)
  if ('to' in target)
    return (
      <Link to={target.to} aria-label={label} className={classes}>
        {children}
      </Link>
    )
  return (
    <a href={target.href} target="_blank" rel="noopener noreferrer" aria-label={label} className={classes}>
      {children} <ExternalLink className="size-4 shrink-0" aria-hidden />
      <span className="sr-only">(nouvel onglet)</span>
    </a>
  )
}

/** Square icon-only button; always pass an aria-label. */
export function IconButton({ className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-2xl text-ink-soft transition hover:bg-(--accent)/8 hover:text-ink disabled:pointer-events-none disabled:opacity-30',
        className,
      )}
      {...rest}
    />
  )
}
