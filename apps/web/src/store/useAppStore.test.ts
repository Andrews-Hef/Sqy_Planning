import type { Account, Announcement, BootstrapData, CalendarEvent, Donation, FullSong, Household, PathwayFollowUp, Plan, Registration, Task } from '@rassemble/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { EMPTY } from './state'
import { useAppStore } from './useAppStore'

const plan: Plan = { id: 'p', serviceTypeId: 't', title: 'Culte', series: 'Avent', date: '2027-01-03T09:30:00.000Z', moment: 'morning', items: [], assignments: [] }
const event = { id: 'e', title: 'Repas', category: 'communaute', start: '2027-01-10T11:30:00.000Z', durationMin: 60, location: '', description: 'Un plat', checkInEnabled: false, bookings: [] } as CalendarEvent

const announcement: Announcement = { id: 'a', kind: 'information', title: 'Repas', body: 'Lu', startDate: '2027-01-01', endDate: '2027-01-05', contact: 'Accueil', location: '', audience: '', link: '', channels: ['portail'], status: 'pending', authorId: 'x', createdAt: '2026-12-01T10:00:00.000Z' }

/** JSON drops undefined: what the API would really receive. */
const sent = (body: unknown) => JSON.parse(JSON.stringify(body)) as unknown

afterEach(() => vi.restoreAllMocks())

describe('champ vidé à l’écran', () => {
  it('efface la série d’un culte', () => {
    const update = vi.spyOn(api.plans, 'update').mockResolvedValue(plan)
    useAppStore.setState({ plans: [plan] })
    useAppStore.getState().updatePlan('p', { title: 'Culte', series: undefined })
    expect(sent(update.mock.calls[0][1])).toEqual({ title: 'Culte', series: null })
  })

  it('efface la description d’un événement, sans toucher à ce qui n’est pas envoyé', () => {
    const update = vi.spyOn(api.events, 'update').mockReturnValue(new Promise(() => {}))
    useAppStore.setState({ events: [event] })
    useAppStore.getState().updateEvent('e', { description: undefined })
    expect(sent(update.mock.calls[0][1])).toEqual({ description: null })
  })

  it('efface la date, le responsable et la personne d’une tâche', () => {
    const task: Task = { id: 't', title: 'Appeler', details: '', dueDate: '2027-01-03', assigneeId: 'u', personId: 'x', createdAt: '2026-12-01T10:00:00.000Z' }
    const update = vi.spyOn(api.tasks, 'update').mockResolvedValue(task)
    useAppStore.setState({ tasks: [task] })
    useAppStore.getState().updateTask('t', { dueDate: undefined, assigneeId: undefined, personId: undefined })
    expect(sent(update.mock.calls[0][1])).toEqual({ dueDate: null, assigneeId: null, personId: null })
  })
})

describe('annonce acceptée ou refusée', () => {
  const { id: _id, authorId: _author, createdAt: _date, ...shown } = announcement
  /** The date and time it has not are sent too: one added since then is a change. */
  const previous = { ...shown, eventId: null, eventDate: null, eventTime: null, rejectionReason: null }

  it('part avec ce que l’écran montrait', async () => {
    const review = vi.spyOn(api.announcements, 'review').mockResolvedValue({ ...announcement, status: 'accepted' })
    useAppStore.setState({ announcements: [announcement] })
    useAppStore.getState().acceptAnnouncement(announcement)
    await useAppStore.getState().rejectAnnouncement(announcement, 'Motif')
    expect(review.mock.calls.map(([, body]) => sent(body))).toEqual([{ status: 'accepted', previous }, { status: 'rejected', reason: 'Motif', previous }])
  })

  it('changée depuis : le refus s’affiche et le nouveau texte est chargé', async () => {
    vi.spyOn(api.announcements, 'review').mockRejectedValue(new Error('Refus d’essai.'))
    vi.spyOn(api, 'bootstrap').mockResolvedValue({ ...EMPTY, currentUserId: 'moi', announcements: [{ ...announcement, body: 'Nouveau' }] })
    useAppStore.setState({ announcements: [announcement], error: null, status: 'ready' })
    useAppStore.getState().acceptAnnouncement(announcement)
    await vi.waitFor(() => expect(useAppStore.getState()).toMatchObject({ error: 'Refus d’essai.', announcements: [{ body: 'Nouveau', status: 'pending' }] }))
  })
})

