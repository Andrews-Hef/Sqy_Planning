import type { Group, GroupJoinRequest, MessageCount } from '@rassemble/shared'

/** Requests left once `group` has changed: none from its members, none at all if it is confidential. */
export const withoutSettledRequests = (requests: GroupJoinRequest[], group: Group) =>
  requests.filter((r) => r.groupId !== group.id || (group.access !== 'confidential' && !group.memberIds.includes(r.personId)))

export const pendingRequests = (requests: GroupJoinRequest[], groupId: string) => requests.filter((r) => r.groupId === groupId && r.status === 'pending')

export const requestOf = (requests: GroupJoinRequest[], groupId: string, personId: string) => requests.find((r) => r.groupId === groupId && r.personId === personId)

/**
 * Groups offered in the portal: not mine, not confidential (an admin receives those too),
 * and no service team, unless I already have a request to follow there.
 */
export const groupsToDiscover = (groups: Group[], requests: GroupJoinRequest[], me: string) =>
  groups.filter((g) => !g.memberIds.includes(me) && g.access !== 'confidential' && (g.category !== 'equipe' || !!requestOf(requests, g.id, me)))

export const messagesOf = (counts: MessageCount[], groupId: string) => counts.find((c) => c.groupId === groupId)?.messages ?? 0

/** The counts once a message is sent. A group without any has no line. */
export const withOneMore = (counts: MessageCount[], groupId: string): MessageCount[] => [
  ...counts.filter((c) => c.groupId !== groupId),
  { groupId, messages: messagesOf(counts, groupId) + 1 },
]

/** Most links in a group (same limit as the API). */
export const MAX_LINKS = 20

/** Site a link really leads to, shown next to its title. */
export const linkHost = (url: string) => (URL.canParse(url) ? new URL(url).host : url)

/** Question asked before leaving, with what leaving changes. */
export function leaveWarning(group: Group, me: string): string {
  const lines = [`Quitter le groupe « ${group.name} » ?`]
  if (group.leaderId === me) lines.push('Vous en êtes responsable : il n’aura plus de responsable.')
  if (group.access === 'request') lines.push('Pour revenir, il faudra envoyer une demande.')
  if (group.access === 'confidential') lines.push('Vous ne le verrez plus. Pour revenir, il faudra qu’on vous ajoute.')
  return lines.join('\n')
}
