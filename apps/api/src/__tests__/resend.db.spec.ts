/**
 * La réponse s'est perdue, la personne appuie de nouveau : chaque écriture qui n'est pas une création (once.db.spec.ts)
 * est envoyée deux fois à l'identique, par les vraies routes et sur une vraie base. Une nouvelle écriture s'ajoute à `cases`.
 * Ignoré sans TEST_DATABASE_URL ; la CI les lance avec npm run test:base. La base doit être migrée ; ce que le test change est remis ou effacé.
 *
 *   TEST_DATABASE_URL="$DATABASE_URL" npx vitest run resend.db
 */
import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import type { Account, AccountLink, Announcement, Arrangement, ChildArrival, CreatedApiKey, CustomField, DepartmentRequest, Form, Group, GroupJoinRequest, GroupMeeting, Pathway, PathwayFollowUp, Plan, RequestSettings, RequestSettingsUpdate, SentPrivateMessage, Song, Team } from '@rassemble/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { DepartmentRequestSettings, Organization, Prisma, PublicPage } from '../generated/prisma/client'
import { YEAR } from './future'
import { startApi, type Who } from './live-api'

const url = process.env.TEST_DATABASE_URL
const RUN = `essai-${randomUUID().slice(0, 8)}`
const START = `${YEAR}-01-05T09:00:00.000Z`

interface Sending {
  who?: Who
  method: string
  path: string
  body?: object
}

