/** The dropdown lists edited in the settings: statuses of the fiches, categories of the events, types of groups. */
import type { ChoiceColor, ChoiceList, ListChoice } from '@rassemble/shared'
import { useCallback } from 'react'
import { useAppStore } from '../store/useAppStore'

interface Look {
  label: string
  /** Full background, for a badge. */
  badge: string
  dot: string
  /** Light and framed, for the calendar. */
  chip: string
}

/** Bright green, yellow and red are kept for answers. */
export const CHOICE_COLORS: Record<ChoiceColor, Look> = {
  slate: { label: 'Gris', badge: 'bg-slate-100 text-slate-700', dot: 'bg-slate-500', chip: 'bg-slate-50 text-slate-700 border-slate-200' },
  blue: { label: 'Bleu', badge: 'bg-blue-100 text-blue-800', dot: 'bg-blue-500', chip: 'bg-blue-50 text-blue-800 border-blue-200' },
  violet: { label: 'Violet', badge: 'bg-violet-100 text-violet-800', dot: 'bg-violet-600', chip: 'bg-violet-50 text-violet-800 border-violet-200' },
  pink: { label: 'Rose', badge: 'bg-pink-100 text-pink-800', dot: 'bg-pink-500', chip: 'bg-pink-50 text-pink-800 border-pink-200' },
  orange: { label: 'Orange', badge: 'bg-orange-100 text-orange-800', dot: 'bg-orange-500', chip: 'bg-orange-50 text-orange-800 border-orange-200' },
  amber: { label: 'Ambre', badge: 'bg-amber-100 text-amber-900', dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-900 border-amber-200' },
  teal: { label: 'Turquoise', badge: 'bg-teal-100 text-teal-800', dot: 'bg-teal-500', chip: 'bg-teal-50 text-teal-800 border-teal-200' },
}

/** Name of a choice, or nothing: unknown to those who do not receive the list, or removed a moment ago. */
export const choiceName = (choices: ListChoice[], id: string) => choices.find((c) => c.id === id)?.name

/** Finds the name and the colours of a choice of this list. */
export function useChoices(list: ChoiceList) {
  const choices = useAppStore((s) => s[list])
  return useCallback(
    (id: string) => {
      const choice = choices.find((c) => c.id === id)
      return { ...CHOICE_COLORS[choice?.color ?? 'slate'], name: choice?.name }
    },
    [choices],
  )
}
