import { useEffect, type ReactNode } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { HistoryPending } from '../ui/HistoryPending'

/** Loads the desk or its settings only while needed. A failed refresh never clears the editor's draft. */
export function RequestsGate({ page, children }: { page: 'settings' | 'desk'; children: ReactNode }) {
  const open = useAppStore((s) => s.openRequests)
  const refresh = useAppStore((s) => s.refreshRequests)
  const error = useAppStore((s) => s.requestError)
  const ready = useAppStore((s) => s.requestPage === page && !!(page === 'desk' ? s.requestDesk : s.requestSettings))
  useEffect(() => open(page), [open, page])
  return (
    <>
      {(!ready || error) && <HistoryPending error={error} retry={() => void refresh()} />}
      {ready && children}
    </>
  )
}
