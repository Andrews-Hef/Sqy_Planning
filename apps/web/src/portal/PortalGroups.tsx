import { ChevronRight, Clock, LogOut, MapPin, SearchX } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../components/ui/Avatar'
import { BackLink } from '../components/ui/BackLink'
import { Button } from '../components/ui/Button'
import { Card, EmptyCard } from '../components/ui/Card'
import { ChoiceBadge } from '../components/ui/ChoiceBadge'
import { HistoryPending } from '../components/ui/HistoryPending'
import { EmptyState } from '../components/ui/PageHeader'
import { formatRelative } from '../lib/format'
import { useHistory } from '../lib/useHistory'
import { AddMembersButton } from '../modules/groups/AddMembersButton'
import { GroupBadges } from '../modules/groups/GroupBadges'
import { GroupChat } from '../modules/groups/GroupChat'
import { GroupFiles } from '../modules/groups/GroupFiles'
import { GroupLinks } from '../modules/groups/GroupLinks'
import { GroupMeetings } from '../modules/groups/GroupMeetings'
import { GroupRequests } from '../modules/groups/GroupRequests'
import { bySentAt, groupsToDiscover, leaveWarning } from '../modules/groups/groupUtils'
import { useCanManageGroup } from '../modules/groups/useCanManageGroup'
import { useAppStore, usePeopleById } from '../store/useAppStore'
import { JoinGroup } from './JoinGroup'
import { GroupMembersButton } from './messages/GroupMembersButton'

export function PortalGroups() {
  const me = useAppStore((s) => s.currentUserId)
  const groups = useAppStore((s) => s.groups)
  const messages = useAppStore((s) => s.groupMessages)
  const requests = useAppStore((s) => s.groupRequests)
  const mine = groups.filter((g) => g.memberIds.includes(me))
  const others = groupsToDiscover(groups, requests, me)

  const lastMessage = (groupId: string) =>
    messages.filter((m) => m.groupId === groupId).sort(bySentAt).at(-1)

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold tracking-tight">Mes groupes</h1>

      <div className="space-y-3">
        {mine.map((g) => {
          const last = lastMessage(g.id)
          return (
            <Link key={g.id} to={`/portal/groups/${g.id}`} className="block">
              <Card className="flex items-center gap-3 p-4 transition hover:-translate-y-0.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    <span className="min-w-0">{g.name}</span> <GroupBadges group={g} />
                  </div>
                  <div className="truncate text-sm text-ink-soft">{last ? `${formatRelative(last.sentAt)} · ${last.text}` : g.schedule}</div>
                </div>
                <ChevronRight className="size-4 shrink-0 text-slate-300" />
              </Card>
            </Link>
          )
        })}
        {mine.length === 0 && <EmptyCard>Vous ne faites partie d’aucun groupe.</EmptyCard>}
      </div>

      {others.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Découvrir d’autres groupes</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {others.map((g) => (
              <Card key={g.id} className="p-4">
                <ChoiceBadge list="groupCategories" id={g.category} />
                <div className="mt-2 font-semibold">{g.name}</div>
                <div className="mt-0.5 text-sm text-ink-soft">{g.schedule}</div>
                <JoinGroup group={g} />
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

export function PortalGroup() {
  const { groupId } = useParams()
  const me = useAppStore((s) => s.currentUserId)
  const navigate = useNavigate()
  const group = useAppStore((s) => s.groups.find((g) => g.id === groupId))
  const removeGroupMember = useAppStore((s) => s.removeGroupMember)
  const peopleById = usePeopleById()
  const canManage = useCanManageGroup(group)
  const isMember = group?.memberIds.includes(me)
  const discussion = useHistory(group && isMember ? `messages/${group.id}` : undefined)

  if (!group) {
    return (
      <Card>
        <EmptyState icon={<SearchX className="size-6" />} title="Groupe introuvable" page>
          <Link to="/portal/groups" className="font-semibold text-(--accent) hover:underline">
            Retour à mes groupes
          </Link>
        </EmptyState>
      </Card>
    )
  }

  const leave = () => {
    if (!confirm(leaveWarning(group, me))) return
    removeGroupMember(group.id, me)
    navigate('/portal/groups')
  }
  const members = group.memberIds.map((id) => peopleById.get(id)).filter((p) => p !== undefined)

  return (
    <div className="space-y-4">
      <BackLink to="/portal/groups">Mes groupes</BackLink>
      <Card className="p-4">
        <h1 className="text-xl font-bold">{group.name}</h1>
        <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-ink-soft">
          {group.schedule && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <Clock className="size-3.5 shrink-0" /> <span className="min-w-0">{group.schedule}</span>
            </span>
          )}
          {group.location && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <MapPin className="size-3.5 shrink-0" /> <span className="min-w-0">{group.location}</span>
            </span>
          )}
        </div>
        <div className="mt-3 flex -space-x-2">
          {members.slice(0, 8).map((p) => (
            <Avatar key={p.id} person={p} size="sm" className="ring-2 ring-white" />
          ))}
          {members.length > 8 && <span className="pl-3 text-xs text-ink-soft">+{members.length - 8}</span>}
        </div>
        {isMember && (
          <div className="mt-4 flex flex-wrap gap-2">
            <GroupMembersButton members={members} />
            {group.access === 'confidential' && canManage && <AddMembersButton group={group} />}
            <Button size="sm" variant="danger" onClick={leave}>
              <LogOut className="size-4" /> Quitter le groupe
            </Button>
          </div>
        )}
      </Card>
      <GroupRequests group={group} />
      {isMember && <GroupMeetings group={group} history={discussion} />}
      {isMember && <GroupLinks group={group} />}
      {isMember && <GroupFiles group={group} />}
      {isMember ? (
        <Card className="flex h-[60vh] min-h-96 flex-col">
          {discussion.ready ? (
            <GroupChat key={group.id} groupId={group.id} className="flex-1" />
          ) : (
            <HistoryPending error={discussion.error} retry={discussion.retry} />
          )}
        </Card>
      ) : (
        <EmptyCard>La discussion est réservée aux membres du groupe.</EmptyCard>
      )}
    </div>
  )
}
