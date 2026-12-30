import type { LucideIcon } from 'lucide-react'
import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '../../lib/format'
import { tabAfterKey } from './tabKeys'

export interface TabItem<T extends string> {
  id: T
  label: string
  icon?: LucideIcon
  count?: number
  /** The count stands out while the tab is not the current one: something is waiting there. */
  urgent?: boolean
  /** Background once selected, instead of the module's colour. */
  activeClassName?: string
}

interface Props<T extends string> {
  /** What the tabs are about, for screen readers. */
  label: string
  tabs: readonly TabItem<T>[]
  value: T
  onChange: (id: T) => void
  /** `segmented`: two or three choices in one frame. `pills`: a longer list, on several lines on a phone. */
  look?: 'segmented' | 'pills'
  /** Content of the current tab. */
  children: ReactNode
}

/** Tabs and their panel. One stop with the Tab key, then arrows, Home and End; the panel follows the focus. */
export function Tabs<T extends string>({ label, tabs, value, onChange, look = 'pills', children }: Props<T>) {
  const id = useId()
  const tabId = (tab: T) => `${id}-${tab}`
  const panelId = `${id}-panel`

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Alt + left arrow goes back in the browser.
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const next = tabAfterKey(e.key, tabs.findIndex((t) => t.id === value), tabs.length)
    if (next === undefined) return
    e.preventDefault()
    onChange(tabs[next].id)
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next].focus()
  }

  return (
    <>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className={cn('mb-4', look === 'segmented' ? 'inline-flex gap-1 rounded-2xl bg-(--accent)/6 p-1.5 shadow-clay-in' : 'flex flex-wrap gap-1')}
      >
        {tabs.map(({ id: tab, label: text, icon: Icon, count, urgent, activeClassName }) => {
          const selected = tab === value
          return (
            <button
              key={tab}
              id={tabId(tab)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={selected ? panelId : undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)',
                selected ? cn('bg-(--accent) text-white shadow-clay-color', activeClassName) : 'text-ink-soft hover:bg-white hover:text-ink',
              )}
            >
              {Icon && <Icon className="size-4" />}
              {text}
              {count !== undefined && (
                <span className={cn('rounded-full px-1.5 text-xs tabular-nums', selected ? 'bg-white/25' : urgent ? 'bg-(--accent) text-white' : 'bg-slate-100')}>{count}</span>
              )}
            </button>
          )
        })}
      </div>
      <div role="tabpanel" id={panelId} aria-labelledby={tabId(value)} tabIndex={0} className="rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--accent)">
        {children}
      </div>
    </>
  )
}
