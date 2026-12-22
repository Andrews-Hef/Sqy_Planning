import type { PlanProposal } from '@rassemble/shared'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/api'

/** The proposal worked out by the server when the window opens, then again on `reload`. */
export function useProposal(planId: string) {
  const [proposal, setProposal] = useState<PlanProposal | null>(null)
  const [error, setError] = useState('')

  /** Returns a function that ignores the answer, for when the window is closed first. */
  const load = useCallback(() => {
    let ignored = false
    api.proposals.get(planId).then(
      (p) => {
        if (!ignored) setProposal(p)
      },
      (err: Error) => {
        if (!ignored) setError(err.message)
      },
    )
    return () => {
      ignored = true
    }
  }, [planId])

  useEffect(load, [load])

  const reload = () => {
    setProposal(null)
    setError('')
    load()
  }
  return { proposal, error, reload }
}
