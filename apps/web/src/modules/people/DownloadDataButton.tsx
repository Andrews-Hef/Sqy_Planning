import { Download } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { downloadJson } from '../../lib/download'
import { useAppStore } from '../../store/useAppStore'

interface Props {
  label: string
  filename: string
  load: () => Promise<object>
  className?: string
}

/** Fetches someone's personal data and saves it as a JSON file (person's page and member portal). */
export function DownloadDataButton({ label, filename, load, className }: Props) {
  const [busy, setBusy] = useState(false)

  const download = async () => {
    setBusy(true)
    try {
      downloadJson(await load(), filename)
    } catch (err) {
      useAppStore.setState({ error: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button variant="secondary" className={className} disabled={busy} onClick={() => void download()}>
      <Download className="size-4" /> {busy ? 'Préparation…' : label}
    </Button>
  )
}