describe('écritures d’un formulaire', () => {
  const refusal = new Error('Refus d’essai.')
  const store = useAppStore.getState()
  const day = { date: '2027-01-03T09:30:00.000Z' }
  const { id: _id, registration: _r, ...eventInput } = event
  const person = { firstName: 'Ana', lastName: 'Essai', email: '', phone: '', address: '', city: '', status: 'visiteur' as const }
  const group = { name: 'G', category: 'maison' as const, description: '', schedule: '', location: '', access: 'open' as const }
  const team = { name: 'E', tag: 'E', positions: [], serviceTypeIds: [] }
  const room = { name: 'S', kind: 'room' as const, description: '', quantity: 1 }

  it.each<[string, () => { mockRejectedValue: (e: Error) => unknown; mock: { calls: unknown[][] } }, () => Promise<unknown>]>([
    ['updateOrganization', () => vi.spyOn(api.organization, 'update'), () => store.updateOrganization({ name: 'X' })],
    ['addPerson', () => vi.spyOn(api.people, 'create'), () => store.addPerson(person, 'nouveau')],
    ['updatePerson', () => vi.spyOn(api.people, 'update'), () => store.updatePerson('x', { notes: 'N' })],
    ['addHousehold', () => vi.spyOn(api.households, 'create'), () => store.addHousehold({ name: 'F', members: [] }, 'nouveau')],
    ['renameHousehold', () => vi.spyOn(api.households, 'rename'), () => store.renameHousehold('h', { name: 'F' })],
    ['addTask', () => vi.spyOn(api.tasks, 'create'), () => store.addTask({ title: 'T', details: '' }, 'nouveau')],
    ['updateTask', () => vi.spyOn(api.tasks, 'update'), () => store.updateTask('t', { title: 'T' })],
    ['addPlan', () => vi.spyOn(api.plans, 'create'), () => store.addPlan({ serviceTypeId: 't', title: 'P', ...day }, 'nouveau')],
    ['updatePlan', () => vi.spyOn(api.plans, 'update'), () => store.updatePlan('p', { title: 'P' })],
    ['removePlan', () => vi.spyOn(api.plans, 'remove'), () => store.removePlan('p')],
    ['removeEvent', () => vi.spyOn(api.events, 'remove'), () => store.removeEvent('e')],
    ['removeTeam', () => vi.spyOn(api.teams, 'remove'), () => store.removeTeam('e')],
    ['addPlanItem', () => vi.spyOn(api.plans, 'addItem'), () => store.addPlanItem('p', { kind: 'item', title: 'I', durationMin: 5 }, 'nouveau')],
    ['updatePlanItem', () => vi.spyOn(api.plans, 'updateItem'), () => store.updatePlanItem('p', 'i', { title: 'I' })],
    ['addServiceType', () => vi.spyOn(api.serviceTypes, 'create'), () => store.addServiceType({ name: 'T', defaultTime: '10:00', category: 'culte', template: [] }, [], 'nouveau')],
    ['addListChoice', () => vi.spyOn(api.listChoices, 'create'), () => store.addListChoice('statuses', { name: 'C', color: 'blue' }, 'nouveau')],
    ['updateListChoice', () => vi.spyOn(api.listChoices, 'update'), () => store.updateListChoice('statuses', 'c', { name: 'C' })],
    ['removeListChoice', () => vi.spyOn(api.listChoices, 'remove'), () => store.removeListChoice('statuses', 'c', 'd', 2)],
    ['moveServiceType', () => vi.spyOn(api.serviceTypes, 'move'), () => store.moveServiceType('t', 1)],
    ['saveTemplate', () => vi.spyOn(api.serviceTypes, 'update'), () => store.saveTemplate('t', [])],
    ['openPosition', () => vi.spyOn(api.openPositions, 'create'), () => store.openPosition({ planId: 'p', teamId: 'e', position: 'Son', seats: 1 }, 'nouveau')],
    ['setOpenSeats', () => vi.spyOn(api.openPositions, 'setSeats'), () => store.setOpenSeats('o', { seats: 2 })],
    ['addTeam', () => vi.spyOn(api.teams, 'create'), () => store.addTeam(team, 'nouveau')],
    ['updateTeam', () => vi.spyOn(api.teams, 'update'), () => store.updateTeam('e', team)],
    ['addUnavailability', () => vi.spyOn(api.unavailabilities, 'create'), () => store.addUnavailability({ personId: 'x', startDate: '2027-01-01', endDate: '2027-01-01', reason: 'R' }, 'nouveau')],
    ['saveServicePreference', () => vi.spyOn(api.servicePreferences, 'save'), () => store.saveServicePreference('x', { withHousehold: true, previous: { withHousehold: false } })],
    ['addGroup', () => vi.spyOn(api.groups, 'create'), () => store.addGroup(group, 'nouveau')],
    ['updateGroup', () => vi.spyOn(api.groups, 'update'), () => store.updateGroup('g', group)],
    ['sendGroupMessage', () => vi.spyOn(api.groups, 'send'), () => store.sendGroupMessage('g', 'Bonjour', 'nouveau')],
    ['requestToJoin', () => vi.spyOn(api.groups, 'requestJoin'), () => store.requestToJoin('g', 'Bonjour', 'nouveau')],
    ['addEvent', () => vi.spyOn(api.events, 'create'), () => store.addEvent(eventInput, 'nouveau')],
    ['updateEvent', () => vi.spyOn(api.events, 'update'), () => store.updateEvent('e', { title: 'E' })],
    ['addResource', () => vi.spyOn(api.resources, 'create'), () => store.addResource(room, 'nouveau')],
    ['addPersonList', () => vi.spyOn(api.personLists, 'create'), () => store.addPersonList({ name: 'L', criteria: {} }, 'nouveau')],
    ['addForm', () => vi.spyOn(api.forms, 'create'), () => store.addForm({ title: 'F', intro: '', deadline: null, questions: [] }, 'nouveau')],
    ['addPathway', () => vi.spyOn(api.pathways, 'create'), () => store.addPathway({ name: 'P', steps: [] }, 'nouveau')],
    ['placeInPathway', () => vi.spyOn(api.pathways, 'place'), () => store.placeInPathway({ pathwayId: 'p', personId: 'x', stepId: 's' }, 'nouveau')],
    ['addGroupLink', () => vi.spyOn(api.groups, 'addLink'), () => store.addGroupLink('g', { title: 'L', url: 'https://exemple.fr', note: '' }, 'nouveau')],
    ['updateResource', () => vi.spyOn(api.resources, 'update'), () => store.updateResource('s', room)],
    ['register', () => vi.spyOn(api.events, 'register'), () => store.register('e', { seats: 1, answer: 'Oui' }, 'nouveau')],
    ['rejectAnnouncement', () => vi.spyOn(api.announcements, 'review'), () => store.rejectAnnouncement(announcement, 'Motif')],
    ['rejectEventRequest', () => vi.spyOn(api.eventRequests, 'reject'), () => store.rejectEventRequest('r', 'Motif')],
  ])('%s : le refus remonte au formulaire et rien ne change à l’écran', async (name, spy, write) => {
    const call = spy()
    call.mockRejectedValue(refusal)
    useAppStore.setState({ plans: [plan], events: [event], error: null })
    const before = useAppStore.getState()
    await expect(write()).rejects.toBe(refusal)
    expect(useAppStore.getState()).toBe(before)
    // The id comes from the form, which keeps it for the next try.
    if (/^(add|send|request|register)/.test(name)) expect(JSON.stringify(call.mock.calls)).toContain('"id":"nouveau"')
  })

  it('une inscription compte ses places une seule fois, même si le temps réel l’a déjà apportée', async () => {
    const open = { ...event, registration: { maxPerSignup: 4, question: '', confirmedSeats: 1, waitlistSeats: 0 } } as CalendarEvent
    const saved = { id: 'i', eventId: 'e', personId: 'x', seats: 2, answer: '', status: 'confirmed' as const, createdAt: '2026-12-01T10:00:00.000Z' }
    vi.spyOn(api.events, 'register').mockResolvedValue(saved)
    useAppStore.setState({ currentUserId: saved.personId, events: [open], registrations: [], history: {} })
    for (let i = 0; i < 2; i++) {
      await store.register('e', { seats: 2, answer: '' }, 'nouveau')
      expect(useAppStore.getState().registrations).toEqual([saved])
      expect(useAppStore.getState().events[0].registration?.confirmedSeats).toBe(3)
    }
  })

  it('une inscription pour quelqu’un d’autre ne compte pas deux fois ses places si l’on a fermé sa page', async () => {
    const settings = { maxPerSignup: 4, question: '', confirmedSeats: 1, waitlistSeats: 0 }
    const open = { ...event, registration: settings }
    const saved: Registration = { id: 'i', eventId: 'e', personId: 'x', seats: 2, answer: '', status: 'confirmed', createdAt: '2026-12-01T10:00:00.000Z' }
    const counted = { ...open, registration: { ...settings, confirmedSeats: 3 } }
    let answer!: (registration: Registration) => void
    vi.spyOn(api.events, 'register').mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const bootstrap = vi.spyOn(api, 'bootstrap').mockResolvedValue({ ...EMPTY, currentUserId: 'moi', events: [counted] })
    useAppStore.setState({ currentUserId: 'moi', events: [open], registrations: [], history: { 'events/e': 'ready' }, status: 'ready' })
    const sending = store.register('e', { personId: 'x', seats: 2, answer: '' }, 'i')
    // The page closes and a realtime reload already counts the saved seats, without the third party's row.
    useAppStore.setState({ history: {} })
    await store.load()
    answer(saved)
    await sending
    expect(bootstrap).toHaveBeenCalledTimes(2)
    expect(useAppStore.getState().registrations).toEqual([])
    expect(useAppStore.getState().events[0].registration?.confirmedSeats).toBe(3)
  })
})

