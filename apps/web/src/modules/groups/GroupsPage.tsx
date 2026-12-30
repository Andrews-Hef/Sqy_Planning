import { Clock, MapPin, MessageCircle, Plus, SearchX } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState, PageHeader } from '../../components/ui/PageHeader'
import { SearchInput } from '../../components/ui/SearchInput'
import { cn, fullName, normalize, plural } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import type { Group, GroupCategory } from '@rassemble/shared'
import { GroupBadges } from './GroupBadges'
import { GroupFormModal } from './GroupFormModal'
import { GROUP_CATEGORIES } from './groupMeta'
import { messagesOf } from './groupUtils'

export function GroupsPage() {
  const groups = useAppStore((s) => s.groups)
  const navigate = useNavigate()
  const [category, setCategory] = useState<GroupCategory | 'all'>('all')
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)

  const filtered = useMemo(() => {
    const q = normalize(query.trim())
    return groups
      .filter((g) => category === 'all' || g.category === category)
      .filter((g) => !q || normalize(`${g.name} ${g.description} ${g.location}`).includes(q))
  }, [groups, category, query])

  return (
    <>
      <PageHeader
        title="Groupes"
        subtitle={plural(groups.length, 'groupe ou équipe', 'groupes et équipes')}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Nouveau groupe
          </Button>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer par catégorie">
          {(['all', ...Object.keys(GROUP_CATEGORIES)] as (GroupCategory | 'all')[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-sm font-semibold transition',
                category === c ? 'border-(--accent) accent-fill text-white' : 'border-line bg-white text-ink-soft hover:border-(--accent)/40 hover:text-ink',
              )}
            >
              {c === 'all' ? 'Tous' : GROUP_CATEGORIES[c].label}
            </button>
          ))}
        </div>
        <SearchInput className="ml-auto w-full sm:w-64" aria-label="Rechercher un groupe" placeholder="Rechercher…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState icon={<SearchX className="size-6" />} title="Aucun groupe trouvé" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((g) => (
            <GroupCard key={g.id} group={g} />
          ))}
        </div>
      )}

      <GroupFormModal open={creating} onClose={() => setCreating(false)} onSaved={(id) => navigate(`/groups/${id}`)} />
    </>
  )
}

function GroupCard({ group }: { group: Group }) {
  const peopleById = usePeopleById()
  const messageCount = useAppStore((s) => messagesOf(s.messageCounts, group.id))
  const leader = group.leaderId ? peopleById.get(group.leaderId) : undefined
  const members = group.memberIds.map((id) => peopleById.get(id)).filter((p) => p !== undefined)
  const cat = GROUP_CATEGORIES[group.category]

  return (
    <Link to={`/groups/${group.id}`} className="group block">
      <Card className="flex h-full flex-col p-5 transition group-hover:border-(--accent)/40 group-hover:-translate-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', cat.className)}>{cat.label}</span>
          <GroupBadges group={group} />
        </div>
        <h2 className="mt-3 font-semibold">{group.name}</h2>
        <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{group.description}</p>
        <div className="mt-3 space-y-1 text-sm text-ink-soft">
          {group.schedule && (
            <div className="flex items-center gap-1.5">
              <Clock className="size-3.5 shrink-0" /> <span className="min-w-0">{group.schedule}</span>
            </div>
          )}
          {group.location && (
            <div className="flex items-center gap-1.5">
              <MapPin className="size-3.5 shrink-0" /> <span className="min-w-0">{group.location}</span>
            </div>
          )}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          <div className="flex min-w-0 items-center">
            <div className="flex shrink-0 -space-x-2">
              {members.slice(0, 5).map((p) => (
                <Avatar key={p.id} person={p} size="sm" className="ring-2 ring-white" />
              ))}
            </div>
            <span className="ml-2 min-w-0 text-xs text-ink-soft">
              {plural(members.length, 'membre')}
              {leader && ` · resp. ${fullName(leader)}`}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-ink-soft">
            <MessageCircle className="size-3.5" /> {messageCount}
          </span>
        </div>
      </Card>
    </Link>
  )
}
