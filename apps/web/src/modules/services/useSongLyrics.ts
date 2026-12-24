import type { Plan } from '@rassemble/shared'
import { useMemo } from 'react'
import { useHistory } from '../../lib/useHistory'
import { useAppStore } from '../../store/useAppStore'
import { planSongs } from './planLyrics'

/**
 * `value` once the lyrics are read. They may have been without all of them being there: a song or a plan was
 * changed elsewhere and this screen has not received it yet. Then everything is read again.
 */
function useWhenRead<T>({ ready, error, retry }: ReturnType<typeof useHistory>, value: T | undefined) {
  const load = useAppStore((s) => s.load)
  if (!ready) return { value: undefined, error, retry }
  return value === undefined ? { value, error: 'Des paroles manquent : un chant ou le déroulé vient peut-être de changer.', retry: () => void load() } : { value, error, retry }
}

/**
 * The lyrics of a song, read when its sheet opens, then with every reload (see `useHistory`). `sections` is
 * undefined until they are there: never an empty list in their place.
 */
export function useSongLyrics(songId: string | undefined) {
  const history = useHistory(songId === undefined ? undefined : `songs/${songId}`)
  const { value: sections, ...state } = useWhenRead(history, useAppStore((s) => s.songLyrics.find((l) => l.id === songId)?.sections))
  return { sections, ...state }
}

/** The songs of a plan with their files, read while `open`. `list` is undefined until every lyrics are there. */
export function usePlanLyrics(plan: Plan, open: boolean) {
  const songs = useAppStore((s) => s.songs)
  const lyrics = useAppStore((s) => s.songLyrics)
  const history = useHistory(open ? `plans/${plan.id}/songs` : undefined)
  const { value: list, ...state } = useWhenRead(history, useMemo(() => planSongs(plan, songs, lyrics), [plan, songs, lyrics]))
  return { list, ...state }
}