describe('chargement', () => {
  it('la fiche d’un autre, reçue sans coordonnées, se lit comme une fiche vide', async () => {
    const other = { id: 'x', firstName: 'Ana', lastName: 'Essai', status: 'membre' as const }
    const me = { ...other, id: 'moi', email: 'moi@exemple.fr', phone: '', address: '', city: 'Lyon' }
    vi.spyOn(api, 'bootstrap').mockResolvedValue({ timeZone: 'Europe/Paris', people: [other, me] } as BootstrapData)
    await useAppStore.getState().load()
    expect(useAppStore.getState().people).toEqual([{ ...other, email: '', phone: '', address: '', city: '' }, me])
  })
})

describe('accès créé', () => {
  it('n’apparaît qu’une fois, même si le temps réel l’a déjà apporté', async () => {
    const account = { id: 'u', personId: 'x', email: 'x@exemple.fr', role: 'member' } as Account
    vi.spyOn(api.accounts, 'create').mockImplementation(async () => {
      useAppStore.setState({ accounts: [account] })
      return { account, link: { url: 'lien' } as never }
    })
    useAppStore.setState({ accounts: [] })
    await useAppStore.getState().createAccount({ personId: 'x', email: 'x@exemple.fr', role: 'member' })
    expect(useAppStore.getState().accounts).toEqual([account])
  })
})

