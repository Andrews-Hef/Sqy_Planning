import { FileUp } from 'lucide-react'
import { useRef } from 'react'
import type { FileOwner } from '../../lib/api'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { Button } from '../ui/Button'
import { ErrorMessage } from '../ui/ErrorMessage'
import { ACCEPT, fileError, RULES } from './fileUtils'

/** Chooses a file and sends it at once. `hint`: said before choosing. */
export function AddFile({ owner, count, max, hint }: { owner: FileOwner; count: number; max: number; hint?: string }) {
  const addFile = useAppStore((s) => s.addFile)
  const input = useRef<HTMLInputElement>(null)
  /** The file that failed: chosen again, it keeps its id and is not created twice. */
  const last = useRef('')
  const { error, setError, saving, save, renew } = useSave()
  const full = count >= max

  const send = async (file: File | undefined) => {
    // The same file can be chosen again after a failure.
    if (input.current) input.current.value = ''
    if (!file) return
    const refused = fileError(file)
    if (refused) return setError(refused)
    const key = `${file.name} ${file.size} ${file.lastModified}`
    if (key !== last.current) renew()
    last.current = key
    await save((id) => addFile(owner, file, id))
  }

  return (
    <div className="space-y-2">
      <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => void send(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button variant="secondary" size="sm" disabled={saving || full} onClick={() => input.current?.click()}>
          <FileUp className="size-4" aria-hidden /> {saving ? 'Envoi en cours…' : 'Ajouter un fichier'}
        </Button>
        <span className="text-xs text-ink-soft">{full ? `${max} fichiers au plus : supprimez-en un d’abord.` : RULES}</span>
      </div>
      {hint && <p className="text-xs text-ink-soft">{hint}</p>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </div>
  )
}
