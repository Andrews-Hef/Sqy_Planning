import { ArrowLeft, ChevronRight, Clock, MapPin } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { Avatar } from '../components/ui/Avatar'
import { Card } from '../components/ui/Card'
import { cn, formatRelative } from '../lib/format'
import { GroupChat } from '../modules/groups/GroupChat'
import { GroupMeetings } from '../modules/groups/GroupMeetings'
import { GROUP_CATEGORIES } from '../modules/groups/groupMeta'
import { useAppStore, usePeopleById } from '../store/useAppStore'

export function PortalGroups() {
  const me = useAppStore((s) => s.currentUserId)
  const groups = useAppStore((s) => s.groups)
  const messages = useAppStore((s) => s.groupMessages)
  const mine = groups.filter((g) => g.memberIds.includes(me))
  const others = groups.filter((g) => !g.memberIds.includes(me) && g.category !== 'equipe')

  const lastMessage = (groupId: string) =>
    messages.filter((m) => m.groupId === groupId).sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0]

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold tracking-tight">Mes groupes</h1>

      <div className="space-y-3">
        {mine.map((g) => {
          const last = lastMessage(g.id)
          return (
            <Link key={g.id} to={`/portal/groups/${g.id}`} className="block">
              <Card className="flex items-center gap-3 p-4 transition hover:shadow-md">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{g.name}</div>
                  <div className="truncate text-sm text-ink-soft">{last ? `${formatRelative(last.sentAt)} · ${last.text}` : g.schedule}</div>
                </div>
                <ChevronRight className="size-4 text-slate-300" />
              </Card>
            </Link>
          )
        })}
        {mine.length === 0 && <Card className="px-4 py-6 text-center text-sm text-ink-soft">Vous ne faites partie d’aucun groupe.</Card>}
      </div>

      {others.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Découvrir d’autres groupes</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {others.map((g) => (
              <Card key={g.id} className="p-4">
                <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', GROUP_CATEGORIES[g.category].className)}>{GROUP_CATEGORIES[g.category].label}</span>
                <div className="mt-2 font-semibold">{g.name}</div>
                <div className="mt-0.5 text-sm text-ink-soft">{g.schedule}</div>
                <JoinButton groupId={g.id} />
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function JoinButton({ groupId }: { groupId: string }) {
  const joinGroup = useAppStore((s) => s.joinGroup)
  return (
    <button type="button" onClick={() => joinGroup(groupId)} className="mt-3 text-sm font-semibold text-(--accent) hover:underline">
      Rejoindre ce groupe
    </button>
  )
}

export function PortalGroup() {
  const { groupId } = useParams()
  const me = useAppStore((s) => s.currentUserId)
  const group = useAppStore((s) => s.groups.find((g) => g.id === groupId))
  const peopleById = usePeopleById()

  if (!group) {
    return (
      <Card className="px-4 py-8 text-center text-sm">
        Groupe introuvable.{' '}
        <Link to="/portal/groups" className="font-semibold text-(--accent)">
          Retour
        </Link>
      </Card>
    )
  }

  const isMember = group.memberIds.includes(me)
  const members = group.memberIds.map((id) => peopleById.get(id)).filter((p) => p !== undefined)

  return (
    <div className="space-y-4">
      <Link to="/portal/groups" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" /> Mes groupes
      </Link>
      <Card className="p-4">
        <h1 className="text-xl font-bold">{group.name}</h1>
        <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-ink-soft">
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" /> {group.schedule}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3.5" /> {group.location}
          </span>
        </div>
        <div className="mt-3 flex -space-x-2">
          {members.slice(0, 8).map((p) => (
            <Avatar key={p.id} person={p} size="sm" className="ring-2 ring-white" />
          ))}
          {members.length > 8 && <span className="pl-3 text-xs text-ink-soft">+{members.length - 8}</span>}
        </div>
      </Card>
      {isMember && <GroupMeetings group={group} />}
      <Card className="flex h-[60vh] min-h-96 flex-col">
        <GroupChat groupId={group.id} canPost={isMember} className="flex-1" />
        {!isMember && <p className="border-t border-line p-3 text-center text-sm text-ink-soft">Rejoignez le groupe pour participer à la discussion.</p>}
      </Card>
    </div>
  )
}
