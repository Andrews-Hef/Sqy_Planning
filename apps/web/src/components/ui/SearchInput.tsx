import { Search } from 'lucide-react'
import type { InputHTMLAttributes } from 'react'
import { cn } from '../../lib/format'
import { Input } from './Field'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  'aria-label': string
  /** For the main field of a screen. */
  large?: boolean
}

/** A search field with its icon. `className` places it on the page. */
export function SearchInput({ large = false, className, ...rest }: Props) {
  return (
    <div className={cn('relative', className)}>
      <Search className={cn('pointer-events-none absolute top-1/2 -translate-y-1/2 text-slate-400', large ? 'left-4 size-5' : 'left-3 size-4')} />
      <Input type="search" className={large ? 'h-14 rounded-2xl pl-12 text-lg' : 'pl-9'} {...rest} />
    </div>
  )
}
