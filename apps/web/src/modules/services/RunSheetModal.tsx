import type { Plan } from '@rassemble/shared'
import { useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { addMinutes, formatTime } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { CopyButton } from '../announcements/CopyButton'
import { ItemNeeds } from './ItemNeeds'
import { isTechnical, leadNames, POSTURES, technicalText } from './planItems'
import { itemOffsets } from './planUtils'

/** The whole order of service to read, or only what the technical team prepares. */
export function RunSheetModal({ open, onClose, plan, technical }: { open: boolean; onClose: () => void; plan: Plan; technical?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={`Déroulé : ${plan.title}`} size="lg">
      {open && <RunSheet plan={plan} startTechnical={technical} />}
    </Modal>
  )
}

function RunSheet({ plan, startTechnical = false }: { plan: Plan; startTechnical?: boolean }) {
  const songs = useAppStore((s) => s.songs)
  const peopleById = usePeopleById()
  const [technical, setTechnical] = useState(startTechnical)
  const offsets = itemOffsets(plan)
  const shown = plan.items.map((item, i) => ({ item, start: formatTime(addMinutes(plan.date, offsets[i])) })).filter(({ item }) => !technical || isTechnical(item))
  const text = technicalText(plan, peopleById)

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-8 items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={technical} onChange={(e) => setTechnical(e.target.checked)} className="accent-(--accent)" /> Seulement la technique
        </label>
        <CopyButton text={text} label="Copier la fiche technique" disabled={!text} />
      </div>
      {shown.length === 0 && <p className="text-sm text-ink-soft">{technical ? 'Aucun besoin technique noté pour l’instant.' : 'Ce déroulé est vide.'}</p>}
      <ol className="divide-y divide-line">
        {shown.map(({ item, start }) => {
          if (item.kind === 'header') {
            return (
              <li key={item.id} className="flex gap-3 bg-(--accent)/5 px-2 py-2 text-sm font-bold">
                <span className="w-12 shrink-0 tabular-nums">{start}</span> <span className="min-w-0 wrap-anywhere">{item.title}</span>
              </li>
            )
          }
          const song = item.songId ? songs.find((s) => s.id === item.songId) : undefined
          const who = leadNames(item, peopleById) || item.role
          return (
            <li key={item.id} className="flex gap-3 px-2 py-2.5">
              <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{start}</span>
              <div className="min-w-0 flex-1 wrap-anywhere">
                <p className="font-medium">{item.title}</p>
                <p className="text-sm text-ink-soft">{[who, item.posture && POSTURES[item.posture], `${item.durationMin} min`].filter(Boolean).join(' · ')}</p>
                {song && song.title !== item.title && <p className="text-sm">{song.title}</p>}
                {item.description && <p className="text-sm whitespace-pre-line">{item.description}</p>}
                <ItemNeeds item={item} />
              </div>
            </li>
          )
        })}
      </ol>
    </>
  )
}
