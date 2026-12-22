import { useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { downloadCsv } from './download'
import { localToday } from './format'

/** Fetches a CSV from the API and saves it as `<name>-<today>.csv`. A failure shows the usual error toast. */
export function useCsvExport(fetchCsv: () => Promise<string>, name: string) {
  const [exporting, setExporting] = useState(false)
  const exportCsv = async () => {
    setExporting(true)
    try {
      downloadCsv(await fetchCsv(), `${name}-${localToday()}.csv`)
    } catch (err) {
      useAppStore.setState({ error: (err as Error).message })
    } finally {
      setExporting(false)
    }
  }
  return { exporting, exportCsv }
}
