import type { Announcement, CalendarEvent, Group, GroupLink, GroupMeeting, Headcount, Household, Pathway, PersonList, Plan, PlanItem, Resource, ServiceType, Task } from '@rassemble/shared'
import type { FormEvent, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GroupFormModal } from '../modules/groups/GroupFormModal'
import { GroupLinkFormModal } from '../modules/groups/GroupLinkFormModal'
import { EditAnnouncementForm } from '../modules/announcements/AnnouncementForm'
import { EventFormModal } from '../modules/calendar/EventFormModal'
import { HeadcountFormModal } from '../modules/calendar/HeadcountFormModal'
import { MeetingFormModal } from '../modules/groups/MeetingFormModal'
import { ListFormModal } from '../modules/people/ListFormModal'
import { PathwayFormModal } from '../modules/people/pathways/PathwayFormModal'
import { ServicePreferences } from '../modules/services/ServicePreferences'
import { ItemEditor } from '../modules/services/OrderOfService'
import { SeatsForm } from '../modules/services/OpenPositionControl'
import { PartForm } from '../portal/MyParts'
import { TeamForm, TypeForm } from '../modules/services/ServicesSetupPage'
import { PlanFormModal } from '../modules/services/PlanFormModal'
import { useAppStore } from '../store/useAppStore'
import { ResourceForm } from '../modules/calendar/ResourceForm'
import { RenameHouseholdForm } from '../modules/people/RenameHouseholdForm'
import { TaskFormModal } from '../modules/tasks/TaskFormModal'
import { api } from './api'

/** The form just rendered: these tests have no DOM to submit it from. */
const rendered = vi.hoisted(() => ({ submit: undefined as undefined | ((e: FormEvent) => Promise<void>) }))
vi.mock('react/jsx-dev-runtime', async (load) => {
  const real = await load<typeof import('react/jsx-dev-runtime')>()
  const jsxDEV: typeof real.jsxDEV = (type, props, ...rest) => {
    if (type === 'form') rendered.submit = (props as { onSubmit: typeof rendered.submit }).onSubmit
    return real.jsxDEV(type, props, ...rest)
  }
  return { ...real, jsxDEV }
})
vi.mock('../components/ui/Modal', () => ({ Modal: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null) }))

beforeEach(() => vi.stubGlobal('document', { activeElement: null }))
afterEach(() => vi.unstubAllGlobals())

const nothing = () => {}
const task: Task = { id: 't', title: 'Appeler', details: 'Mot', dueDate: '2027-01-03', assigneeId: 'u', personId: 'p', createdAt: '2026-12-01T10:00:00.000Z' }
const room: Resource = { id: 's', name: 'Salle', kind: 'room', description: 'Étage', capacity: 20, quantity: 1 }
const group: Group = { id: 'g', name: 'Groupe', category: 'maison', description: 'Texte', leaderId: 'p', schedule: 'Mardi', location: 'Salle', access: 'open', memberIds: ['p'] }
const link: GroupLink = { id: 'l', groupId: 'g', title: 'Lien', url: 'https://exemple.fr', note: 'Note' }
const announcement: Announcement = { id: 'a', title: 'Repas', body: 'Texte', startDate: '2031-01-01', endDate: '2031-01-05', contact: 'Accueil', location: '', audience: '', link: '', channels: ['portail'], status: 'accepted', rejectionReason: '', createdAt: '2026-12-01T10:00:00.000Z' } as unknown as Announcement
const event: CalendarEvent = { id: 'e', title: 'Fête', category: 'communaute', start: '2031-01-05T18:00:00.000Z', durationMin: 60, location: 'Salle', checkInEnabled: false, bookings: [{ resourceId: 's', quantity: 1 }], registration: { maxPerSignup: 2, question: '', confirmedSeats: 3, waitlistSeats: 0 } }
const headcount: Headcount = { id: 'h', eventId: 'e', total: 10 } as Headcount
const item: PlanItem = { id: 'i', kind: 'song', title: 'Chant', durationMin: 5, songId: 'c' }
const prepared: PlanItem = { id: 'j', kind: 'item', title: 'Histoire', durationMin: 8, posture: 'sitting', role: 'Histoire des enfants', leadName: 'Un invité', needs: ['handheldMic', 'lectern'], technicalNotes: 'Deux micros', media: [{ label: 'Vidéo', url: 'https://exemple.org' }, { label: 'Clé USB' }] }
const plan: Plan = { id: 'p', serviceTypeId: 'y', title: 'Culte', date: '2031-01-05T09:00:00.000Z', items: [item], assignments: [] } as unknown as Plan
const meeting: GroupMeeting = { id: 'm', groupId: 'g', date: '2031-01-06', startTime: '19:00', endTime: '21:00', start: '2031-01-06T18:00:00.000Z', end: '2031-01-06T20:00:00.000Z', location: '', note: '', cancelled: false, counts: { yes: 1, no: 0, maybe: 0 } }
const list: PersonList = { id: 'l', name: 'Jeunes', criteria: { status: 'membre', age: { max: 25 } } }
const pathway: Pathway = { id: 'w', name: 'Accueil', steps: [{ id: '1', name: 'Un' }, { id: '2', name: 'Deux', days: 7 }] }
const household: Household = { id: 'f', name: 'Foyer', members: [] }