describe('tâches et suivis d’un admin rétrogradé', () => {
  it('restent à l’écran, sans responsable', async () => {
    const account: Account = { id: 'u', personId: 'x', email: 'x@exemple.fr', role: 'admin', status: 'active' }
    const task: Task = { id: 't', title: 'Appeler', details: '', assigneeId: 'u', createdAt: '2026-12-01T10:00:00.000Z' }
    vi.spyOn(api.accounts, 'update').mockResolvedValue({ ...account, role: 'member' })
    const followUp: PathwayFollowUp = { id: 'f', pathwayId: 'v', personId: 'y', stepId: 's', assigneeId: 'u', enteredAt: '2026-12-01T10:00:00.000Z', events: [] }
    useAppStore.setState({ accounts: [account], tasks: [task], pathwayFollowUps: [followUp] })
    await useAppStore.getState().updateAccount('u', { role: 'member' })
    expect(useAppStore.getState().tasks).toEqual([{ ...task, assigneeId: undefined }])
    expect(useAppStore.getState().pathwayFollowUps).toEqual([{ ...followUp, assigneeId: undefined }])
  })
})

describe('annonces', () => {
  const saved: Announcement = { id: 'a', kind: 'information', title: 'Repas', body: 'Texte', startDate: '2027-01-01', endDate: '2027-01-10', contact: 'C', location: '', audience: '', link: '', channels: ['portail'], status: 'pending' }
  const { kind, title, body, startDate, endDate, contact, location, audience, link, channels } = saved
  const input = { kind, title, body, startDate, endDate, contact, location, audience, link, channels }

  it('n’affiche une annonce qu’une fois enregistrée, et transmet le refus au formulaire', async () => {
    useAppStore.setState({ announcements: [saved], error: null })
    vi.spyOn(api.announcements, 'create').mockRejectedValue(new Error('Lien refusé'))
    vi.spyOn(api.announcements, 'update').mockRejectedValue(new Error('Lien refusé'))
    const { proposeAnnouncement, addAnnouncement, updateAnnouncement } = useAppStore.getState()
    for (const save of [proposeAnnouncement(input, 'nouveau'), addAnnouncement(input, 'nouveau'), updateAnnouncement('a', { link: 'x' })]) await expect(save).rejects.toThrow('Lien refusé')
    expect(useAppStore.getState()).toMatchObject({ announcements: [saved], error: null })
  })

  it('ajoute l’annonce enregistrée une seule fois', async () => {
    useAppStore.setState({ announcements: [saved] })
    vi.spyOn(api.announcements, 'create').mockResolvedValue({ ...saved, title: 'À jour' })
    await useAppStore.getState().proposeAnnouncement(input, 'nouveau')
    expect(useAppStore.getState().announcements).toEqual([{ ...saved, title: 'À jour' }])
  })
})

