import { cn, initials } from '../../lib/format'

const PALETTE = ['#2563eb', '#16a34a', '#7c3aed', '#ea580c', '#0891b2', '#db2777', '#ca8a04', '#4f46e5']

function colorFor(key: string) {
  let h = 0
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}

const sizes = { sm: 'size-7 text-[11px]', md: 'size-9 text-sm', lg: 'size-16 text-xl', xl: 'size-20 text-2xl' }

export function Avatar({
  person,
  size = 'md',
  className,
}: {
  person: { id: string; firstName: string; lastName: string }
  size?: keyof typeof sizes
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white', sizes[size], className)}
      style={{ backgroundColor: colorFor(person.id + person.lastName) }}
    >
      {initials(person)}
    </span>
  )
}