describe('formulaire de modification : seuls les champs changés partent', () => {
  it.each<[string, ReactNode, () => { mockReturnValue: (v: Promise<never>) => unknown; mock: { calls: unknown[][] } }]>([
    ['tâche', <TaskFormModal draft={task} onClose={nothing} />, () => vi.spyOn(api.tasks, 'update')],
    ['salle', <ResourceForm resource={room} kind="room" onDone={nothing} />, () => vi.spyOn(api.resources, 'update')],
    ['groupe', <GroupFormModal open group={group} onClose={nothing} />, () => vi.spyOn(api.groups, 'update')],
    ['lien d’un groupe', <GroupLinkFormModal open groupId="g" link={link} onClose={nothing} />, () => vi.spyOn(api.groups, 'updateLink')],
    ['foyer', <RenameHouseholdForm household={household} onDone={nothing} />, () => vi.spyOn(api.households, 'rename')],
  ])('%s : enregistré tel quel, aucun champ', (_, form, spy) => {
    const update = spy()
    update.mockReturnValue(new Promise<never>(nothing))
    renderToStaticMarkup(form)
    void rendered.submit!({ preventDefault: nothing } as FormEvent)
    expect(update.mock.calls[0].at(-1)).toEqual({ previous: {} })
  })

  const submitted = (form: ReactNode, update: { mockReturnValue: (v: Promise<never>) => unknown; mock: { calls: unknown[][] } }) => {
    update.mockReturnValue(new Promise<never>(nothing))
    renderToStaticMarkup(<MemoryRouter>{form}</MemoryRouter>)
    void rendered.submit!({ preventDefault: nothing } as FormEvent)
    return update.mock.calls[0]?.at(-1)
  }

  it.each<[string, () => unknown]>([
    ['annonce', () => submitted(<EditAnnouncementForm announcement={announcement} onDone={nothing} />, vi.spyOn(api.announcements, 'update'))],
    ['événement, sans ses places déjà prises', () => submitted(<EventFormModal open event={event} onClose={nothing} />, vi.spyOn(api.events, 'update'))],
    ['équipe', () => submitted(<TeamForm team={{ id: 'q', name: 'Louange', tag: 'Louange', positions: ['Chant'], serviceTypeIds: ['z', 'y'] }} onDone={nothing} />, vi.spyOn(api.teams, 'update'))],
    ['type de culte', () => submitted(<TypeForm type={{ id: 'y', name: 'Culte', defaultTime: '10:00', category: 'culte', template: [] }} onDone={nothing} />, vi.spyOn(api.serviceTypes, 'update'))],
    ['places d’un poste ouvert', () => submitted(<SeatsForm current={{ id: 'o', planId: 'p', teamId: 'q', position: 'Chant', seats: 3 }} target={{ planId: 'p', teamId: 'q', position: 'Chant' }} onDone={nothing} />, vi.spyOn(api.openPositions, 'setSeats'))],
    ['élément du déroulé', () => submitted(<ItemEditor plan={plan} item={item} onDone={nothing} />, vi.spyOn(api.plans, 'updateItem'))],
    ['élément du déroulé complet', () => submitted(<ItemEditor plan={plan} item={prepared} onDone={nothing} />, vi.spyOn(api.plans, 'updateItem'))],
    ['moment à préparer', () => submitted(<PartForm planId="p" item={prepared} onDone={nothing} />, vi.spyOn(api.plans, 'updatePart'))],
    ['rencontre', () => submitted(<MeetingFormModal open group={group} meeting={meeting} onClose={nothing} />, vi.spyOn(api.groups, 'updateMeeting'))],
    ['liste de personnes', () => submitted(<ListFormModal draft={list} onClose={nothing} onSaved={nothing} />, vi.spyOn(api.personLists, 'update'))],
    ['préférences', () => submitted(<ServicePreferences personId="p" />, vi.spyOn(api.servicePreferences, 'save'))],
    ['parcours', () => submitted(<PathwayFormModal draft={pathway} onClose={nothing} onSaved={nothing} />, vi.spyOn(api.pathways, 'update'))],
  ])('%s : enregistré tel quel, aucun champ', (_, submit) => {
    expect(submit()).toEqual({ previous: {} })
  })

  it('culte : enregistré tel quel, aucun champ', () => {
    const type: ServiceType = { id: 'y', name: 'Culte', defaultTime: '10:00', category: 'culte', template: [] } as unknown as ServiceType
    // Rendered without a DOM, a component reads the first state of the store.
    const first = useAppStore.getInitialState()
    const { serviceTypes } = first
    first.serviceTypes = [type]
    expect(submitted(<PlanFormModal open plan={plan} onClose={nothing} />, vi.spyOn(api.plans, 'update'))).toEqual({ previous: {} })
    first.serviceTypes = serviceTypes
  })

  it('comptage : ses trois nombres partent toujours ensemble, avec ceux de l’ouverture', () => {
    const entry = { id: 'e', kind: 'event' as const, title: 'Fête', category: 'communaute' as const, start: event.start, durationMin: 60, location: '', checkInEnabled: false }
    const numbers = { total: 10, adults: null, children: null }
    expect(submitted(<HeadcountFormModal open entries={[entry]} headcount={headcount} onClose={nothing} />, vi.spyOn(api.headcounts, 'update'))).toEqual({ ...numbers, previous: numbers })
  })
})