describe('poste ouvert', () => {
  it('se réinscrire après un refus part avec un nouvel identifiant, et garde une seule affectation', () => {
    const signUp = vi.spyOn(api.openPositions, 'signUp').mockReturnValue(new Promise(() => {}))
    useAppStore.setState({
      currentUserId: 'moi',
      openPositions: [{ id: 'o', planId: 'p', teamId: 'e', position: 'Chant', seats: 1 }],
      plans: [{ ...plan, assignments: [{ id: 'refus', personId: 'moi', teamId: 'e', position: 'Chant', status: 'declined' }] }],
    })
    useAppStore.getState().signUp('o')
    expect(signUp.mock.calls[0][1]).not.toBe('refus')
    expect(useAppStore.getState().plans[0].assignments).toEqual([{ id: 'refus', personId: 'moi', teamId: 'e', position: 'Chant', status: 'confirmed' }])
  })
})

describe('don et foyer', () => {
  it('un don corrigé remplace l’ancien, un don supprimé ne compte plus, un refus ne change rien', async () => {
    const donation: Donation = { id: 'd', personId: 'x', amount: 30, fund: 'offrandes', method: 'especes', recurring: false, date: '2027-01-03T09:30:00.000Z' }
    useAppStore.setState({ donations: [donation] })
    const update = vi.spyOn(api.donations, 'update').mockResolvedValue({ ...donation, personId: undefined })
    await useAppStore.getState().updateDonation('d', { personId: undefined, previous: { personId: 'x' } })
    expect(sent(update.mock.calls[0][1])).toEqual({ personId: null, previous: { personId: 'x' } })
    expect(useAppStore.getState().donations[0].personId).toBeUndefined()
    vi.spyOn(api.donations, 'remove').mockRejectedValueOnce(new Error('Refus d’essai.')).mockResolvedValue(undefined)
    await expect(useAppStore.getState().removeDonation('d')).rejects.toThrow('Refus d’essai.')
    expect(useAppStore.getState().donations).toHaveLength(1)
    await useAppStore.getState().removeDonation('d')
    expect(useAppStore.getState().donations).toEqual([])
  })

  it('un don refusé n’est ni affiché ni compté, un don enregistré l’est une seule fois', async () => {
    const donation: Donation = { id: 'd', amount: 30, fund: 'offrandes', method: 'especes', recurring: false, date: '2027-01-03T09:30:00.000Z' }
    const create = vi.spyOn(api.donations, 'create').mockRejectedValueOnce(new Error('Refus d’essai.')).mockResolvedValue(donation)
    useAppStore.setState({ donations: [] })
    const { id, date: _date, ...input } = donation
    await expect(useAppStore.getState().addDonation(input, id)).rejects.toThrow('Refus d’essai.')
    expect(useAppStore.getState().donations).toEqual([])
    await useAppStore.getState().addDonation(input, id)
    await useAppStore.getState().addDonation(input, id)
    expect(useAppStore.getState().donations).toEqual([donation])
    expect(create).toHaveBeenLastCalledWith({ ...input, id })
  })

  it('le refus d’une entrée dans un foyer remonte au formulaire', async () => {
    const household: Household = { id: 'h', name: 'Foyer', members: [] }
    vi.spyOn(api.households, 'addMembers').mockRejectedValue(new Error('Refus d’essai.'))
    useAppStore.setState({ households: [household] })
    await expect(useAppStore.getState().addHouseholdMembers('h', [{ personId: 'x', role: 'adulte' }])).rejects.toThrow('Refus d’essai.')
    expect(useAppStore.getState().households).toEqual([household])
  })
})

