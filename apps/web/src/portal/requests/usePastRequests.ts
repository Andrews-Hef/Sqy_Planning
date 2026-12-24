import type { PastRequests, RequestCursor } from '@rassemble/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { readPages, type ReadPage } from './requestUtils'

interface PastState<T> {
  /** Absent until read, and again after a failed refresh: what may no longer be allowed does not stay on screen. */
  items?: T[]
  next?: RequestCursor
  loading: boolean
  error?: string
}

/**
 * Finished requests, page by page, while a screen shows them. They stay in this screen: never in the store,
 * the bootstrap or the browser's storage. Read again whenever `source` (the desk) changes. `read` must be stable.
 */
export function usePastRequests<T>(read: ReadPage<T>, source: unknown) {
  const [state, setState] = useState<PastState<T>>({ loading: true })
  const pages = useRef(1)
  const latest = useRef<symbol>(undefined)

  /** Only the last reading asked for may answer. */
  const run = useCallback(async (reading: Promise<PastRequests<T>>, failed: (error: string) => void) => {
    const request = Symbol()
    latest.current = request
    try {
      const { items, next } = await reading
      if (latest.current === request) setState({ items, next, loading: false })
    } catch (err) {
      if (latest.current === request) failed((err as Error).message)
    }
  }, [])

  const load = useCallback(() => run(readPages(read, pages.current), (error) => setState({ loading: false, error })), [read, run])

  useEffect(() => {
    void load()
    return () => {
      latest.current = undefined
    }
  }, [load, source])

  const more = () => {
    const { items = [], next } = state
    setState((s) => ({ ...s, loading: true, error: undefined }))
    const following = read(next).then((page) => {
      pages.current++
      return { ...page, items: [...items, ...page.items] }
    })
    void run(following, (error) => setState((s) => ({ ...s, loading: false, error })))
  }
  const retry = () => {
    setState({ loading: true })
    void load()
  }
  return { ...state, more, retry }
}
