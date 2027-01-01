import type { Group } from '@rassemble/shared'
import { useMemo } from 'react'
import { AddFile } from '../../components/files/AddFile'
import { FileList } from '../../components/files/FileList'
import { Card } from '../../components/ui/Card'
import { useAppStore } from '../../store/useAppStore'
import { useCanManageGroup } from './useCanManageGroup'

/** Same as MAX_GROUP_FILES in the API. */
const MAX_FILES = 20

/** Files of a group, read by its members. Its leader and admins also manage them. */
export function GroupFiles({ group, className }: { group: Group; className?: string }) {
  const all = useAppStore((s) => s.files)
  const canManage = useCanManageGroup(group)
  const files = useMemo(() => all.filter((f) => f.groupId === group.id), [all, group.id])

  return (
    <Card className={className}>
      <h2 className="border-b border-line px-5 py-4 font-semibold">Fichiers</h2>
      <FileList files={files} canManage={canManage} className="divide-y divide-line px-5 py-2" />
      {files.length === 0 && <p className="px-5 py-6 text-center text-sm text-ink-soft">Aucun fichier pour l’instant.</p>}
      {canManage && (
        <div className="border-t border-line px-5 py-4">
          <AddFile owner={{ groupId: group.id }} count={files.length} max={MAX_FILES} hint="Tous les membres du groupe peuvent les lire." />
        </div>
      )}
    </Card>
  )
}