describe.skipIf(!url)('le même envoi deux fois, vraie base', () => {
  let api: Awaited<ReturnType<typeof startApi>>
  let authors: string[]
  let church: Organization | null
  let page: PublicPage | null
  let requestSettings: DepartmentRequestSettings | null

  const make = async <T = { id: string }>(path: string, body: object = {}, who: Who = 'admin') => {
    const res = await api.call<T>(who, 'POST', path, body)
    expect([200, 201], `${path} ${res.text}`).toContain(res.status)
    return res.data
  }
  const lines = async () => {
    await api.journalWritten()
    return api.prisma.journalEntry.count({ where: { authorId: { in: authors } } })
  }
  const send = <T = { message?: string }>({ who = 'admin', method, path, body }: Sending) => api.call<T>(who, method, path, body)

  const pdf = () => {
    const form = new FormData()
    form.set('name', `${RUN}.pdf`)
    form.set('file', new Blob(['%PDF-1.7 essai']))
    return form
  }
  const newType = () => make('/service-types', { name: RUN, defaultTime: '10:00' })
  const newTeam = (serviceTypeIds: string[] = []) => make<Team>('/teams', { name: RUN, positions: ['Chant', 'Son'], serviceTypeIds })
  const newPlan = async (serviceTypeId?: string) => make<Plan>('/plans', { serviceTypeId: serviceTypeId ?? (await newType()).id, title: RUN, date: START })
  const newGroup = (more: object = {}) => make<Group>('/groups', { name: RUN, category: 'maison', ...more })
  const newEvent = (more: object = {}) => make('/events', { title: RUN, category: 'communaute', start: START, durationMin: 60, checkInEnabled: true, ...more })
  const child = async () => make<ChildArrival>('/check-ins/children', { personId: await api.newPerson(), date: `${YEAR}-01-06`, eventId: (await newEvent()).id, eventName: RUN })
  const newSong = () => make<Song>('/songs', { title: RUN, sections: [{ type: 'couplet', text: 'Paroles inventées' }] })
  const newField = () => make<CustomField>('/custom-fields', { name: `${RUN} ${randomUUID().slice(0, 8)}`, type: 'choice', options: [{ name: 'Rouge' }] })
  const newChoice = () => make('/list-choices/statuses', { name: `${RUN} ${randomUUID().slice(0, 8)}`, color: 'pink' })
  const newForm = () => make<Form>('/forms', { title: RUN, questions: [{ title: 'Q', type: 'text', required: false }] })
  const openForm = async () => {
    const form = await newForm()
    return make<Form>(`/forms/${form.id}/open`)
  }
  const gifts: string[] = []
  const newGift = async () => {
    const gift = await make('/donations', { amount: 10, fund: 'offrandes', method: 'especes', recurring: false })
    gifts.push(gift.id)
    return gift
  }
  const newPathway = () => make<Pathway>('/pathways', { name: `${RUN} ${randomUUID().slice(0, 8)}`, steps: ['Un', 'Deux', 'Trois'].map((name) => ({ id: randomUUID(), name })) })
  const follow = async () => {
    const pathway = await newPathway()
    return { pathway, followUp: await make<PathwayFollowUp>(`/pathways/${pathway.id}/follow-ups`, { personId: await api.newPerson() }) }
  }
  const newHousehold = async () => make('/households', { name: RUN, members: [{ personId: await api.newPerson(), role: 'adulte' }] })
  const newMeeting = async () => {
    const group = await newGroup()
    const [meeting] = await make<GroupMeeting[]>(`/groups/${group.id}/meetings`, { date: `${YEAR}-01-06`, startTime: '19:00', endTime: '20:00' })
    await make(`/groups/${group.id}/join`, {}, 'member')
    return `/groups/${group.id}/meetings/${meeting.id}`
  }
  const newAnnouncement = () => make<Announcement>('/announcements', { title: RUN, body: 'x', contact: 'x', channels: ['portail'], startDate: `${YEAR}-01-01`, endDate: `${YEAR}-01-08` }, 'member')
  const newRequest = () => make('/event-requests', { title: RUN, start: START, durationMin: 60 }, 'member')
  const askToJoin = async () => {
    const { id } = await newGroup({ access: 'request' })
    return `/groups/${id}/requests/${(await make<GroupJoinRequest>(`/groups/${id}/requests`, {}, 'member')).id}`
  }
  const newAccount = async () => (await make<{ account: Account; link: AccountLink }>('/accounts', { personId: await api.newPerson(), email: `${RUN}-${randomUUID()}@exemple.fr`, role: 'member' }))
  /** A plan with two volunteers of its team, not scheduled yet. */
  const newService = async () => {
    const type = await newType()
    const team = await newTeam([type.id])
    const plan = await newPlan(type.id)
    const people = [await api.newPerson('Ana'), await api.newPerson('Bob')]
    await api.prisma.person.updateMany({ where: { id: { in: people } }, data: { tags: [RUN] } })
    const assignments = people.map((personId, i) => ({ personId, teamId: team.id, position: team.positions[i] }))
    return { plan, team, assignments }
  }
  const assigned = async () => {
    const { plan, assignments } = await newService()
    const saved = await make<Plan>(`/plans/${plan.id}/assignments`, assignments[0])
    return `/plans/${plan.id}/assignments/${saved.assignments[0].id}`
  }
  const withItems = async () => {
    const plan = await newPlan()
    for (const title of ['A', 'B', 'C']) await make(`/plans/${plan.id}/items`, { kind: 'item', title, durationMin: 5 })
    return make<Plan>(`/plans/${plan.id}/items`, { kind: 'item', title: 'D', durationMin: 5 })
  }

  const settingsChange = (department: object): Sending => ({ method: 'PATCH', path: '/department-requests/settings', body: { departments: [department], circuits: [], removedDepartments: [], removedCircuits: [] } satisfies Record<keyof RequestSettingsUpdate, unknown> })
  /** A request of the member to a department whose only recipient is the admin. */
  const askDepartment = async () => {
    const id = randomUUID()
    const recipientIds = [(await api.prisma.user.findUniqueOrThrow({ where: { personId: api.ids.admin } })).id]
    const { path, body } = settingsChange({ id, name: `${RUN} ${id}`, recipientIds })
    const circuits = [{ id, name: `${RUN} ${id}`, description: '', enabled: true, steps: [{ departmentId: id, questions: ['Quoi ?'], optional: false, requires: [] }] }]
    const saved = await api.call<RequestSettings>('admin', 'PATCH', path, { ...body, circuits })
    expect(saved.status, saved.text).toBe(200)
    return make<DepartmentRequest>('/department-requests', { id: randomUUID(), revision: saved.data.revision, circuitId: id, title: RUN, parts: [{ departmentId: id, answers: ['x'] }] }, 'member')
  }

  /** A private message received by the member, in a conversation started by someone they share a group with. */
  const received = async () => {
    const { id: groupId } = await newGroup()
    const from = await api.newPerson()
    await make(`/groups/${groupId}/members`, { personIds: [from, api.ids.member] })
    const sent = await api.callAs<SentPrivateMessage>(await api.signIn(from, 'member'), 'POST', '/private-messages', { id: randomUUID(), personId: api.ids.member, text: 'x' })
    expect(sent.status, sent.text).toBe(201)
    return { from, path: `/private-messages/${sent.data.conversation.id}`, id: sent.data.message.id }
  }

  const patch = (path: string, body: object, previous: object): Sending => ({ method: 'PATCH', path, body: { ...body, previous } })
  const remove = (path: string, who?: Who): Sending => ({ method: 'DELETE', path, who })
  const post = (path: string, body: object = {}, who?: Who): Sending => ({ method: 'POST', path, body, who })

  /** One bus, and someone signed up. */
  const newSplit = async () => {
    const event = await newEvent({ registration: { maxPerSignup: 2, question: '' } })
    const signUp = await make(`/events/${event.id}/registrations`, { seats: 1 }, 'member')
    const slot = { id: randomUUID(), name: 'Bus 1' }
    const split = await make(`/events/${event.id}/allocations`, { name: 'Bus', slots: [slot] })
    return { path: `/allocations/${split.id}`, slot, signUp }
  }

  const cases: Record<string, () => Promise<Sending>> = {
    'PATCH allocations': async () => {
      const { path, slot } = await newSplit()
      return patch(path, { slots: [slot, { id: randomUUID(), name: 'Bus 2' }] }, { slots: [slot] })
    },
    'DELETE allocations': async () => remove((await newSplit()).path),
    'PUT allocations/placements': async () => {
      const { path, slot, signUp } = await newSplit()
      return { method: 'PUT', path: `${path}/placements/${signUp.id}`, body: { slotId: slot.id } }
    },
    'POST allocations/auto': async () => post(`${(await newSplit()).path}/auto`),
    'PATCH access-roles': async () => patch(`/access-roles/${(await make('/access-roles', { name: RUN, permissions: ['songs'] })).id}`, { permissions: ['teams'] }, { permissions: ['songs'] }),
    'DELETE access-roles': async () => remove(`/access-roles/${(await make('/access-roles', { name: `${RUN} b`, permissions: ['songs'] })).id}`),
    'DELETE api-keys': async () => remove(`/api-keys/${(await make<CreatedApiKey>('/api-keys', { name: RUN, contents: ['events'] })).apiKey.id}`),
    'POST accounts': async () => post('/accounts', { personId: await api.newPerson(), email: `${RUN}-${randomUUID()}@exemple.fr`, role: 'member' }),
    'PATCH accounts': async () => ({ method: 'PATCH', path: `/accounts/${(await newAccount()).account.id}`, body: { role: 'admin' } }),
    'PUT accounts/access-roles': async () => ({ method: 'PUT', path: `/accounts/${(await newAccount()).account.id}/access-roles`, body: { accessRoleIds: [(await make('/access-roles', { name: `${RUN} c`, permissions: ['songs'] })).id], previous: { accessRoleIds: [] } } }),
    'PUT accounts/pastoral': async () => ({ method: 'PUT', path: `/accounts/${(await newAccount()).account.id}/pastoral`, body: { seesPastoral: true } }),
    'PATCH pastoral-notes': async () => patch(`/pastoral-notes/${(await make('/pastoral-notes', { personId: api.ids.member, text: RUN })).id}`, { text: 'x' }, { text: RUN }),
    'DELETE pastoral-notes': async () => remove(`/pastoral-notes/${(await make('/pastoral-notes', { personId: api.ids.member, text: RUN })).id}`),
    'PATCH donations': async () => patch(`/donations/${(await newGift()).id}`, { amount: 12.5, personId: api.ids.member }, { amount: 10, personId: null }),
    'DELETE donations': async () => remove(`/donations/${(await newGift()).id}`),
    'PUT accounts/donations': async () => ({ method: 'PUT', path: `/accounts/${(await newAccount()).account.id}/donations`, body: { seesDonations: true } }),
    'POST accounts/link': async () => post(`/accounts/${(await newAccount()).account.id}/link`),
    'POST accounts/view-as': async () => {
      const personId = await api.newPerson()
      await api.signIn(personId, 'member')
      return post(`/accounts/${(await api.prisma.user.findUniqueOrThrow({ where: { personId } })).id}/view-as`)
    },
    'DELETE accounts': async () => remove(`/accounts/${(await newAccount()).account.id}`),
    'POST auth/links': async () => post(`/auth/links/${(await newAccount()).link.token}`, { password: randomUUID() }),
    'PATCH account-requests/settings': async () => patch('/account-requests/settings', { enabled: !church?.acceptsAccountRequests }, { enabled: !!church?.acceptsAccountRequests }),
    'POST account-requests/reject': async () => {
      const seen = { firstName: 'Test', lastName: RUN, email: `${RUN}@exemple.fr`, phone: '', message: '' }
      const { id } = await api.prisma.accountRequest.create({ data: { ...seen, passwordHash: 'x' } })
      return post(`/account-requests/${id}/reject`, { previous: seen })
    },
    'PATCH announcements': async () => ({ ...patch(`/announcements/${(await newAnnouncement()).id}`, { title: `${RUN} b` }, { title: RUN }), who: 'member' }),
    'POST announcements/review accepter': async () => post(`/announcements/${(await newAnnouncement()).id}/review`, { status: 'accepted', previous: { status: 'pending', rejectionReason: null } }),
    'POST announcements/review refuser': async () => post(`/announcements/${(await newAnnouncement()).id}/review`, { status: 'rejected', reason: 'x', previous: { status: 'pending', rejectionReason: null } }),
    'DELETE announcements': async () => remove(`/announcements/${(await newAnnouncement()).id}`, 'member'),
    'POST calendar/subscription': async () => post('/calendar/subscription', {}, 'member'),
    'DELETE calendar/subscription': async () => remove('/calendar/subscription', 'member'),
    'POST check-ins/children/leave': async () => {
      const { eventId, code } = await child()
      return post('/check-ins/children/leave', { eventId, code })
    },
    'POST check-ins/leave': async () => post(`/check-ins/${(await child()).id}/leave`, { pickedUpBy: 'x' }),
    'POST check-ins/return': async () => {
      const { id } = await child()
      await make(`/check-ins/${id}/leave`, { pickedUpBy: 'x' })
      return post(`/check-ins/${id}/return`)
    },
    'DELETE check-ins': async () => remove(`/check-ins/${(await make('/check-ins', { personId: await api.newPerson(), date: `${YEAR}-01-06`, eventId: (await newEvent()).id, eventName: RUN })).id}`),
    'PATCH custom-fields': async () => {
      const { id, options } = await newField()
      return patch(`/custom-fields/${id}`, { options: [...options, { name: 'Vert' }] }, { options })
    },
    'POST custom-fields/move': async () => {
      for (let i = 0; i < 3; i++) await newField()
      const fields = await api.prisma.customField.findMany({ orderBy: { position: 'asc' } })
      return post(`/custom-fields/${fields.at(-1)!.id}/move`, { direction: -1, past: fields.at(-2)!.id })
    },
    'DELETE custom-fields': async () => remove(`/custom-fields/${(await newField()).id}`),
    'PATCH list-choices': async () => patch(`/list-choices/statuses/${(await newChoice()).id}`, { color: 'teal' }, { color: 'pink' }),
    'POST list-choices/move': async () => {
      const [past, { id }] = [await newChoice(), await newChoice()]
      return post(`/list-choices/statuses/${id}/move`, { direction: -1, past: past.id })
    },
    'DELETE list-choices': async () => {
      const { id } = await newChoice()
      await api.newPerson('Remplacée').then((personId) => api.prisma.person.update({ where: { id: personId }, data: { status: id } }))
      return remove(`/list-choices/statuses/${id}?replacement=visiteur&confirmedLoss=1`)
    },
    'PATCH department-requests/settings': async () => settingsChange({ id: randomUUID(), name: `${RUN} ${randomUUID()}`, recipientIds: [] }),
    'POST department-requests/withdraw': async () => post(`/department-requests/${(await askDepartment()).id}/withdraw`, {}, 'member'),
    'POST department-requests/parts/decision accepter': async () => post(`/department-requests/parts/${(await askDepartment()).parts[0].id}/decision`, { revision: 0, action: 'accept', text: '' }),
    'POST department-requests/parts/decision répondre': async () => {
      const { id } = (await askDepartment()).parts[0]
      await make(`/department-requests/parts/${id}/decision`, { revision: 0, action: 'clarify', text: 'Quand ?' })
      return post(`/department-requests/parts/${id}/decision`, { revision: 1, action: 'reply', text: 'Mardi' }, 'member')
    },
    'POST private-messages/read': async () => {
      const { path, id } = await received()
      return post(`${path}/read`, { upTo: id }, 'member')
    },
    'PUT private-messages/block': async () => ({ who: 'member', method: 'PUT', path: `${(await received()).path}/block`, body: { blocked: true } }),
    'POST private-messages/messages/report': async () => {
      const { path, id } = await received()
      return post(`${path}/messages/${id}/report`, { reason: 'x' }, 'member')
    },
    'DELETE private-messages/messages': async () => {
      const { from, path } = await received()
      const { message } = await make<SentPrivateMessage>('/private-messages', { id: randomUUID(), personId: from, text: 'x' }, 'member')
      return remove(`${path}/messages/${message.id}`, 'member')
    },
    'POST private-messages/reports/handle': async () => {
      const { path, id } = await received()
      await make(`${path}/messages/${id}/report`, {}, 'member')
      return post(`/private-messages/reports/${(await api.prisma.privateMessageReport.findUniqueOrThrow({ where: { messageId: id } })).id}/handle`)
    },
    'PATCH events': async () => patch(`/events/${(await newEvent()).id}`, { location: 'Salle' }, { location: '' }),
    'DELETE events': async () => remove(`/events/${(await newEvent()).id}`),
    'POST event-requests/reject': async () => post(`/event-requests/${(await newRequest()).id}/reject`, { reason: 'x' }),
    'DELETE event-requests': async () => remove(`/event-requests/${(await newRequest()).id}`, 'member'),
    'PATCH forms': async () => {
      const { id, questions, revision } = await newForm()
      return patch(`/forms/${id}`, { questions: [...questions, { title: 'Nouvelle', help: '', type: 'text', required: false, options: [] }], revision }, {})
    },
    'POST forms/open': async () => post(`/forms/${(await newForm()).id}/open`),
    'POST forms/close': async () => post(`/forms/${(await openForm()).id}/close`),
    'DELETE forms': async () => remove(`/forms/${(await newForm()).id}`),
    'PUT forms/response': async () => {
      const { id, questions, revision } = await openForm()
      return { who: 'member', method: 'PUT', path: `/forms/${id}/response`, body: { revision, answers: [{ questionId: questions[0].id, value: 'x' }] } }
    },
    'DELETE forms/response': async () => {
      const { id, questions, revision } = await openForm()
      await api.call('member', 'PUT', `/forms/${id}/response`, { revision, answers: [{ questionId: questions[0].id, value: 'x' }] })
      return remove(`/forms/${id}/response`, 'member')
    },
    'DELETE registrations': async () => remove(`/registrations/${(await make(`/events/${(await newEvent({ registration: { maxPerSignup: 2, question: '' } })).id}/registrations`, { seats: 1 }, 'member')).id}`, 'member'),
    'PATCH groups': async () => patch(`/groups/${(await newGroup()).id}`, { schedule: 'Le mardi' }, { schedule: '' }),
    'DELETE groups': async () => remove(`/groups/${(await newGroup()).id}`),
    'POST groups/members': async () => post(`/groups/${(await newGroup()).id}/members`, { personIds: [await api.newPerson()] }),
    'DELETE groups/members': async () => {
      const { id } = await newGroup()
      await make(`/groups/${id}/join`, {}, 'member')
      return remove(`/groups/${id}/members/${api.ids.member}`, 'member')
    },
    'DELETE groups/members confidentiel': async () => remove(`/groups/${(await newGroup({ access: 'confidential', leaderId: api.ids.member })).id}/members/${api.ids.member}`, 'member'),
    'POST groups/join': async () => post(`/groups/${(await newGroup()).id}/join`, {}, 'member'),
    'DELETE groups/requests': async () => remove(await askToJoin(), 'member'),
    'POST groups/requests/review accepter': async () => post(`${await askToJoin()}/review`, { status: 'accepted' }),
    'POST groups/requests/review refuser': async () => post(`${await askToJoin()}/review`, { status: 'rejected' }),
    'PATCH groups/links': async () => {
      const { id } = await newGroup()
      return patch(`/groups/${id}/links/${(await make(`/groups/${id}/links`, { title: 'x', url: 'https://exemple.fr' })).id}`, { note: 'x' }, { note: '' })
    },
    'DELETE groups/files': async () => {
      const { id } = await newGroup()
      return remove(`/groups/${id}/files/${(await make(`/groups/${id}/files`, pdf())).id}`)
    },
    'DELETE songs/files': async () => {
      const { id } = await newSong()
      return remove(`/songs/${id}/files/${(await make(`/songs/${id}/files`, pdf())).id}`)
    },
    'DELETE groups/links': async () => {
      const { id } = await newGroup()
      return remove(`/groups/${id}/links/${(await make(`/groups/${id}/links`, { title: 'x', url: 'https://exemple.fr' })).id}`)
    },
    'PATCH groups/meetings': async () => patch(await newMeeting(), { date: `${YEAR}-01-07` }, { date: `${YEAR}-01-06` }),
    'PATCH groups/meetings annuler': async () => ({ method: 'PATCH', path: await newMeeting(), body: { cancelled: true } }),
    'DELETE groups/meetings': async () => remove(await newMeeting()),
    'PUT groups/meetings/response': async () => ({ who: 'member', method: 'PUT', path: `${await newMeeting()}/response`, body: { answer: 'yes' } }),
    'PUT headcounts': async () => ({ method: 'PUT', path: `/headcounts/${(await make('/headcounts', { eventId: (await newEvent({ start: '2020-01-05T09:00:00.000Z' })).id, total: 12 })).id}`, body: { total: 13, previous: { total: 12 } } }),
    'DELETE headcounts': async () => remove(`/headcounts/${(await make('/headcounts', { eventId: (await newEvent({ start: '2020-01-05T09:00:00.000Z' })).id, total: 12 })).id}`),
    'PATCH households': async () => patch(`/households/${(await newHousehold()).id}`, { name: `${RUN} b` }, { name: RUN }),
    'DELETE households': async () => remove(`/households/${(await newHousehold()).id}`),
    'POST households/members': async () => post(`/households/${(await newHousehold()).id}/members`, { members: [{ personId: await api.newPerson(), role: 'enfant' }] }),
    'PATCH households/members': async () => {
      const { id, members } = (await newHousehold()) as unknown as { id: string; members: { personId: string }[] }
      return { method: 'PATCH', path: `/households/${id}/members/${members[0].personId}`, body: { role: 'enfant' } }
    },
    'DELETE households/members': async () => {
      const { id, members } = (await newHousehold()) as unknown as { id: string; members: { personId: string }[] }
      return remove(`/households/${id}/members/${members[0].personId}`)
    },
    'PATCH open-positions': async () => {
      const { plan, team } = await newService()
      return patch(`/open-positions/${(await make(`/plans/${plan.id}/open-positions`, { teamId: team.id, position: 'Chant', seats: 1 })).id}`, { seats: 3 }, { seats: 1 })
    },
    'DELETE open-positions': async () => {
      const { plan, team } = await newService()
      return remove(`/open-positions/${(await make(`/plans/${plan.id}/open-positions`, { teamId: team.id, position: 'Chant', seats: 1 })).id}`)
    },
    'PATCH organization': async () => patch('/organization', { phone: RUN.slice(0, 12) }, { phone: church?.phone ?? '' }),
    'PATCH public-page': async () => patch('/public-page', { schedule: RUN }, { schedule: page?.schedule ?? '' }),
    'PATCH pathways ajouter une étape': async () => {
      const { id, steps } = await newPathway()
      return patch(`/pathways/${id}`, { steps: [...steps, { id: randomUUID(), name: 'Quatre' }] }, { steps })
    },
    'PATCH pathways retirer une étape': async () => {
      const { id, steps } = await newPathway()
      return patch(`/pathways/${id}`, { steps: steps.slice(0, 2), removedSteps: [{ stepId: steps[2].id }] }, { steps })
    },
    'DELETE pathways': async () => remove(`/pathways/${(await newPathway()).id}`),
    'PATCH pathway-follow-ups': async () => ({ method: 'PATCH', path: `/pathway-follow-ups/${(await follow()).followUp.id}`, body: { assigneeId: authors[0] } }),
    'POST pathway-follow-ups/move': async () => {
      const { pathway, followUp } = await follow()
      return post(`/pathway-follow-ups/${followUp.id}/move`, { fromStepId: pathway.steps[0].id, stepId: pathway.steps[1].id })
    },
    'POST pathway-follow-ups/end': async () => post(`/pathway-follow-ups/${(await follow()).followUp.id}/end`, { outcome: 'completed' }),
    'POST pathway-follow-ups/resume': async () => {
      const { id } = (await follow()).followUp
      await make(`/pathway-follow-ups/${id}/end`, { outcome: 'stopped' })
      return post(`/pathway-follow-ups/${id}/resume`)
    },
    'PATCH people': async () => patch(`/people/${await api.newPerson()}`, { city: 'Lyon' }, { city: '' }),
    'DELETE people': async () => remove(`/people/${await api.newPerson()}`),
    'POST people/keep': async () => {
      const id = await api.newPerson()
      await api.prisma.person.update({ where: { id }, data: { keptSince: new Date('2020-01-01') } })
      return post(`/people/${id}/keep`)
    },
    'POST people/merge': async () => post(`/people/${await api.newPerson()}/merge`, { absorbedId: await api.newPerson(), choices: Object.fromEntries([...['firstName', 'lastName', 'gender', 'birthdate', 'email', 'phone', 'address', 'city', 'status', 'joinedAt'].map((f) => [f, 'kept']), ['tags', 'both'], ['notes', 'both']]) }),
    'PATCH person-lists': async () => patch(`/person-lists/${(await make('/person-lists', { name: RUN, criteria: { status: 'membre' } })).id}`, { criteria: { status: 'visiteur' } }, { criteria: { status: 'membre' } }),
    'DELETE person-lists': async () => remove(`/person-lists/${(await make('/person-lists', { name: RUN, criteria: { status: 'membre' } })).id}`),
    'PATCH plans': async () => patch(`/plans/${(await newPlan()).id}`, { series: 'x' }, { series: null }),
    'DELETE plans': async () => remove(`/plans/${(await newPlan()).id}`),
    'PATCH plans/items': async () => {
      const { id, items } = await withItems()
      return patch(`/plans/${id}/items/${items[1].id}`, { title: 'Z' }, { title: items[1].title })
    },
    'PATCH plans/items/part': async () => {
      const { id, items } = await withItems()
      return patch(`/plans/${id}/items/${items[1].id}/part`, { technicalNotes: 'Z', needs: ['standMic'] }, { technicalNotes: null, needs: null })
    },
    'PATCH plans/roles': async () => {
      const plan = await newPlan()
      await make(`/plans/${plan.id}/items`, { kind: 'item', title: 'A', durationMin: 5, role: 'Chantres' })
      return { method: 'PATCH', path: `/plans/${plan.id}/roles`, body: { roles: [{ role: 'Chantres', leadName: 'Z', previous: {} }] } }
    },
    'POST plans/items/move': async () => {
      const { id, items } = await withItems()
      return post(`/plans/${id}/items/${items.at(-1)!.id}/move`, { direction: -1, past: items.at(-2)!.id })
    },
    'DELETE plans/items': async () => {
      const { id, items } = await withItems()
      return remove(`/plans/${id}/items/${items[1].id}`)
    },
    'PATCH plans/assignments': async () => ({ method: 'PATCH', path: await assigned(), body: { status: 'confirmed' } }),
    'DELETE plans/assignments': async () => remove(await assigned()),
    'POST plans/proposal': async () => {
      const { plan, assignments } = await newService()
      return post(`/plans/${plan.id}/proposal`, { assignments })
    },
    'PATCH resources': async () => patch(`/resources/${(await make('/resources', { name: RUN, kind: 'room' })).id}`, { description: 'x' }, { description: '' }),
    'DELETE resources': async () => remove(`/resources/${(await make('/resources', { name: RUN, kind: 'room' })).id}`),
    'PUT service-preferences': async () => ({ who: 'member', method: 'PUT', path: `/service-preferences/${api.ids.member}`, body: { maxPerMonth: 2, previous: { maxPerMonth: null } } }),
    'PATCH service-types': async () => patch(`/service-types/${(await newType()).id}`, { defaultTime: '18:00' }, { defaultTime: '10:00' }),
    'POST service-types/move': async () => {
      const [past, { id }] = [await newType(), await newType()]
      return post(`/service-types/${id}/move`, { direction: -1, past: past.id })
    },
    'DELETE service-types': async () => remove(`/service-types/${(await newType()).id}`),
    'PATCH songs': async () => patch(`/songs/${(await newSong()).id}`, { author: 'x' }, { author: '' }),
    'DELETE songs': async () => remove(`/songs/${(await newSong()).id}`),
    'PATCH songs/arrangements': async () => {
      const { id, arrangements } = await newSong()
      return patch(`/songs/${id}/arrangements/${arrangements[0].id}`, { chart: 'Sol' }, { chart: '' })
    },
    'DELETE songs/arrangements': async () => {
      const { id } = await newSong()
      const { arrangements } = await make<{ arrangements: Arrangement[] }>(`/songs/${id}/arrangements`, { name: 'x' })
      return remove(`/songs/${id}/arrangements/${arrangements[1].id}`)
    },
    'PATCH automations': async () => patch(`/automations/${(await make('/automations', { trigger: 'newMember', title: RUN })).id}`, { days: 3 }, { days: null }),
    'DELETE automations': async () => remove(`/automations/${(await make('/automations', { trigger: 'newMember', title: RUN })).id}`),
    'PATCH tasks fait': async () => ({ method: 'PATCH', path: `/tasks/${(await make('/tasks', { title: RUN })).id}`, body: { done: true } }),
    'PATCH tasks': async () => patch(`/tasks/${(await make('/tasks', { title: RUN })).id}`, { details: 'x' }, { details: '' }),
    'DELETE tasks': async () => remove(`/tasks/${(await make('/tasks', { title: RUN })).id}`),
    'PATCH teams': async () => patch(`/teams/${(await newTeam()).id}`, { positions: ['Son'] }, { positions: ['Chant', 'Son'] }),
    'DELETE teams': async () => remove(`/teams/${(await newTeam()).id}`),
    'DELETE unavailabilities': async () => remove(`/unavailabilities/${(await make('/unavailabilities', { startDate: '2030-01-01', endDate: '2030-01-02' }, 'member')).id}`, 'member'),
  }

  beforeAll(async () => {
    api = await startApi(url!, RUN)
    church = await api.prisma.organization.findUnique({ where: { id: 1 } })
    page = await api.prisma.publicPage.findUnique({ where: { id: 1 } })
    requestSettings = await api.prisma.departmentRequestSettings.findUnique({ where: { id: 1 } })
    authors = (await api.prisma.user.findMany({ where: { person: { lastName: RUN } }, orderBy: { role: 'asc' } })).map((u) => u.id)
  })
  afterAll(async () => {
    const named = { name: { startsWith: RUN } }
    const titled = { title: { startsWith: RUN } }
    await api.prisma.donation.deleteMany({ where: { id: { in: gifts } } })
    await api.prisma.accessRole.deleteMany({ where: named })
    for (const table of ['form', 'announcement', 'eventRequest', 'plan', 'automation', 'task', 'song', 'calendarEvent'] as const) await (api.prisma[table] as typeof api.prisma.task).deleteMany({ where: titled })
    await api.prisma.pathwayFollowUp.deleteMany({ where: { pathway: named } })
    for (const table of ['household', 'personList', 'group', 'team', 'serviceType', 'resource', 'pathway', 'customField', 'membershipStatus'] as const) await (api.prisma[table] as typeof api.prisma.group).deleteMany({ where: named })
    if (church) await api.prisma.organization.update({ where: { id: 1 }, data: church })
    if (page) await api.prisma.publicPage.update({ where: { id: 1 }, data: { ...page, links: page.links as object[] } })
    else await api.prisma.publicPage.deleteMany()
    await api.prisma.departmentRequestSettings.deleteMany()
    if (requestSettings) await api.prisma.departmentRequestSettings.create({ data: requestSettings as Prisma.DepartmentRequestSettingsCreateInput })
    await api.stop()
  })

  /** Everything else gives the same answer twice. Removed twice: « … introuvable », which is true. */
  const REFUSED: Record<string, [status: number, message: string]> = {
    'POST account-requests/reject': [409, 'Cette demande vient d’être traitée par un autre administrateur.'],
    'POST accounts': [409, 'Cette personne a déjà un accès. S’il vous manque son lien d’invitation, rechargez la page, puis créez un nouveau lien depuis sa fiche.'],
    // The password is saved, but a used link is never told apart from a wrong one.
    'POST auth/links': [404, 'Ce lien n’est plus valide'],
    'POST check-ins/children/leave': [409, 'Ce code a déjà servi'],
    'POST check-ins/leave': [409, 'Cet enfant est déjà noté comme parti.'],
    'POST event-requests/reject': [409, 'Cette demande a déjà été refusée.'],
    'POST groups/requests/review accepter': [409, 'elle a déjà été acceptée, ou retirée par son auteur'],
    'POST groups/requests/review refuser': [409, 'Cette demande a déjà été refusée.'],
    'POST pathway-follow-ups/end': [409, 'Ce suivi est déjà fini.'],
    'POST pathway-follow-ups/resume': [409, 'Ce suivi est déjà en cours.'],
    'POST people/merge': [404, 'la fusion a déjà été faite, ou la fiche a été supprimée'],
    'DELETE list-choices': [404, 'Ce choix n’existe plus.'],
    'DELETE open-positions': [404, 'Ce poste n’est plus ouvert aux inscriptions.'],
    'DELETE forms/response': [404, 'Vous n’avez pas de réponse à ce formulaire.'],
    'DELETE allocations': [404, 'Cette répartition n’existe plus.'],
  }
  const NOTHING_LEFT = ['DELETE private-messages/messages', 'DELETE calendar/subscription', 'DELETE groups/members']
  /** A secret is never kept: each sending gives a new one, and the last one works. */
  const NEW_SECRET = ['POST accounts/link', 'POST accounts/view-as', 'POST calendar/subscription']
  /** Only its date changes, or the count of what this very sending did. */
  const REPLACED = ['PUT forms/response', 'POST allocations/auto']

  it.each(Object.keys(cases))('%s', async (name) => {
    const sending = await cases[name]()
    const start = await lines()
    const first = await send(sending)
    expect(first.status, first.text).toBeLessThan(300)
    const written = await lines()
    const second = await send(sending)
    const removed = name.startsWith('DELETE') && !NOTHING_LEFT.includes(name)
    const refusal = REFUSED[name] ?? (removed ? [404, 'introuvable'] : null)
    if (refusal) expect(second).toMatchObject({ status: refusal[0], data: { message: expect.stringContaining(refusal[1]) } })
    else {
      expect(second.status, second.text).toBe(first.status)
      if (![...NEW_SECRET, ...REPLACED].includes(name)) expect(second.data).toEqual(first.data)
    }
    expect(written - start).toBeLessThanOrEqual(1)
    expect((await lines()) - written).toBe(NEW_SECRET.includes(name) ? 1 : 0)
  })

  const refused = async (sending: Sending, status: number, message: string) => {
    const before = await lines()
    expect(await send(sending)).toMatchObject({ status, data: { message: expect.stringContaining(message) } })
    expect(await lines()).toBe(before)
  }
  const twice = (sending: Sending) => Promise.all([send(sending), send(sending)]).then((answers) => answers.map((a) => a.status))

  describe('au même instant', () => {
    it('proposition, foyer, déplacement : faits une fois, une ligne au journal', async () => {
      for (let round = 0; round < 5; round++) {
        const { plan, assignments } = await newService()
        const household = await newHousehold()
        const { id, items } = await withItems()
        const members = [{ personId: await api.newPerson(), role: 'adulte' }]
        const before = await lines()
        expect(await twice(post(`/plans/${plan.id}/proposal`, { assignments }))).toEqual([201, 201])
        expect(await twice(post(`/households/${household.id}/members`, { members }))).toEqual([201, 201])
        expect(await twice(post(`/plans/${id}/items/${items[4].id}/move`, { direction: -1, past: items[3].id }))).toEqual([200, 200])
        expect((await lines()) - before).toBe(3)
        expect(await api.prisma.assignment.count({ where: { planId: plan.id } })).toBe(2)
        expect(await api.prisma.householdMember.count({ where: { householdId: household.id } })).toBe(2)
        const order = await api.prisma.planItem.findMany({ where: { planId: id }, orderBy: { position: 'asc' }, select: { id: true } })
        expect(order.map((it) => it.id)).toEqual([0, 1, 2, 4, 3].map((i) => items[i].id))
      }
    })
  })

  describe('un vrai conflit reste signalé', () => {
    it('proposition : une ligne en plus, un autre poste, ou un refus depuis', async () => {
      const { plan, team, assignments } = await newService()
      const path = `/plans/${plan.id}/proposal`
      await make(path, { assignments: assignments.slice(0, 1) })
      await refused(post(path, { assignments }), 409, 'la situation a changé')
      await refused(post(path, { assignments: [{ ...assignments[0], position: team.positions[1] }] }), 409, 'la situation a changé')
      await api.prisma.assignment.updateMany({ where: { planId: plan.id }, data: { status: 'declined' } })
      await refused(post(path, { assignments: assignments.slice(0, 1) }), 409, 'la situation a changé')
      expect(await api.prisma.assignment.count({ where: { planId: plan.id } })).toBe(1)
    })

    it('foyer : dit qui, et dans quel foyer', async () => {
      const [here, there] = [await newHousehold(), await newHousehold()] as unknown as { id: string; members: { personId: string }[] }[]
      await api.prisma.household.update({ where: { id: there.id }, data: { name: `${RUN} voisin` } })
      const fresh = await api.newPerson('Nouvelle')
      const add = (id: string, ...members: object[]) => post(`/households/${id}/members`, { members })
      await refused(add(here.id, { personId: here.members[0].personId, role: 'enfant' }), 409, `Test ${RUN} fait déjà partie de ce foyer.`)
      await refused(add(here.id, { personId: here.members[0].personId, role: 'adulte' }, { personId: fresh, role: 'adulte' }), 409, 'fait déjà partie de ce foyer.')
      await refused(add(here.id, { personId: there.members[0].personId, role: 'adulte' }), 409, `fait déjà partie d’un autre foyer (« ${RUN} voisin »).`)
      await refused(post('/households', { name: RUN, members: [there.members[0]].map(({ personId }) => ({ personId, role: 'adulte' })) }), 409, `fait déjà partie d’un autre foyer (« ${RUN} voisin »).`)
      await refused(add(here.id, { personId: randomUUID(), role: 'adulte' }), 400, 'la personne choisie n’existe plus')
      expect(await api.prisma.householdMember.count({ where: { personId: fresh } })).toBe(0)
    })

    it('formulaire : d’autres questions enregistrées entre-temps', async () => {
      const { id, questions, revision } = await newForm()
      const change = (title: string) => patch(`/forms/${id}`, { questions: [...questions, { title, help: '', type: 'text', required: false, options: [] }], revision }, {})
      expect((await send(change('Une'))).status).toBe(200)
      await refused(change('Deux'), 409, 'Les questions viennent d’être modifiées par quelqu’un d’autre')
    })

    it('annonce acceptée, puis refusée ; suivi déjà ailleurs', async () => {
      const announcement = await newAnnouncement()
      const seen = { previous: { status: 'pending', rejectionReason: null } }
      const review = `/announcements/${announcement.id}/review`
      await make(review, { status: 'accepted', ...seen })
      const { reviewedAt } = await api.prisma.announcement.findUniqueOrThrow({ where: { id: announcement.id } })
      await make(review, { status: 'accepted', ...seen })
      expect((await api.prisma.announcement.findUniqueOrThrow({ where: { id: announcement.id } })).reviewedAt).toEqual(reviewedAt)
      await refused(post(review, { status: 'rejected', reason: 'x', ...seen }), 409, 'a changé depuis que vous l’avez lue')

      const { pathway, followUp } = await follow()
      const move = (to: number) => post(`/pathway-follow-ups/${followUp.id}/move`, { fromStepId: pathway.steps[0].id, stepId: pathway.steps[to].id })
      expect((await send(move(1))).status).toBe(200)
      await refused(move(2), 409, 'vient de changer d’étape')
    })

    it('déplacement : le voisin supprimé ; sans voisin, une place à chaque envoi', async () => {
      const { id, items } = await withItems()
      const move = (body: object) => post(`/plans/${id}/items/${items[4].id}/move`, body)
      await make(`/plans/${id}/items/${items[4].id}/move`, { direction: -1 })
      expect((await send<never>(move({ direction: -1 }))).data).toMatchObject({ items: [0, 1, 4, 2, 3].map((i) => ({ id: items[i].id })) })
      await send(remove(`/plans/${id}/items/${items[3].id}`))
      await refused(move({ direction: 1, past: items[3].id }), 409, 'l’élément voisin vient d’être supprimé')
    })
  })

  it('demande d’adhésion envoyée de nouveau, déjà acceptée entre-temps', async () => {
    const { id } = await newGroup({ access: 'request' })
    const ask = post(`/groups/${id}/requests`, { id: randomUUID() }, 'member')
    const { data } = await send(ask)
    await make(`/groups/${id}/requests/${(data as { id: string }).id}/review`, { status: 'accepted' })
    await refused(ask, 409, 'Vous faites déjà partie de ce groupe.')
  })

  it('ce qui vient d’être supprimé est nommé', async () => {
    const { plan, team } = await newService()
    const gone = randomUUID()
    const item = { kind: 'song', title: 'x', durationMin: 5 }
    await refused(post(`/plans/${plan.id}/items`, { ...item, songId: gone }), 400, 'Rien n’a été enregistré : le chant choisi n’existe plus.')
    await refused(post(`/plans/${plan.id}/items`, { ...item, personId: gone }), 400, 'la personne choisie n’existe plus')
    await refused(post(`/plans/${plan.id}/assignments`, { personId: await api.newPerson(), teamId: gone, position: 'Chant' }), 400, 'l’équipe choisie n’existe plus')
    await refused({ method: 'PATCH', path: `/teams/${team.id}`, body: { serviceTypeIds: [gone] } }, 409, 'le type de culte choisi n’existe plus')
    await refused(post('/teams', { name: RUN, positions: ['x'], serviceTypeIds: [gone] }), 409, 'le type de culte choisi n’existe plus')
    await refused(post('/service-types', { name: RUN, defaultTime: '10:00', teamIds: [gone] }), 409, 'l’équipe choisie n’existe plus')
    await refused({ who: 'member', method: 'PUT', path: `/service-preferences/${api.ids.member}`, body: { serviceTypeIds: [gone] } }, 409, 'le type de culte choisi n’existe plus')
  })

  it('un doublon dit de quoi', async () => {
    const { plan, team } = await newService()
    const open = post(`/plans/${plan.id}/open-positions`, { teamId: team.id, position: 'Chant', seats: 1 })
    expect((await send(open)).status).toBe(201)
    await refused(open, 409, 'Ce poste est déjà ouvert aux inscriptions')
    const role = post('/access-roles', { name: `${RUN} double`, permissions: ['songs'] })
    expect((await send(role)).status).toBe(201)
    await refused(role, 409, 'Un rôle porte déjà ce nom.')
    const email = `${RUN}-pris@exemple.fr`
    const account = async () => post('/accounts', { personId: await api.newPerson(), email, role: 'member' })
    expect((await send(await account())).status).toBe(201)
    await refused(await account(), 409, 'déjà utilisée par un autre compte')
  })

  it('élément du déroulé : un choix vide ne désigne personne, à la création comme ensuite', async () => {
    const plan = await newPlan()
    const empty = { personId: '', songId: '', description: '' }
    const { items } = await make<Plan>(`/plans/${plan.id}/items`, { kind: 'item', title: 'x', durationMin: 5, ...empty })
    const added = items.at(-1)!
    expect(await api.prisma.planItem.findUniqueOrThrow({ where: { id: added.id } })).toMatchObject({ personId: null, songId: null, description: null })
    expect((await send({ method: 'PATCH', path: `/plans/${plan.id}/items/${added.id}`, body: empty })).status).toBe(200)
  })
})
