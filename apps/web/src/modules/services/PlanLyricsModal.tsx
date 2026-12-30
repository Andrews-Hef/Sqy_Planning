import type { Plan } from '@rassemble/shared'
import { AlertTriangle, Download, FileText } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { HistoryPending } from '../../components/ui/HistoryPending'
import { Modal } from '../../components/ui/Modal'
import { downloadBlob } from '../../lib/download'
import { createZip } from '../../lib/zip'
import { useAppStore } from '../../store/useAppStore'
import { planZipName } from './planLyrics'
import { usePlanLyrics } from './useSongLyrics'

const PROBLEM = {
  unlinked: 'Pas relié à la bibliothèque de chants : modifiez cet élément du déroulé pour choisir le chant.',
  'no-lyrics': 'Paroles manquantes : ajoutez-les dans la bibliothèque de chants.',
}

/** Lyrics of the plan's songs as numbered text files, after showing what will be missing. */
export function PlanLyricsModal({ open, onClose, plan }: { open: boolean; onClose: () => void; plan: Plan }) {
  const timeZone = useAppStore((s) => s.timeZone)
  const { list, error, retry } = usePlanLyrics(plan, open)
  const files = list?.flatMap((s) => s.file ?? []) ?? []
  const missing = (list?.length ?? 0) - files.length

  const download = () => {
    const zip = createZip(files.map((f) => ({ name: f.name, data: new TextEncoder().encode(f.text) })))
    downloadBlob(new Blob([zip], { type: 'application/zip' }), planZipName(plan, timeZone))
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Paroles des chants"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={download} disabled={files.length === 0}>
            <Download className="size-4" /> {files.length > 1 ? `Télécharger ${files.length} fichiers` : files.length === 1 ? 'Télécharger 1 fichier' : 'Télécharger'}
          </Button>
        </>
      }
    >
      {!list ? (
        <HistoryPending error={error} retry={retry} />
      ) : list.length === 0 ? (
        <p className="text-sm text-ink-soft">Ce déroulé ne contient aucun chant.</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-ink-soft">Un fichier texte par chant, numéroté dans l’ordre du déroulé, dans une archive .zip.</p>
          {missing > 0 && (
            <p role="status" className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {missing === 1 ? '1 chant n’aura pas de fichier.' : `${missing} chants n’auront pas de fichier.`}
            </p>
          )}
          <ul className="divide-y divide-line rounded-2xl border border-line text-sm">
            {list.map((s) => (
              <li key={s.position} className="flex items-start gap-2.5 px-3 py-2.5">
                {s.file ? <FileText className="mt-0.5 size-4 shrink-0 text-ink-soft" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                <div className="min-w-0 break-words">
                  {s.file ? s.file.name : `${s.position}. ${s.title}`}
                  {s.problem && <p className="text-xs text-amber-800">{PROBLEM[s.problem]}</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}