describe('chants', () => {
  const song = (id: string, title: string): FullSong => ({ id, title, author: '', key: '', ccli: '', link: '', links: [], sections: [], arrangements: [{ id: `${id}-1`, name: 'Principal', key: '', link: '', chart: '' }] })
  const songs = [song('a', 'Aube inventée'), song('b', 'Brise inventée')]

  it('un refus de l’API remonte au formulaire et ne change rien à l’écran', async () => {
    const refusal = new Error('Le lien doit être une adresse http:// ou https://.')
    vi.spyOn(api.songs, 'create').mockRejectedValue(refusal)
    vi.spyOn(api.songs, 'update').mockRejectedValue(refusal)
    vi.spyOn(api.arrangements, 'create').mockRejectedValue(refusal)
    vi.spyOn(api.arrangements, 'update').mockRejectedValue(refusal)
    useAppStore.setState({ songs })
    const store = useAppStore.getState()
    const arrangement = { name: 'Doux', key: '', link: 'x', chart: '' }
    await expect(store.addSong({ ...songs[0], link: 'x' }, 'nouveau')).rejects.toThrow(refusal)
    await expect(store.updateSong('a', { link: 'x' })).rejects.toThrow(refusal)
    await expect(store.addArrangement('a', arrangement, 'nouveau')).rejects.toThrow(refusal)
    await expect(store.updateArrangement('a', 'a-1', arrangement)).rejects.toThrow(refusal)
    expect(useAppStore.getState().songs).toEqual(songs)
  })

  it('un titre modifié reprend sa place, un chant déjà reçu n’est pas doublé', async () => {
    useAppStore.setState({ songs })
    vi.spyOn(api.songs, 'update').mockResolvedValue(song('a', 'Cascade inventée'))
    await useAppStore.getState().updateSong('a', { title: 'Cascade inventée' })
    vi.spyOn(api.songs, 'create').mockResolvedValue(song('b', 'Brise inventée'))
    await useAppStore.getState().addSong({ ...songs[1] }, 'nouveau')
    expect(useAppStore.getState().songs.map((s) => s.id)).toEqual(['b', 'a'])
  })

  it('les paroles rendues par l’API sont rangées à part, et remplacent celles de ce chant seul', async () => {
    const [before, other, after] = ['Avant', 'Autre', 'Après'].map((text) => [{ type: 'couplet' as const, text }])
    useAppStore.setState({ songs, songLyrics: [{ id: 'a', sections: before }, { id: 'b', sections: other }] })
    vi.spyOn(api.songs, 'update').mockResolvedValue({ ...song('a', 'Aube inventée'), hasLyrics: true, sections: after })
    await useAppStore.getState().updateSong('a', { sections: after })
    expect(useAppStore.getState().songLyrics).toEqual([{ id: 'a', sections: after }, { id: 'b', sections: other }])
    expect(useAppStore.getState().songs[0]).toMatchObject({ id: 'a', hasLyrics: true })
    expect(useAppStore.getState().songs[0]).not.toHaveProperty('sections')
  })
})

