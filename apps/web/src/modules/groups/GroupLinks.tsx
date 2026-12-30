import type { Group, GroupLink } from '@rassemble/shared'
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useAppStore } from '../../store/useAppStore'
import { GroupLinkFormModal } from './GroupLinkFormModal'
import { linkHost, MAX_LINKS } from './groupUtils'
import { useCanManageGroup } from './useCanManageGroup'

/** Useful links of a group, read by its members. Its leader and admins also manage them. */
export function GroupLinks({ group, className }: { group: Group; className?: string }) {
  const all = useAppStore((s) => s.groupLinks)
  const canManage = useCanManageGroup(group)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<GroupLink>()
  const links = useMemo(() => all.filter((l) => l.groupId === group.id), [all, group.id])
  const full = links.length >= MAX_LINKS

  return (
    <Card className={className}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="font-semibold">Liens utiles</h2>
        {canManage && (
          <Button size="sm" disabled={full} onClick={() => setCreating(true)} aria-label="Ajouter un lien">
            <Plus className="size-4" /> Ajouter
          </Button>
        )}
      </div>
      <ul className="divide-y divide-line">
        {links.map((l) => (
          <LinkRow key={l.id} link={l} canManage={canManage} onEdit={() => setEditing(l)} />
        ))}
        {links.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-soft">Aucun lien pour l’instant.</li>}
      </ul>
      {canManage && full && <p className="border-t border-line px-5 py-3 text-sm text-ink-soft">{MAX_LINKS} liens au plus : supprimez-en un pour en ajouter un autre.</p>}
      <GroupLinkFormModal open={creating} onClose={() => setCreating(false)} groupId={group.id} />
      <GroupLinkFormModal open={!!editing} onClose={() => setEditing(undefined)} groupId={group.id} link={editing} />
    </Card>
  )
}

function LinkRow({ link, canManage, onEdit }: { link: GroupLink; canManage: boolean; onEdit: () => void }) {
  const remove = useAppStore((s) => s.removeGroupLink)

  return (
    <li className="flex items-start gap-3 px-5 py-4">
      <div className="min-w-0 flex-1 break-words">
        <a href={link.url} target="_blank" rel="noopener noreferrer" className="font-medium text-(--accent) hover:underline">
          {link.title} <ExternalLink className="inline size-4" aria-hidden />
          <span className="sr-only">(nouvel onglet)</span>
        </a>
        <div className="text-sm text-ink-soft">{linkHost(link.url)}</div>
        {link.note && <p className="mt-1 text-sm whitespace-pre-line">{link.note}</p>}
      </div>
      {canManage && (
        <div className="flex shrink-0">
          <IconButton aria-label={`Modifier le lien « ${link.title} »`} title="Modifier" onClick={onEdit}>
            <Pencil className="size-4" />
          </IconButton>
          <IconButton
            aria-label={`Supprimer le lien « ${link.title} »`}
            title="Supprimer"
            className="hover:text-red-600"
            onClick={() => confirm(`Supprimer le lien « ${link.title} » ?`) && remove(link)}
          >
            <Trash2 className="size-4" />
          </IconButton>
        </div>
      )}
    </li>
  )
}
