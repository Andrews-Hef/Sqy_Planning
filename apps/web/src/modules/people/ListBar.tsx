import type { PersonList } from '@rassemble/shared'
import { ListPlus, Pencil, Trash2 } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Select } from '../../components/ui/Field'
import { useAppStore } from '../../store/useAppStore'
import { describeCriteria } from './listUtils'

interface Props {
  /** The open list, if any. */
  list?: PersonList
  /** Without an id: back to the whole directory. */
  onOpen: (id?: string) => void
  onCreate: () => void
  onEdit: () => void
}

/** Choice of a saved list, with its criteria and what can be done with it. */
export function ListBar({ list, onOpen, onCreate, onEdit }: Props) {
  const lists = useAppStore((s) => s.personLists)
  const statuses = useAppStore((s) => s.statuses)
  const groups = useAppStore((s) => s.groups)
  const teams = useAppStore((s) => s.teams)
  const customFields = useAppStore((s) => s.customFields)
  const removePersonList = useAppStore((s) => s.removePersonList)

  const remove = (l: PersonList) => {
    if (!confirm(`Supprimer la liste « ${l.name} » ? Les fiches sont conservées.`)) return
    removePersonList(l.id)
    onOpen()
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Select aria-label="Liste enregistrée" value={list?.id ?? ''} onChange={(e) => onOpen(e.target.value || undefined)} className="w-auto max-w-full min-w-44">
        <option value="">Toutes les personnes</option>
        {lists.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </Select>
      {list && (
        <>
          <IconButton aria-label="Modifier la liste" title="Modifier la liste" onClick={onEdit}>
            <Pencil className="size-4" />
          </IconButton>
          <IconButton aria-label="Supprimer la liste" title="Supprimer la liste" className="hover:text-red-600" onClick={() => remove(list)}>
            <Trash2 className="size-4" />
          </IconButton>
        </>
      )}
      <Button variant="ghost" size="sm" onClick={onCreate}>
        <ListPlus className="size-4" /> Nouvelle liste
      </Button>
      {list && (
        <ul aria-label="Critères de la liste" className="flex w-full flex-wrap gap-1.5">
          {describeCriteria(list.criteria, { statuses, groups, teams, customFields }).map((text) => (
            <li key={text} className="max-w-full">
              <Badge className="max-w-full whitespace-normal">{text}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
