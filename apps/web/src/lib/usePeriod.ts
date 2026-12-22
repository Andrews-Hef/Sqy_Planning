import { useSearchParams } from 'react-router-dom'
import type { Period } from './period'

/** Period of a report, kept in the address: coming back to the page finds the same one. */
export function usePeriod(initial: Period) {
  const [params, setParams] = useSearchParams()
  const period: Period = { from: params.get('du') ?? initial.from, to: params.get('au') ?? initial.to }
  const setPeriod = ({ from, to }: Period) => setParams({ du: from, au: to }, { replace: true })
  return { period, setPeriod }
}
