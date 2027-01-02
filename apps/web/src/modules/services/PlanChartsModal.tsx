import type { Plan } from '@rassemble/shared'
import { Modal } from '../../components/ui/Modal'
import { useAppStore } from '../../store/useAppStore'
import { ArrangementView } from './ArrangementView'
import { SongFiles } from './SongFiles'
import { SongLinks } from './SongLinks'
import { playedAs } from './songArrangements'

/** The plan's songs in order, each with that day's arrangement and key. Read-only, for the team as for admins. */
export function PlanChartsModal({ open, onClose, plan }: { open: boolean; onClose: () => void; plan: Plan }) {
  const songs = useAppStore((s) => s.songs)
  const items = plan.items.filter((it) => it.kind === 'song')

  return (
    <Modal open={open} onClose={onClose} title={`Accords : ${plan.title}`} size="lg">
      {items.length === 0 ? (
        <p className="text-sm text-ink-soft">Ce déroulé ne contient aucun chant.</p>
      ) : (
        <ol className="space-y-6">
          {items.map((it, i) => {
            const song = songs.find((s) => s.id === it.songId)
            const { arrangement, key } = playedAs(it, song)
            return (
              <li key={it.id}>
                <h3 className="mb-1 font-semibold">
                  {i + 1}. {song && song.title !== it.title ? `${it.title} : ${song.title}` : it.title}
                  {song && song.arrangements.length > 1 && arrangement && <span className="font-normal text-ink-soft"> · {arrangement.name}</span>}
                </h3>
                {song && <SongLinks song={song} />}
                {song && <SongFiles songId={song.id} />}
                {arrangement ? (
                  <ArrangementView arrangement={arrangement} playedKey={key} />
                ) : (
                  <p className="text-sm text-ink-soft">{key ? `Tonalité : ${key}. ` : ''}Ce chant n’est pas relié à la bibliothèque.</p>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </Modal>
  )
}
