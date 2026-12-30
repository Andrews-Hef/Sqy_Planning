import type { Plan } from '@rassemble/shared'
import { cn, plural } from '../../lib/format'
import { useAppStore } from '../../store/useAppStore'
import { postStates, type PostState } from './planUtils'

const LOOK: Record<PostState, string> = {
  confirmed: 'border-green-700 bg-green-700',
  pending: 'border-amber-500 bg-amber-300',
  declined: 'border-red-600 bg-red-100',
  empty: 'border-slate-400 border-dashed',
}

/** The posts of a plan, one arch each, and what is left to do in words. */
export function PostArches({ plan, past = false }: { plan: Plan; past?: boolean }) {
  const teams = useAppStore((s) => s.teams)
  const posts = postStates(plan, teams)
  if (posts.length === 0) return <p className="text-sm text-ink-soft">Aucune équipe sur ce type de célébration</p>
  const count = (state: PostState) => posts.filter((p) => p === state).length
  const confirmed = count('confirmed')
  const pending = count('pending')
  const open = count('declined') + count('empty')

  return (
    <div>
      <div className="flex flex-wrap gap-1" aria-hidden>
        {posts.map((state, i) => (
          <span key={i} className={cn('h-4.5 w-3 rounded-t-full rounded-b-[2px] border', LOOK[state])} />
        ))}
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm text-ink-soft">
        {confirmed === posts.length ? (
          <span className="font-semibold text-green-800">Tous les postes sont confirmés</span>
        ) : (
          <span>
            {confirmed} sur {plural(posts.length, 'poste')} {confirmed > 1 ? 'confirmés' : 'confirmé'}
          </span>
        )}
        {pending > 0 && <span className="text-amber-800">{pending} sans réponse</span>}
        {open > 0 && !past && <span className="font-semibold text-red-700">{open} à pourvoir</span>}
      </p>
    </div>
  )
}