describe('rôles délégués', () => {
  const role = { id: 'r', name: 'Chant', permissions: ['songs' as const] }
  const account: Account = { id: 'u', personId: 'x', email: 'x@example.org', role: 'member', status: 'active', accessRoleIds: [] }

  it('adopte le résultat confirmé sans doubler une création déjà reçue', async () => {
    const { addAccessRole, updateAccessRole, removeAccessRole } = useAppStore.getState()
    const { id, ...input } = role
    const create = vi.spyOn(api.accessRoles, 'create').mockImplementation(async () => {
      useAppStore.setState({ accessRoles: [role] })
      return role
    })
    useAppStore.setState({ accessRoles: [] })
    await addAccessRole(input, id)
    expect(create).toHaveBeenCalledWith(role)
    expect(useAppStore.getState().accessRoles).toEqual([role])
    const patch = { name: 'Louange', previous: { name: role.name } }
    const update = vi.spyOn(api.accessRoles, 'update').mockResolvedValue({ ...role, name: patch.name })
    await updateAccessRole(id, patch)
    expect(update).toHaveBeenCalledWith(id, patch)
    expect(useAppStore.getState().accessRoles).toEqual([{ ...role, name: patch.name }])
    vi.spyOn(api.accessRoles, 'remove').mockResolvedValue(undefined)
    await removeAccessRole(id)
    expect(useAppStore.getState().accessRoles).toEqual([])
  })

  it('préserve les rôles et les attributions en cas de refus, puis accepte le cumul confirmé', async () => {
    const { removeAccessRole, updateAccessRole, setAccountAccessRoles } = useAppStore.getState()
    useAppStore.setState({ accessRoles: [role], accounts: [account] })
    vi.spyOn(api.accessRoles, 'remove').mockRejectedValue(new Error('Rôle attribué.'))
    vi.spyOn(api.accessRoles, 'update').mockRejectedValue(new Error('Modification concurrente.'))
    const assign = vi.spyOn(api.accounts, 'setAccessRoles').mockRejectedValue(new Error('Attribution concurrente.'))
    await expect(removeAccessRole(role.id)).rejects.toThrow('Rôle attribué.')
    await expect(updateAccessRole(role.id, { name: 'Test' })).rejects.toThrow('Modification concurrente.')
    await expect(setAccountAccessRoles(account.id, ['r', 's'], [])).rejects.toThrow('Attribution concurrente.')
    expect(useAppStore.getState()).toMatchObject({ accessRoles: [role], accounts: [account] })
    const updated = { ...account, accessRoleIds: ['r', 's'] }
    assign.mockResolvedValue(updated)
    await setAccountAccessRoles(account.id, ['r', 's'], [])
    expect(assign).toHaveBeenLastCalledWith(account.id, ['r', 's'], [])
    expect(useAppStore.getState().accounts).toEqual([updated])
  })

  it('un chargement en cours ne rétablit pas un rôle supprimé depuis le début de la lecture', async () => {
    const { load, removeAccessRole } = useAppStore.getState()
    useAppStore.setState({ accessRoles: [role] })
    let answer!: (data: BootstrapData) => void
    const bootstrap = vi.spyOn(api, 'bootstrap').mockReturnValueOnce(new Promise((resolve) => (answer = resolve))).mockResolvedValue({ ...EMPTY })
    vi.spyOn(api.accessRoles, 'remove').mockResolvedValue(undefined)
    const reading = load()
    await removeAccessRole(role.id)
    answer({ ...EMPTY, accessRoles: [role] })
    await reading
    expect(bootstrap).toHaveBeenCalledTimes(2)
    expect(useAppStore.getState().accessRoles).toEqual([])
  })

  it('charge les droits et efface les anciens rôles si le serveur ne les renvoie plus', async () => {
    useAppStore.setState({ accessRoles: [role], permissions: ['songs'] })
    const bootstrap = vi.spyOn(api, 'bootstrap').mockResolvedValue({ ...EMPTY, permissions: ['teams'] })
    await useAppStore.getState().load()
    expect(useAppStore.getState()).toMatchObject({ accessRoles: [], permissions: ['teams'] })
    bootstrap.mockResolvedValue({ ...EMPTY, permissions: undefined, accessRoles: undefined })
    await useAppStore.getState().load()
    expect(useAppStore.getState()).toMatchObject({ accessRoles: [], permissions: [] })
  })
})
