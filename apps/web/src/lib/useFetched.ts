import { useCallback, useEffect, useState } from 'react'

/**
 * Something the server works out, read when the screen opens, then again whenever `source` (the data
 * it depends on) changes. Not in the store: only one screen needs it. `fetcher` must be memoised.
 */
export function useFetched<T>(fetcher: () => Promise<T>, source: unknown) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')

  /** Returns a function that ignores the answer, for when a newer request replaces this one. */
  const load = useCallback(() => {
    let ignored = false
    fetcher().then(
      (d) => {
        if (ignored) return
        setData(d)
        setError('')
      },
      (err: Error) => {
        if (!ignored) setError(err.message)
      },
    )
    return () => {
      ignored = true
    }
  }, [fetcher])

  useEffect(load, [load, source])

  return { data, loading: !data && !error, error, retry: load }
}
