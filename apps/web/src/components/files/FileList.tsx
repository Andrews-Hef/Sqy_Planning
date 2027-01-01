import type { StoredFile } from '@rassemble/shared'
import { Download, FileMusic, FileText, Play, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { downloadBlob } from '../../lib/download'
import { useSave } from '../../lib/useSave'
import { useAppStore } from '../../store/useAppStore'
import { IconButton } from '../ui/Button'
import { ErrorMessage } from '../ui/ErrorMessage'
import { sizeText } from './fileUtils'

/** Files to listen to or to download. Nothing without any. */
export function FileList({ files, canManage = false, className }: { files: StoredFile[]; canManage?: boolean; className?: string }) {
  if (!files.length) return null
  return (
    <ul className={className} aria-label="Fichiers">
      {files.map((f) => (
        <FileRow key={f.id} file={f} canManage={canManage} />
      ))}
    </ul>
  )
}

function FileRow({ file, canManage }: { file: StoredFile; canManage: boolean }) {
  const remove = useAppStore((s) => s.removeFile)
  const { error, saving: reading, save: run } = useSave()
  const [playing, setPlaying] = useState<Blob>()
  const audio = file.type !== 'application/pdf'
  const Icon = audio ? FileMusic : FileText

  const read = async () => playing ?? (await api.files.read(file.id))

  return (
    <li className="py-2 text-sm">
      <div className="flex items-center gap-3">
        <Icon className="size-5 shrink-0 text-(--accent)" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium break-words">{file.name}</p>
          <p className="text-xs text-ink-soft" role="status">
            {reading ? 'Chargement…' : sizeText(file.size)}
          </p>
        </div>
        <div className="flex shrink-0">
          {audio && !playing && (
            <IconButton disabled={reading} aria-label={`Écouter « ${file.name} »`} title="Écouter" onClick={() => void run(async () => setPlaying(await read()))}>
              <Play className="size-4" />
            </IconButton>
          )}
          <IconButton disabled={reading} aria-label={`Télécharger « ${file.name} »`} title="Télécharger" onClick={() => void run(async () => downloadBlob(await read(), file.name))}>
            <Download className="size-4" />
          </IconButton>
          {canManage && (
            <IconButton aria-label={`Supprimer « ${file.name} »`} title="Supprimer" className="hover:text-red-600" onClick={() => confirm(`Supprimer le fichier « ${file.name} » ?`) && remove(file)}>
              <Trash2 className="size-4" />
            </IconButton>
          )}
        </div>
      </div>
      {playing && <Player content={playing} name={file.name} />}
      {error && <ErrorMessage className="mt-2">{error}</ErrorMessage>}
    </li>
  )
}

function Player({ content, name }: { content: Blob; name: string }) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    const url = URL.createObjectURL(content)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [content])
  return <audio controls autoPlay src={src} aria-label={name} className="mt-2 w-full" />
}
