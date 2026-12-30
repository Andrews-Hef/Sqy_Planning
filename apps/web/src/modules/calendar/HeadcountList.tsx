import { Pencil, Trash2 } from 'lucide-react'
import { IconButton } from '../../components/ui/Button'
import { formatDateYear, formatTime } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { detailLabel, presentLabel, type HeadcountRow } from './headcountUtils'

export function HeadcountList({ rows, onEdit }: { rows: HeadcountRow[]; onEdit: (row: HeadcountRow) => void }) {
  const removeHeadcount = useAppStore((s) => s.removeHeadcount)
  return (
    <ul className="divide-y divide-line">
      {rows.map((row) => {
        const { headcount, entry } = row
        const name = `${entry.title}, ${formatDateYear(entry.start)}`
        return (
          <li key={headcount.id} className="flex items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium break-words">{entry.title}</div>
              <div className="text-sm text-ink-soft">
                {formatDateYear(entry.start)} · {formatTime(entry.start)}
              </div>
              <div className="text-sm text-ink-soft">{detailLabel(headcount)}</div>
            </div>
            <div className="shrink-0 font-semibold tabular-nums">{presentLabel(headcount.total)}</div>
            <div className="flex shrink-0">
              <IconButton aria-label={`Modifier le comptage : ${name}`} onClick={() => onEdit(row)}>
                <Pencil className="size-4" />
              </IconButton>
              <IconButton aria-label={`Supprimer le comptage : ${name}`} className="hover:text-red-600" onClick={() => confirm(`Supprimer le comptage « ${name} » ?`) && removeHeadcount(headcount.id)}>
                <Trash2 className="size-4" />
              </IconButton>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
