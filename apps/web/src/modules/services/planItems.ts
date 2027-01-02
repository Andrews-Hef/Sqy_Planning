import type { Person, Plan, PlanItem, PlanItemPart, PlanLead, PlanPosture, Song, TechnicalNeed } from '@rassemble/shared'
import { addMinutes, formatTime, fullName, normalize } from '../../lib/format'
import { itemOffsets } from './planUtils'

export const POSTURES: Record<PlanPosture, string> = { sitting: 'Assis', standing: 'Debout', kneeling: 'À genoux', sittingStanding: 'Assis ou debout' }

/** In the order shown, and saved. */
export const TECHNICAL_NEEDS: { id: TechnicalNeed; name: string }[] = [
  { id: 'handheldMic', name: 'Micro à main sans fil' },
  { id: 'headsetMic', name: 'Micro-casque' },
  { id: 'standMic', name: 'Micro sur pied' },
  { id: 'instrument', name: 'Branchement d’un instrument' },
  { id: 'soundtrack', name: 'Bande-son' },
  { id: 'lectern', name: 'Pupitre' },
]

export const needNames = (item: PlanItemPart) => TECHNICAL_NEEDS.filter((n) => item.needs?.includes(n.id)).map((n) => n.name)

/** Something for the technical team to prepare. */
export const isTechnical = (item: PlanItem) => item.kind === 'media' || !!(item.needs?.length || item.technicalNotes || item.media?.length)

/** Names of who leads an item, '' when nobody is named. */
export const leadNames = (lead: PlanLead, peopleById: Map<string, Pick<Person, 'firstName' | 'lastName'>>) => {
  const person = lead.personId ? peopleById.get(lead.personId) : undefined
  return [person && fullName(person), lead.leadName].filter(Boolean).join(' et ')
}

/** Every role of an order of service, in order, with who leads its first item. */
export function planRoles(items: PlanItem[]): (PlanLead & { role: string })[] {
  const roles = new Map<string, PlanLead & { role: string }>()
  for (const { role, personId, leadName } of items) if (role && !roles.has(role)) roles.set(role, { role, personId, leadName })
  return [...roles.values()]
}

/** A typed name: the fiche when exactly one has it, otherwise the text itself (a guest, several people). */
export function leadFromText(text: string, people: Person[]): PlanLead {
  const name = text.trim().replace(/\s+/g, ' ')
  if (!name) return {}
  const found = people.filter((p) => normalize(fullName(p)) === normalize(name))
  return found.length === 1 ? { personId: found[0].id } : { leadName: name }
}

/** As saved: nothing empty, needs in their usual order. */
export function cleanPart(part: PlanItemPart): PlanItemPart {
  const needs = TECHNICAL_NEEDS.filter((n) => part.needs?.includes(n.id)).map((n) => n.id)
  const media = (part.media ?? []).map(({ label, url }) => ({ label: label.trim(), ...(url?.trim() && { url: url.trim() }) }))
  return {
    description: part.description?.trim() || undefined,
    needs: needs.length ? needs : undefined,
    technicalNotes: part.technicalNotes?.trim() || undefined,
    media: media.length ? media : undefined,
  }
}

/** The title of an item after choosing a song: a name of its own (« Chant de repentance ») stays, that of the previous song goes. */
export const titleWithSong = (title: string, picked?: Song, previous?: Song) => (picked && (!title.trim() || title === previous?.title) ? picked.title : title)

/** To paste in a message to the technical team. */
export function technicalText(plan: Plan, peopleById: Map<string, Pick<Person, 'firstName' | 'lastName'>>): string {
  const offsets = itemOffsets(plan)
  return plan.items
    .flatMap((it, i) => {
      if (!isTechnical(it)) return []
      const who = leadNames(it, peopleById) || it.role
      return [
        [
          `${formatTime(addMinutes(plan.date, offsets[i]))} ${it.title}${who ? ` (${who})` : ''}`,
          ...(it.needs?.length ? [`  Matériel : ${needNames(it).join(', ')}`] : []),
          ...(it.technicalNotes ? [`  ${it.technicalNotes}`] : []),
          ...(it.media ?? []).map((m) => `  À projeter : ${m.label}${m.url ? ` ${m.url}` : ''}`),
        ].join('\n'),
      ]
    })
    .join('\n\n')
}
