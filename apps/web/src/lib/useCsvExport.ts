import { useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { todayIn } from './churchTime'
import { downloadCsv } from './download'

/** Fetches a CSV from the API and saves it as `<name>-<today>.csv`. A failure shows the usual error toast. */
export function useCsvExport(fetchCsv: () => Promise<string>, name: string) {
  const [exporting, setExporting] = useState(false)
  const exportCsv = async () => {
    setExporting(true)
    try {
      downloadCsv(await fetchCsv(), `${name}-${todayIn(useAppStore.getState().timeZone)}.csv`)
    } catch (err) {
      useAppStore.setState({ error: (err as Error).message })
    } finally {
      setExporting(false)
    }
  }
  return { exporting, exportCsv }
}
