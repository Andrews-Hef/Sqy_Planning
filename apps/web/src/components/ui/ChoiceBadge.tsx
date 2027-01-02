import type { ChoiceList } from '@rassemble/shared'
import { useChoices } from '../../lib/choices'
import { cn } from '../../lib/format'

/** A choice of a list edited in the settings, in its colour. Nothing for those who do not receive the list. */
export function ChoiceBadge({ list, id, className }: { list: ChoiceList; id: string; className?: string }) {
  const { name, badge } = useChoices(list)(id)
  if (!name) return null
  return <span className={cn('inline-block max-w-full rounded-full px-2 py-0.5 text-xs font-semibold wrap-anywhere', badge, className)}>{name}</span>
}
