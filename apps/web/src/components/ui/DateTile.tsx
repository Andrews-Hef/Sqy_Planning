import { cn, dateParts, formatLongDate } from '../../lib/format'

const sizes = {
  md: { board: 'w-14 rounded-2xl px-1 py-1.5', text: 'text-xs', digit: 'h-6 w-4.5 text-lg' },
  lg: { board: 'w-18 rounded-3xl px-1.5 py-2.5', text: 'text-sm', digit: 'h-8 w-6 text-2xl' },
}

/** A date on a hymn board, one card per digit. Screen readers get the date in full. */
export function DateTile({ date, size = 'md', className }: { date: string; size?: keyof typeof sizes; className?: string }) {
  const { weekday, day, month } = dateParts(date)
  const look = sizes[size]
  return (
    <div className={cn('shrink-0 self-start accent-fill text-center font-medium shadow-clay-color leading-tight text-white', look.board, look.text, className)}>
      <span className="sr-only">{formatLongDate(date)}</span>
      <div aria-hidden>
        <div>{weekday}</div>
        <div className="my-0.5 flex justify-center gap-0.5">
          {[...day].map((digit, i) => (
            <span key={i} className={cn('grid place-items-center rounded-md bg-white font-extrabold shadow-clay-sm text-(--accent) tabular-nums', look.digit)}>
              {digit}
            </span>
          ))}
        </div>
        <div>{month}</div>
      </div>
    </div>
  )
}
