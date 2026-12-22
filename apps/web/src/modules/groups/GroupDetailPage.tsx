import { ArrowLeft, Clock, Crown, MapPin, Pencil, SearchX, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../../components/ui/Avatar'
import { MembershipBadge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/PageHeader'
import { cn, fullName } from '../../lib/format'
import { useAppStore, usePeopleById } from '../../store/useAppStore'
import { AddMembersButton } from './AddMembersButton'
import { GroupBadges } from './GroupBadges'
import { GroupChat } from './GroupChat'
import { GroupLinks } from './GroupLinks'
import { GroupMeetings } from './GroupMeetings'
import { GroupFormModal } from './GroupFormModal'
import { GroupRequests } from './GroupRequests'
import { GROUP_CATEGORIES } from './groupMeta'

export function GroupDetailPage() {
  const { groupId } = useParams()
  const navigate = useNavigate()
  const group = useAppStore((s) => s.groups.find((g) => g.id === groupId))
  const removeGroupMember = useAppStore((s) => s.removeGroupMember)
  const removeGroup = useAppStore((s) => s.removeGroup)
  const peopleById = usePeopleById()
  const [editing, setEditing] = useState(false)

  if (!group) {
    return (
      <Card>
        <EmptyState icon={<SearchX className="size-6" />} title="Groupe introuvable">
          <Link to="/groups" className="font-semibold text-(--accent) hover:underline">
            Retour aux groupes
          </Link>
        </EmptyState>
      </Card>
    )
  }

  const cat = GROUP_CATEGORIES[group.category]
  const members = group.memberIds
    .map((id) => peopleById.get(id))
    .filter((p) => p !== undefined)
    .sort((a, b) => Number(b.id === group.leaderId) - Number(a.id === group.leaderId) || a.lastName.localeCompare(b.lastName, 'fr'))

  const remove = () => {
    if (confirm(`Supprimer le groupe « ${group.name} », sa discussion, ses rencontres et ses liens ?`)) {
      removeGroup(group.id)
      navigate('/groups')
    }
  }

  return (
    <>
      <Link to="/groups" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" /> Groupes
      </Link>

      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', cat.className)}>{cat.label}</span>
              <GroupBadges group={group} />
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">{group.name}</h1>
            {group.description && <p className="mt-1 max-w-2xl text-ink-soft">{group.description}</p>}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
              {group.schedule && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-4" /> {group.schedule}
                </span>
              )}
              {group.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4" /> {group.location}
                </span>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Modifier
            </Button>
            <Button variant="danger" onClick={remove} aria-label="Supprimer le groupe">
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>
      </Card>

      <GroupRequests group={group} className="mb-6" />
      <GroupMeetings group={group} className="mb-6" />
      <GroupLinks group={group} className="mb-6" />

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-semibold">
              Inscrits <span className="font-normal text-ink-soft">({members.length})</span>
            </h2>
            <AddMembersButton group={group} />
          </div>
          <ul className="divide-y divide-line">
            {members.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-5 py-2.5">
                <Avatar person={p} size="sm" />
                <div className="min-w-0 flex-1">
                  <Link to={`/people/${p.id}`} className="block truncate text-sm font-medium hover:underline">
                    {fullName(p)}
                  </Link>
                  {p.id === group.leaderId ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-(--accent)">
                      <Crown className="size-3" /> Responsable
                    </span>
                  ) : (
                    <MembershipBadge status={p.status} />
                  )}
                </div>
                <IconButton aria-label={`Retirer ${fullName(p)} du groupe`} className="hover:text-red-600" onClick={() => removeGroupMember(group.id, p.id)}>
                  <X className="size-4" />
                </IconButton>
              </li>
            ))}
            {members.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-soft">Personne n’est encore inscrit.</li>}
          </ul>
        </Card>

        <Card className="flex h-[560px] flex-col lg:col-span-3">
          <div className="border-b border-line px-5 py-4">
            <h2 className="font-semibold">Discussion</h2>
            <p className="text-sm text-ink-soft">Visible par les membres du groupe</p>
          </div>
          <GroupChat groupId={group.id} className="flex-1" />
        </Card>
      </div>

      <GroupFormModal open={editing} onClose={() => setEditing(false)} group={group} />
    </>
  )
}
