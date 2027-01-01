import { useMemo } from 'react'
import { AddFile } from '../../components/files/AddFile'
import { FileList } from '../../components/files/FileList'
import { useAppStore } from '../../store/useAppStore'

/** Same as MAX_SONG_FILES in the API. */
const MAX_FILES = 10

/** Scores and recordings of a song, to rehearse. `canManage`: on its sheet only. */
export function SongFiles({ songId, canManage = false }: { songId: string; canManage?: boolean }) {
  const all = useAppStore((s) => s.files)
  const files = useMemo(() => all.filter((f) => f.songId === songId), [all, songId])
  if (!canManage) return <FileList files={files} className="divide-y divide-line" />
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">Fichiers</h3>
      <FileList files={files} canManage className="mb-3 divide-y divide-line rounded-xl border border-line px-3" />
      <AddFile owner={{ songId }} count={files.length} max={MAX_FILES} hint="L’équipe qui joue ce chant pourra les lire. Déposez seulement ce que votre église a le droit de partager." />
    </div>
  )
}
