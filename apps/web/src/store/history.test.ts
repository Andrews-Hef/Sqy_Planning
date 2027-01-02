import type { Announcement, BootstrapData, CalendarEvent, CheckIn, Donation, Group, GroupMeeting, GroupMessage, HistoryData, HistoryScope, PathwayFollowUp, Registration, SongLyrics, Task, Unavailability } from '@rassemble/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { ApiError } from '../lib/http'
import { withHistory } from './history'
import { EMPTY } from './state'
import { useAppStore } from './useAppStore'

const gift = (id: string, amount = 10): Donation => ({ id, amount, fund: 'offrandes', method: 'cheque', date: '2026-01-04T10:00:00.000Z', recurring: false })
const arrival = (id: string, eventId = 'e'): CheckIn => ({ id, personId: `p-${id}`, eventId, eventName: 'Culte', date: '2026-01-04T10:00:00.000Z' })
const signup = (id: string, eventId = 'e', status: Registration['status'] = 'confirmed'): Registration => ({ id, personId: `p-${id}`, eventId, seats: 1, answer: '', status, createdAt: '2026-01-04T10:00:00.000Z' })
const nothing: HistoryData = { checkIns: [], groupMessages: [], groupMeetings: [], donations: [], plans: [], registrations: [], events: [], unavailabilities: [], announcements: [] }
const bootstrap = (more: Partial<BootstrapData> = {}) => ({ timeZone: 'Europe/Paris', people: [], ...nothing, ...more }) as unknown as BootstrapData

/** A request answered when the test says so. */
function later<T>() {
  let answer!: (value: T) => void
  const promise = new Promise<T>((resolve) => (answer = resolve))
  return { promise, answer }
}
const settled = () => new Promise((resolve) => setTimeout(resolve))
const state = useAppStore.getState
let close: (() => void)[] = []
const open = (scope: Parameters<ReturnType<typeof state>['openHistory']>[0]) => close.push(state().openHistory(scope))

beforeEach(() => {
  state().clear()
  useAppStore.setState({ status: 'ready' })
})
afterEach(() => {
  close.forEach((f) => f())
  close = []
  vi.restoreAllMocks()
})

describe('withHistory', () => {
  it('garde l’ordre lu, remplace ce qui était déjà là et garde le reste', () => {
    const data = { ...nothing, donations: [gift('a', 1), gift('en-cours')] }
    expect(withHistory(data, new Map([['donations', { donations: [gift('b'), gift('a', 2)] }], ['events/e', { checkIns: [arrival('c')] }]]))).toEqual({
      ...nothing,
      tasks: [],
      pathwayFollowUps: [],
      songLyrics: [],
      pastoralNotes: [],
      allocations: [],
      donations: [gift('b'), gift('a', 2), gift('en-cours')],
      checkIns: [arrival('c')],
    })
  })

  it('remplace toutes les inscriptions de l’événement, sans toucher à celles des autres', () => {
    const data = { ...nothing, registrations: [signup('annulé'), signup('a', 'e', 'waitlist'), signup('ailleurs', 'f')] }
    const merged = withHistory(data, new Map([['events/e', { registrations: [signup('a'), signup('b')] }]]))
    expect(merged.registrations).toEqual([signup('a'), signup('b'), signup('ailleurs', 'f')])
    expect(withHistory(merged, new Map([['events/e', { registrations: [] }]])).registrations).toEqual([signup('ailleurs', 'f')])
  })

  it('remplace les répartitions de l’événement, sans toucher à celles des autres', () => {
    const split = (id: string, eventId: string) => ({ id, eventId, name: id, shown: false, slots: [], placements: [] })
    const data = { ...nothing, allocations: [split('supprimée', 'e'), split('ailleurs', 'f')] }
    expect(withHistory(data, new Map([['events/e', { allocations: [split('bus', 'e')] }]])).allocations).toEqual([split('bus', 'e'), split('ailleurs', 'f')])
  })

  it('complète événements (par date), rencontres et indisponibilités sans doublon ; la version lue l’emporte', () => {
    const event = (id: string, day: string, title = id) => ({ id, title, start: `${day}T10:00:00.000Z` }) as CalendarEvent
    const meeting = (id: string) => ({ id, groupId: 'g' }) as GroupMeeting
    const away = (id: string) => ({ id, personId: 'p' }) as Unavailability
    const data = { ...nothing, events: [event('récent', '2026-12-01', 'avant'), event('ajouté', '2026-12-05')], groupMeetings: [meeting('à venir')], unavailabilities: [away('récente')] }
    const merged = withHistory(data, new Map([
      ['events', { events: [event('ancien', '2021-01-01'), event('récent', '2026-12-01', 'après')] }],
      ['messages/g', { groupMessages: [], groupMeetings: [meeting('passée'), meeting('à venir')] }],
      ['plans', { plans: [], unavailabilities: [away('ancienne'), away('récente')] }],
    ]))
    expect(merged.events.map((e) => e.title)).toEqual(['ancien', 'après', 'ajouté'])
    expect(merged.groupMeetings.map((m) => m.id)).toEqual(['passée', 'à venir'])
    expect(merged.unavailabilities.map((u) => u.id)).toEqual(['ancienne', 'récente'])
  })
})

describe('paroles lues à la demande', () => {
  const lyrics = (id: string, text: string): SongLyrics => ({ id, sections: [{ type: 'couplet', text }] })

  it('un chant ou un plan ne remplace que ce qu’il a lu ; un chant supprimé perd les siennes', () => {
    const data = { ...nothing, songLyrics: [lyrics('a', 'ancien'), lyrics('b', 'gardé')] }
    const read = (scope: HistoryScope, songLyrics: SongLyrics[]) => withHistory(data, new Map([[scope, { songLyrics }]])).songLyrics
    expect(read('songs/a', [lyrics('a', 'nouveau')])).toEqual([lyrics('a', 'nouveau'), lyrics('b', 'gardé')])
    expect(read('songs/a', [])).toEqual([lyrics('b', 'gardé')])
    expect(read('plans/p/songs', [lyrics('c', 'lu')])).toEqual([lyrics('c', 'lu'), lyrics('a', 'ancien'), lyrics('b', 'gardé')])
  })

  it('une réponse partie avant un enregistrement ne ramène pas les anciennes paroles', async () => {
    const old = later<Partial<HistoryData>>()
    const read = vi.spyOn(api, 'history').mockReturnValueOnce(old.promise).mockResolvedValue({ songLyrics: [lyrics('a', 'nouveau')] })
    open('songs/a')
    useAppStore.setState({ songLyrics: [lyrics('a', 'nouveau')] })
    old.answer({ songLyrics: [lyrics('a', 'ancien')] })
    await settled()
    expect(read).toHaveBeenCalledTimes(2)
    expect(state().songLyrics).toEqual([lyrics('a', 'nouveau')])
  })

  it('un rechargement relit celles du chant ouvert ; s’il échoue, les dernières restent, jamais une liste vide', async () => {
    const read = vi.spyOn(api, 'history').mockResolvedValue({ songLyrics: [lyrics('a', 'un')] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('songs/a')
    await settled()
    read.mockResolvedValue({ songLyrics: [lyrics('a', 'deux')] })
    await state().load()
    expect(state().songLyrics).toEqual([lyrics('a', 'deux')])
    read.mockRejectedValue(new Error('Panne d’essai.'))
    await state().load()
    expect(state().songLyrics).toEqual([lyrics('a', 'deux')])
    expect(state().history['songs/a']).toBe('ready')
  })
})

describe('historique d’une page', () => {
  it('se lit à l’ouverture', async () => {
    vi.spyOn(api, 'history').mockResolvedValue({ donations: [gift('a')] })
    open('donations')
    expect(state().history.donations).toBeUndefined()
    await settled()
    expect(state().history.donations).toBe('ready')
    expect(state().donations).toEqual([gift('a')])
  })

  it('les anciens événements suivent le temps réel et partent quand la page ferme', async () => {
    const event = (id: string) => ({ id, start: `${id}T10:00:00.000Z` }) as CalendarEvent
    const read = vi.spyOn(api, 'history').mockResolvedValue({ events: [event('2021-01-01'), event('2021-02-01'), event('2026-12-01')] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap({ events: [event('2026-12-01')], eventsSince: '2026-11-01' }))
    open('events')
    await settled()
    expect(state().events).toHaveLength(3)
    read.mockResolvedValue({ events: [event('2021-02-01'), event('2026-12-01')] })
    await state().load()
    expect(state().events.map((e) => e.id)).toEqual(['2021-02-01', '2026-12-01'])
    expect(state().eventsSince).toBe('2026-11-01')
    close.pop()!()
    await state().load()
    expect(state().events.map((e) => e.id)).toEqual(['2026-12-01'])
  })

  it('dit pourquoi il manque, puis se relit à la demande', async () => {
    const read = vi.spyOn(api, 'history').mockRejectedValueOnce(new Error('Panne d’essai.'))
    open('donations')
    await settled()
    expect(state().history.donations).toEqual({ error: 'Panne d’essai.' })
    read.mockResolvedValue({ donations: [gift('a')] })
    await state().readHistory('donations')
    expect(state().history.donations).toBe('ready')
  })

  it('suit le temps réel : ajouts et suppressions, sans repasser par le chargement', async () => {
    const read = vi.spyOn(api, 'history').mockResolvedValue({ checkIns: [arrival('a'), arrival('b')] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('events/e')
    await settled()
    read.mockResolvedValue({ checkIns: [arrival('b'), arrival('c')] })
    const seen: unknown[] = []
    const stop = useAppStore.subscribe((s) => seen.push(s.history['events/e']))
    await state().load()
    stop()
    expect(state().checkIns.map((c) => c.id)).toEqual(['b', 'c'])
    expect(new Set(seen)).toEqual(new Set(['ready']))
  })

  it('page fermée : plus rien n’est relu, et sa part disparaît au rechargement', async () => {
    const read = vi.spyOn(api, 'history').mockResolvedValue({ donations: [gift('a')] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap({ donations: [gift('à moi')] }))
    open('donations')
    await settled()
    close.pop()!()
    await state().load()
    expect(read).toHaveBeenCalledTimes(1)
    expect(state().donations).toEqual([gift('à moi')])
    expect(state().history.donations).toBeUndefined()
  })

  it('page ouverte pendant un rechargement : sa part n’est pas perdue', async () => {
    const data = later<BootstrapData>()
    vi.spyOn(api, 'bootstrap').mockReturnValue(data.promise)
    vi.spyOn(api, 'history').mockResolvedValue({ donations: [gift('a')] })
    const loading = state().load()
    open('donations')
    await settled()
    data.answer(bootstrap())
    await loading
    expect(state().donations).toEqual([gift('a')])
    expect(state().history.donations).toBe('ready')
  })

  it('une réponse plus ancienne que le rechargement ne ramène pas ce qui a été supprimé', async () => {
    const old = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history').mockReturnValueOnce(old.promise).mockResolvedValue({ donations: [gift('b')] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('donations')
    await state().load()
    old.answer({ donations: [gift('supprimé'), gift('b')] })
    await settled()
    expect(state().donations).toEqual([gift('b')])
  })

  it('rechargement raté : la page qui attendait le dit, celle qui était prête garde ses données', async () => {
    const never = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history').mockImplementation((scope) => (scope === 'donations' ? Promise.resolve({ donations: [gift('a')] }) : never.promise))
    vi.spyOn(api, 'bootstrap').mockRejectedValue(new Error('Panne d’essai.'))
    open('donations')
    await settled()
    open('events/e')
    await state().load()
    expect(state().history).toEqual({ donations: 'ready', 'events/e': { error: 'Panne d’essai.' } })
    expect(state().donations).toEqual([gift('a')])
    expect(state().error).toBe('Panne d’essai.')
  })

  it('historique en attente : en cas d’échec du rechargement, la page seule indique l’erreur', async () => {
    const pending = later<Partial<HistoryData>>()
    const read = vi.spyOn(api, 'history').mockReturnValueOnce(pending.promise).mockRejectedValueOnce(new Error('Historique indisponible.'))
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('donations')
    await state().load()
    expect(state().history.donations).toEqual({ error: 'Historique indisponible.' })
    expect(state().error).toBeNull()
    expect(state().status).toBe('ready')
    read.mockResolvedValue({ donations: [gift('a')] })
    await state().readHistory('donations')
    expect(state().history.donations).toBe('ready')
    expect(state().donations).toEqual([gift('a')])
  })

  it('historique déjà affiché : en cas d’échec du rechargement, une notification reste nécessaire', async () => {
    const read = vi.spyOn(api, 'history').mockResolvedValueOnce({ donations: [gift('a')] }).mockRejectedValueOnce(new Error('Historique indisponible.'))
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('donations')
    await settled()
    await state().load()
    expect(read).toHaveBeenCalledTimes(2)
    expect(state().history.donations).toBe('ready')
    expect(state().donations).toEqual([gift('a')])
    expect(state().error).toBe('Historique indisponible.')
  })

  it('un historique prêt échoue : pas de mélange entre une ancienne présence et une liste à jour', async () => {
    useAppStore.setState({ checkIns: [arrival('supprimée')] })
    const pending = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history')
      .mockResolvedValueOnce({ donations: [gift('a')] })
      .mockReturnValueOnce(pending.promise)
      .mockRejectedValueOnce(new Error('Dons indisponibles.'))
      .mockResolvedValueOnce({ checkIns: [] })
      .mockResolvedValueOnce({ donations: [gift('a')] })
      .mockResolvedValueOnce({ checkIns: [] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('donations')
    await settled()
    open('events/e')
    await state().load()
    expect(state().history).toEqual({ donations: 'ready', 'events/e': { error: 'Actualisation incomplète. Réessayez.' } })
    expect(state().donations).toEqual([gift('a')])
    expect(state().checkIns).toEqual([arrival('supprimée')])
    expect(state().error).toBe('Dons indisponibles.')
    await state().readHistory('events/e')
    expect(state().history['events/e']).toBe('ready')
    expect(state().checkIns).toEqual([])
  })

  it('deux historiques en attente : chacun indique sa propre erreur sans notification', async () => {
    const pending = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history')
      .mockReturnValueOnce(pending.promise)
      .mockReturnValueOnce(pending.promise)
      .mockRejectedValueOnce(new Error('Dons indisponibles.'))
      .mockRejectedValueOnce(new Error('Présences indisponibles.'))
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    open('donations')
    open('events/e')
    await state().load()
    expect(state().history).toEqual({ donations: { error: 'Dons indisponibles.' }, 'events/e': { error: 'Présences indisponibles.' } })
    expect(state().error).toBeNull()
  })

  it('si la page ferme pendant le rechargement, son historique en échec ne bloque pas la suite', async () => {
    let reject!: (err: Error) => void
    const failing = new Promise<Partial<HistoryData>>((_, r) => (reject = r))
    const pending = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history').mockReturnValueOnce(pending.promise).mockReturnValueOnce(failing)
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap({ donations: [gift('à moi')] }))
    open('donations')
    const loading = state().load()
    await settled()
    close.pop()!()
    reject(new Error('Dons indisponibles.'))
    await loading
    expect(state().history).toEqual({})
    expect(state().donations).toEqual([gift('à moi')])
    expect(state().error).toBeNull()
  })
})

describe('écriture pendant une actualisation', () => {
  it.each<[string, Partial<BootstrapData>, Partial<BootstrapData>, () => Promise<unknown>]>([
    ['informations de l’église', { organization: { ...EMPTY.organization, phone: 'ancien' } }, { organization: { ...EMPTY.organization, phone: 'nouveau' } }, () => {
      vi.spyOn(api.organization, 'update').mockResolvedValue({ ...EMPTY.organization, phone: 'nouveau' })
      return state().updateOrganization({ phone: 'nouveau' })
    }],
    ['pointage', { checkIns: [] }, { checkIns: [arrival('a')] }, async () => {
      vi.spyOn(api.checkIns, 'create').mockResolvedValue(arrival('a'))
      state().checkIn({ personId: 'p-a', eventId: 'e', eventName: 'Culte', date: arrival('a').date })
      await settled()
    }],
  ])('%s : la réponse lue avant ne ramène pas l’ancienne valeur', async (_, before, after, write) => {
    const old = later<BootstrapData>()
    vi.spyOn(api, 'bootstrap').mockReturnValueOnce(old.promise).mockResolvedValue(bootstrap(after))
    useAppStore.setState(before as Partial<ReturnType<typeof state>>)
    const loading = state().load()
    await write()
    old.answer(bootstrap(before))
    await loading
    expect(state()).toMatchObject(after)
  })
})

describe('historique des tâches', () => {
  const todo: Task = { id: 'a', title: 'Rappeler', details: '', createdAt: '2026-01-02T10:00:00Z' }
  const done = { ...todo, id: 'b', doneAt: '2026-01-03T10:00:00Z' }

  it('garde les tâches ouvertes au départ, puis remplace la liste entière à chaque lecture', async () => {
    const load = vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap({ tasks: [todo] }))
    const read = vi.spyOn(api, 'history').mockResolvedValue({ tasks: [todo, done] })
    await state().load()
    expect(state().tasks).toEqual([todo])
    expect(read).not.toHaveBeenCalled()
    open('tasks')
    await settled()
    expect(state().tasks).toEqual([todo, done])
    read.mockResolvedValue({ tasks: [done] })
    await state().load()
    expect(state().tasks).toEqual([done])
    read.mockResolvedValue({ tasks: [] })
    await state().readHistory('tasks')
    expect(state().tasks).toEqual([])
    close.pop()!()
    load.mockResolvedValue(bootstrap())
    await state().load()
    expect(state().tasks).toEqual([])
    expect(read).toHaveBeenCalledTimes(3)
  })

  it('ne rétablit pas une tâche supprimée depuis l’accueil pendant la lecture de la liste', async () => {
    useAppStore.setState({ tasks: [todo] })
    const deletion = later<void>()
    vi.spyOn(api.tasks, 'remove').mockReturnValue(deletion.promise)
    vi.spyOn(api, 'history').mockResolvedValue({ tasks: [todo] })
    state().removeTask(todo.id)
    open('tasks')
    await settled()
    deletion.answer()
    await settled()
    expect(state().tasks).toEqual([])
  })

  it('relit les tâches si la réponse précède une modification déjà confirmée', async () => {
    useAppStore.setState({ tasks: [todo] })
    const latest = { ...todo, doneAt: done.doneAt }
    vi.spyOn(api.tasks, 'update').mockResolvedValue(latest)
    const old = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history').mockReturnValueOnce(old.promise).mockResolvedValue({ tasks: [latest] })
    state().setTaskDone(todo.id, true)
    open('tasks')
    await settled()
    old.answer({ tasks: [todo] })
    await settled()
    expect(state().tasks).toEqual([latest])
    expect(state().history.tasks).toBe('ready')
  })

  it('retrouve sur l’accueil une tâche rouverte pendant le retour à la liste filtrée', async () => {
    const reopened = { ...todo, id: done.id }
    const patch = later<Task>()
    vi.spyOn(api.tasks, 'update').mockReturnValue(patch.promise)
    vi.spyOn(api, 'history').mockResolvedValue({ tasks: [done] })
    vi.spyOn(api, 'bootstrap').mockResolvedValueOnce(bootstrap({ tasks: [] })).mockResolvedValue(bootstrap({ tasks: [reopened] }))
    open('tasks')
    await settled()
    state().setTaskDone(done.id, false)
    close.pop()!()
    await state().load()
    expect(state().tasks).toEqual([])
    patch.answer(reopened)
    await settled()
    expect(state().tasks).toEqual([reopened])
  })

  it('deux actualisations en parallèle : seule la dernière fait foi', async () => {
    const old = later<Partial<HistoryData>>()
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    vi.spyOn(api, 'history').mockResolvedValueOnce({ tasks: [done] }).mockReturnValueOnce(old.promise).mockResolvedValue({ tasks: [] })
    open('tasks')
    await settled()
    const first = state().load()
    await settled()
    await state().load()
    old.answer({ tasks: [done] })
    await first
    expect(state().tasks).toEqual([])
    expect(state().history.tasks).toBe('ready')
  })

  it('une actualisation dépassée ne reprend pas la main sur une page ouverte entre-temps', async () => {
    const slow = later<Partial<HistoryData>>()
    const tasks = later<Partial<HistoryData>>()
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    const read = vi.spyOn(api, 'history')
      .mockResolvedValueOnce({ donations: [] })
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({ donations: [] })
      .mockReturnValueOnce(tasks.promise)
      .mockResolvedValue({ tasks: [] })
    open('donations')
    await settled()
    const old = state().load()
    await settled()
    await state().load()
    open('tasks')
    slow.answer({ donations: [] })
    await old
    tasks.answer({ tasks: [done] })
    await settled()
    expect(read).toHaveBeenCalledTimes(4)
    expect(state().history.tasks).toBe('ready')
    expect(state().tasks).toEqual([done])
  })

  it('une panne garde la liste visible mais suspend les confirmations jusqu’à la relance', async () => {
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap())
    vi.spyOn(api, 'history').mockResolvedValueOnce({ tasks: [done] }).mockRejectedValueOnce(new Error('Panne.')).mockResolvedValue({ tasks: [] })
    open('tasks')
    await settled()
    await state().load()
    expect(state().tasks).toEqual([done])
    expect(state().history.tasks).toEqual({ error: 'Panne.', stale: true })
    expect(state().error).toBeNull()
    await state().readHistory('tasks')
    expect(state().history.tasks).toBe('ready')
    expect(state().tasks).toEqual([])
  })

  it('signale une panne générale et suspend les avertissements de la fiche', async () => {
    vi.spyOn(api, 'bootstrap').mockRejectedValue(new Error('Serveur indisponible.'))
    vi.spyOn(api, 'history').mockImplementation(async (scope) => scope === 'tasks' ? { tasks: [done] } : { checkIns: [] })
    open('people/p')
    open('tasks')
    await settled()
    await state().load()
    expect(state().history['people/p']).toBe('ready')
    expect(state().history.tasks).toMatchObject({ stale: true })
    expect(state().error).toBe('Serveur indisponible.')
  })

  it('ignore la réponse tardive de la page précédente avant de calculer les avertissements', async () => {
    const old = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history').mockReturnValueOnce(old.promise).mockResolvedValue({ tasks: [done] })
    open('tasks')
    close.pop()!()
    open('tasks')
    await settled()
    old.answer({ tasks: [] })
    await settled()
    expect(state().history.tasks).toBe('ready')
    expect(state().tasks).toEqual([done])
  })
})

describe('suivis finis et anciennes annonces', () => {
  const followUp = (id: string, patch: Partial<PathwayFollowUp> = {}): PathwayFollowUp => ({ id, pathwayId: 'v', personId: 'p', stepId: 'e', enteredAt: '2026-01-02T10:00:00.000Z', events: [], ...patch })
  const finished = (id: string, patch: Partial<PathwayFollowUp> = {}) => followUp(id, { outcome: 'completed', endedAt: '2026-01-03T10:00:00.000Z', ...patch })
  const announcement = (id: string, patch: Partial<Announcement> = {}) => ({ id, title: id, status: 'accepted', startDate: '2021-01-01', endDate: '2021-01-05', ...patch }) as Announcement
  const ids = (rows: { id: string }[]) => rows.map((x) => x.id)

  it('la page d’un parcours ou d’une personne remplace ses suivis, sans toucher à ceux des autres', () => {
    const data = { ...nothing, pathwayFollowUps: [followUp('en cours'), finished('effacé'), followUp('autre parcours', { pathwayId: 'w' }), followUp('autre personne', { personId: 'q' })] }
    const read = [finished('fini'), followUp('en cours')]
    expect(ids(withHistory(data, new Map([['pathways/v', { pathwayFollowUps: read }]])).pathwayFollowUps)).toEqual(['fini', 'en cours', 'autre parcours'])
    expect(ids(withHistory(data, new Map([['people/p', { pathwayFollowUps: read }]])).pathwayFollowUps)).toEqual(['fini', 'en cours', 'autre personne'])
    expect(withHistory(data, new Map([['donations', { donations: [] }]])).pathwayFollowUps).toBe(data.pathwayFollowUps)
  })

  it('les suivis finis suivent le temps réel, et partent quand la page ferme', async () => {
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap({ pathwayFollowUps: [followUp('en cours')] }))
    const read = vi.spyOn(api, 'history').mockResolvedValue({ pathwayFollowUps: [finished('fini'), followUp('en cours')] })
    open('pathways/v')
    await settled()
    await state().load()
    expect(ids(state().pathwayFollowUps)).toEqual(['fini', 'en cours'])
    read.mockResolvedValue({ pathwayFollowUps: [followUp('en cours')] })
    await state().load()
    expect(ids(state().pathwayFollowUps)).toEqual(['en cours'])
    read.mockResolvedValue({ pathwayFollowUps: [finished('fini')] })
    await state().readHistory('pathways/v')
    expect(ids(state().pathwayFollowUps)).toEqual(['fini'])
    close.pop()!()
    await state().load()
    expect(ids(state().pathwayFollowUps)).toEqual(['en cours'])
  })

  it.each(['pathways/v', 'people/p'] as const)('un suivi terminé pendant la lecture de %s ne redevient pas en cours', async (scope) => {
    useAppStore.setState({ pathwayFollowUps: [followUp('a')] })
    vi.spyOn(api.pathwayFollowUps, 'end').mockResolvedValue(finished('a'))
    const old = later<Partial<HistoryData>>()
    vi.spyOn(api, 'history').mockReturnValueOnce(old.promise).mockResolvedValue({ pathwayFollowUps: [finished('a')] })
    open(scope)
    await state().endFollowUp('a', 'completed')
    old.answer({ pathwayFollowUps: [followUp('a')] })
    await settled()
    expect(state().pathwayFollowUps).toEqual([finished('a')])
    expect(state().history[scope]).toBe('ready')
  })

  it('la page Annonces lit toute la liste, puis le démarrage revient aux récentes', async () => {
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap({ announcements: [announcement('récente')] }))
    const read = vi.spyOn(api, 'history').mockResolvedValue({ announcements: [announcement('ancienne'), announcement('récente')] })
    await state().load()
    expect(read).not.toHaveBeenCalled()
    open('announcements')
    await settled()
    expect(ids(state().announcements)).toEqual(['ancienne', 'récente'])
    close.pop()!()
    await state().load()
    expect(ids(state().announcements)).toEqual(['récente'])
  })

  it('une annonce supprimée pendant la lecture ne revient pas', async () => {
    useAppStore.setState({ announcements: [announcement('a')] })
    const deletion = later<void>()
    vi.spyOn(api.announcements, 'remove').mockReturnValue(deletion.promise)
    vi.spyOn(api, 'history').mockResolvedValue({ announcements: [announcement('a')] })
    open('announcements')
    state().removeAnnouncement('a')
    await settled()
    deletion.answer()
    await settled()
    expect(state().announcements).toEqual([])
  })

  it('une ancienne annonce prolongée juste avant de quitter la page est retrouvée', async () => {
    const extended = announcement('a', { endDate: '2030-01-01' })
    const patch = later<Announcement>()
    vi.spyOn(api.announcements, 'update').mockReturnValue(patch.promise)
    vi.spyOn(api, 'bootstrap').mockResolvedValueOnce(bootstrap()).mockResolvedValue(bootstrap({ announcements: [extended] }))
    vi.spyOn(api, 'history').mockResolvedValue({ announcements: [announcement('a')] })
    open('announcements')
    await settled()
    const saving = state().updateAnnouncement('a', { endDate: '2030-01-01' })
    close.pop()!()
    await state().load()
    expect(state().announcements).toEqual([])
    patch.answer(extended)
    await saving
    await settled()
    expect(state().announcements).toEqual([extended])
  })
})

describe('inscriptions à un événement', () => {
  it('garde les inscriptions personnelles pendant la lecture et attend la liste entière', async () => {
    const mine = signup('moi')
    const otherEvent = signup('ailleurs', 'f')
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap({ registrations: [mine, otherEvent] }))
    const part = later<Partial<HistoryData>>()
    const read = vi.spyOn(api, 'history').mockReturnValue(part.promise)
    await state().load()
    open('events/e')
    expect(read).toHaveBeenCalledWith('events/e')
    expect(state().history['events/e']).toBeUndefined()
    expect(state().registrations).toEqual([mine, otherEvent])
    const all = [signup('a'), mine, signup('b', 'e', 'waitlist')]
    part.answer({ registrations: all })
    await settled()
    expect(state().history['events/e']).toBe('ready')
    expect(state().registrations).toEqual([...all, otherEvent])
  })

  it('une lecture en échec ne devient prête qu’après une relance réussie', async () => {
    const read = vi.spyOn(api, 'history').mockRejectedValueOnce(new Error('Panne d’essai.'))
    open('events/e')
    await settled()
    expect(state().history['events/e']).toEqual({ error: 'Panne d’essai.' })
    read.mockResolvedValue({ registrations: [signup('a')] })
    await state().readHistory('events/e')
    expect(state().history['events/e']).toBe('ready')
    expect(state().registrations).toEqual([signup('a')])
  })

  it('le temps réel tient à jour les annulations et les promotions, puis écarte les listes des pages fermées', async () => {
    const mine = signup('moi')
    const elsewhere = signup('ailleurs', 'f')
    const read = vi.spyOn(api, 'history').mockResolvedValue({ registrations: [mine, signup('annulé'), signup('a', 'e', 'waitlist')] })
    vi.spyOn(api, 'bootstrap').mockResolvedValue(bootstrap({ registrations: [mine, elsewhere] }))
    open('events/e')
    await settled()
    read.mockResolvedValue({ registrations: [mine, signup('a')] })
    await state().load()
    expect(state().history['events/e']).toBe('ready')
    expect(state().registrations).toEqual([mine, signup('a'), elsewhere])
    close.pop()!()
    await state().load()
    expect(read).toHaveBeenCalledTimes(2)
    expect(state().registrations).toEqual([mine, elsewhere])
    expect(state().history['events/e']).toBeUndefined()
  })

  it('une page rouverte retrouve la liste actuelle même sans rechargement du bootstrap', async () => {
    const read = vi.spyOn(api, 'history').mockResolvedValue({ registrations: [signup('a')] })
    useAppStore.setState({ registrations: [signup('ailleurs', 'f')] })
    open('events/e')
    await settled()
    close.pop()!()
    read.mockResolvedValue({ registrations: [] })
    open('events/e')
    await settled()
    expect(state().history['events/e']).toBe('ready')
    expect(state().registrations).toEqual([signup('ailleurs', 'f')])
  })
})

describe('discussion d’un groupe', () => {
  const group = (id: string, memberIds = ['p']): Group => ({
    id, name: id, category: 'maison', description: '', schedule: '', location: '', access: 'open', memberIds,
  })
  const message = (id: string, groupId = 'g'): GroupMessage => ({
    id, groupId, personId: 'p', text: id, sentAt: '2026-01-04T10:00:00.000Z',
  })
  const preview = message('dernier')
  const elsewhere = message('ailleurs', 'h')
  const snapshot = () => bootstrap({ groupRequests: [], groupLinks: [], files: [], currentUserId: 'p', groups: [group('g'), group('h')], groupMessages: [preview, elsewhere] })

  it('ouvre la discussion complète en gardant les autres aperçus', async () => {
    vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    const pending = later<Partial<HistoryData>>()
    const read = vi.spyOn(api, 'history').mockReturnValue(pending.promise)
    await state().load()
    open('messages/g')
    expect(read).toHaveBeenCalledWith('messages/g')
    expect(state().history['messages/g']).toBeUndefined()
    expect(state().groupMessages).toEqual([preview, elsewhere])
    pending.answer({ groupMessages: [message('ancien'), preview] })
    await settled()
    expect(state().history['messages/g']).toBe('ready')
    expect(state().groupMessages).toEqual([message('ancien'), preview, elsewhere])
  })

  it('applique les suppressions distantes, même si la discussion devient vide, puis revient aux aperçus à la fermeture', async () => {
    const load = vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    const read = vi.spyOn(api, 'history').mockResolvedValue({ groupMessages: [message('ancien'), preview] })
    await state().load()
    open('messages/g')
    await settled()
    read.mockResolvedValue({ groupMessages: [message('ancien')] })
    await state().load()
    expect(state().groupMessages).toEqual([message('ancien'), elsewhere])
    read.mockResolvedValue({ groupMessages: [] })
    await state().load()
    expect(state().groupMessages).toEqual([elsewhere])
    close.pop()!()
    load.mockResolvedValue(snapshot())
    await state().load()
    expect(read).toHaveBeenCalledTimes(3)
    expect(state().groupMessages).toEqual([preview, elsewhere])
    expect(state().history['messages/g']).toBeUndefined()
  })

  it('applique le départ du groupe pendant une actualisation sans relire sa discussion', async () => {
    const load = vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    const read = vi.spyOn(api, 'history').mockResolvedValue({ groupMessages: [message('ancien'), preview] })
    await state().load()
    open('messages/g')
    await settled()
    load.mockResolvedValue(bootstrap({ currentUserId: 'p', groups: [group('g', []), group('h')], groupMessages: [elsewhere] }))
    await state().load()
    expect(read).toHaveBeenCalledTimes(1)
    expect(state().groups).toEqual([group('g', []), group('h')])
    expect(state().groupMessages).toEqual([elsewhere])
    expect(state().status).toBe('ready')
  })

  it('ne restaure pas une discussion devenue confidentielle entre deux lectures', async () => {
    vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    vi.spyOn(api, 'history').mockResolvedValueOnce({ groupMessages: [preview] }).mockRejectedValue(new ApiError('Groupe introuvable', 404))
    await state().load()
    open('messages/g')
    await settled()
    await state().load()
    expect(state().groups.map((g) => g.id)).toEqual(['h'])
    expect(state().groupMessages).toEqual([elsewhere])
    expect(state().error).toBeNull()
  })

  it('ne perd pas le message envoyé pendant une actualisation', async () => {
    const sent = message('nouveau')
    const old = later<Partial<HistoryData>>()
    vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    vi.spyOn(api.groups, 'send').mockResolvedValue(sent)
    vi.spyOn(api, 'history').mockResolvedValueOnce({ groupMessages: [preview] }).mockReturnValueOnce(old.promise)
      .mockResolvedValue({ groupMessages: [preview, sent] })
    await state().load()
    open('messages/g')
    await settled()
    const reload = state().load()
    await settled()
    await state().sendGroupMessage('g', sent.text, sent.id)
    old.answer({ groupMessages: [preview] })
    await reload
    expect(state().groupMessages).toEqual([preview, sent, elsewhere])
  })

  it('garde la réponse à une rencontre donnée pendant la lecture de la discussion', async () => {
    const meeting = (going: string[]) => ({ id: 'm', groupId: 'g', going }) as unknown as GroupMeeting
    const old = later<Partial<HistoryData>>()
    vi.spyOn(api, 'bootstrap').mockResolvedValue({ ...snapshot(), groupMeetings: [meeting([])] })
    vi.spyOn(api, 'history').mockReturnValueOnce(old.promise).mockResolvedValue({ groupMessages: [preview], groupMeetings: [meeting(['p'])] })
    await state().load()
    open('messages/g')
    useAppStore.setState({ groupMeetings: [meeting(['p'])] })
    old.answer({ groupMessages: [preview], groupMeetings: [meeting([])] })
    await settled()
    expect(state().groupMeetings).toEqual([meeting(['p'])])
  })

  it('ignore une confirmation d’envoi tardive quand la personne a quitté le groupe', async () => {
    const pending = later<GroupMessage>()
    vi.spyOn(api.groups, 'send').mockReturnValue(pending.promise)
    const load = vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    await state().load()
    const sending = state().sendGroupMessage('g', 'Texte', 'nouveau')
    load.mockResolvedValue(bootstrap({ currentUserId: 'p', groups: [group('g', [])], groupMessages: [] }))
    await state().load()
    pending.answer(message('nouveau'))
    await sending
    expect(state().groupMessages).toEqual([])
  })

  it('ferme une discussion confidentielle même si un autre historique échoue', async () => {
    const load = vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    vi.spyOn(api, 'history').mockImplementation(async (scope) => {
      if (scope === 'donations') throw new Error('Dons indisponibles.')
      return { groupMessages: [message('ancien'), preview] }
    })
    await state().load()
    open('messages/g')
    await settled()
    open('donations')
    load.mockResolvedValue({ ...snapshot(), groups: [group('h')], groupMessages: [elsewhere] })
    await state().load()
    expect(state().groups).toEqual([group('h')])
    expect(state().groupMessages).toEqual([elsewhere])
  })

  it('retire aussi l’aperçu si le groupe disparaît pendant la fermeture de la page', async () => {
    vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    let reject!: (err: Error) => void
    const pending = new Promise<Partial<HistoryData>>((_, r) => (reject = r))
    vi.spyOn(api, 'history').mockResolvedValueOnce({ groupMessages: [preview] }).mockReturnValueOnce(pending)
    await state().load()
    open('messages/g')
    await settled()
    const reload = state().load()
    await settled()
    close.pop()!()
    reject(new ApiError('Groupe introuvable', 404))
    await reload
    expect(state().groups).toEqual([group('h')])
    expect(state().groupMessages).toEqual([elsewhere])
  })

  it('retire le groupe et son aperçu si la première lecture échoue après fermeture', async () => {
    const load = vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    let reject!: (err: Error) => void
    const pending = new Promise<Partial<HistoryData>>((_, r) => (reject = r))
    vi.spyOn(api, 'history').mockReturnValueOnce(pending)
    await state().load()
    open('messages/g')
    close.pop()!()
    load.mockResolvedValue(bootstrap({ currentUserId: 'p', groups: [group('h')], groupMessages: [elsewhere] }))
    reject(new ApiError('Groupe introuvable', 404))
    await settled()
    expect(state().groups).toEqual([group('h')])
    expect(state().groupMessages).toEqual([elsewhere])
  })

  it('ignore une ancienne erreur 404 après une réouverture réussie puis fermée', async () => {
    let reject!: (err: Error) => void
    const pending = new Promise<Partial<HistoryData>>((_, r) => (reject = r))
    vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    vi.spyOn(api, 'history').mockReturnValueOnce(pending).mockResolvedValue({ groupMessages: [message('ancien'), preview] })
    await state().load()
    open('messages/g')
    close.pop()!()
    open('messages/g')
    await settled()
    expect(state().groupMessages).toEqual([message('ancien'), preview, elsewhere])
    close.pop()!()
    const messages = state().groupMessages
    reject(new ApiError('Groupe introuvable', 404))
    await settled()
    expect(state().groups).toEqual([group('g'), group('h')])
    expect(state().groupMessages).toEqual(messages)
  })

  it('écarte une lecture en cours dès le départ local', async () => {
    const pending = later<Partial<HistoryData>>()
    vi.spyOn(api.groups, 'removeMember').mockReturnValue(new Promise(() => {}))
    vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    vi.spyOn(api, 'history').mockReturnValue(pending.promise)
    await state().load()
    open('messages/g')
    state().removeGroupMember('g', 'p')
    expect(state().groupMessages).toEqual([elsewhere])
    pending.answer({ groupMessages: [preview] })
    await settled()
    expect(state().groupMessages).toEqual([elsewhere])
  })

  it('le compteur admin suit la discussion complète si une actualisation a précédé la confirmation', async () => {
    const pending = later<GroupMessage>()
    const last = message('reçu')
    const sent = message('envoyé')
    vi.spyOn(api.groups, 'send').mockReturnValue(pending.promise)
    vi.spyOn(api, 'bootstrap').mockResolvedValue({ ...snapshot(), messageCounts: [{ groupId: 'g', messages: 1 }] })
    vi.spyOn(api, 'history').mockResolvedValueOnce({ groupMessages: [preview] }).mockResolvedValue({ groupMessages: [preview, sent, last] })
    await state().load()
    open('groups/g')
    await settled()
    const sending = state().sendGroupMessage('g', sent.text, sent.id)
    await state().load()
    expect(state().messageCounts).toEqual([{ groupId: 'g', messages: 3 }])
    pending.answer(sent)
    await sending
    expect(state().messageCounts).toEqual([{ groupId: 'g', messages: 3 }])
  })

  it('après fermeture, un aperçu plus récent ne fait pas compter deux fois le message confirmé', async () => {
    const pending = later<GroupMessage>()
    const sent = message('envoyé')
    const last = message('reçu')
    vi.spyOn(api.groups, 'send').mockReturnValue(pending.promise)
    const load = vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    await state().load()
    const sending = state().sendGroupMessage('g', sent.text, sent.id)
    load.mockResolvedValue({ ...snapshot(), accounts: [{ id: 'a', personId: 'p', email: 'a@example.invalid', role: 'admin', status: 'active' }],
      groupMessages: [last, elsewhere], messageCounts: [{ groupId: 'g', messages: 3 }] })
    await state().load()
    pending.answer(sent)
    await sending
    await settled()
    expect(load).toHaveBeenCalledTimes(3)
    expect(state().messageCounts).toEqual([{ groupId: 'g', messages: 3 }])
    expect(state().groupMessages).toEqual([last, elsewhere])
  })

  it('signale une erreur initiale et relit la discussion sur demande', async () => {
    vi.spyOn(api, 'bootstrap').mockResolvedValue(snapshot())
    const read = vi.spyOn(api, 'history').mockRejectedValueOnce(new Error('Discussion indisponible.'))
    await state().load()
    open('messages/g')
    await settled()
    expect(state().history['messages/g']).toEqual({ error: 'Discussion indisponible.' })
    read.mockResolvedValue({ groupMessages: [message('ancien'), preview] })
    await state().readHistory('messages/g')
    expect(state().history['messages/g']).toBe('ready')
    expect(state().groupMessages).toEqual([message('ancien'), preview, elsewhere])
  })
})

describe('nombre de messages d’un groupe', () => {
  it('avance d’un par message envoyé, même le premier, et pas deux fois pour un renvoi', async () => {
    const message: GroupMessage = { id: 'm', groupId: 'g', personId: 'p', text: 'Bonjour', sentAt: '2026-01-04T10:00:00.000Z' }
    useAppStore.setState({ groups: [{ id: 'g', name: 'G', category: 'maison', description: '', schedule: '', location: '', access: 'open', memberIds: [] }], history: { 'groups/g': 'ready' } })
    vi.spyOn(api.groups, 'send').mockResolvedValue(message)
    await state().sendGroupMessage('g', 'Bonjour', 'm')
    await state().sendGroupMessage('g', 'Bonjour', 'm')
    expect(state().messageCounts).toEqual([{ groupId: 'g', messages: 1 }])
  })
})


describe('révocation des droits pendant un rechargement', () => {
  it('remplace aussitôt les données privées et les historiques, même si la lecture suivante échoue par un 403', async () => {
    const person = { id: 'p', firstName: 'Ana', lastName: 'Essai', status: 'membre' as const }
    const load = vi.spyOn(api, 'bootstrap').mockResolvedValue({ ...EMPTY, people: [person], permissions: ['teams'] })
    const original = later<Partial<HistoryData>>()
    const denied = new ApiError('Accès refusé', 403)
    let reject!: (err: Error) => void
    const pending = new Promise<Partial<HistoryData>>((_, r) => { reject = r })
    const read = vi.spyOn(api, 'history').mockReturnValueOnce(original.promise).mockReturnValueOnce(pending)
    useAppStore.setState({ people: [{ ...person, email: 'ana@example.invalid', phone: '', address: '', city: '', notes: 'Privé' }], permissions: ['events', 'people'], registrations: [signup('ancien')], plansSince: '2026-01-01' })
    open('events/e')
    const loading = state().load()
    await settled()
    expect(state()).toMatchObject({ status: 'ready', permissions: ['teams'], registrations: [], plansSince: undefined, people: [{ ...person, email: '' }], history: {} })
    expect(state().people[0]).not.toHaveProperty('notes')
    // The earlier authorised response must not restore the registration while the new history is denied.
    original.answer({ registrations: [signup('ancien')] })
    reject(denied)
    await loading
    expect(state()).toMatchObject({ status: 'ready', permissions: ['teams'], registrations: [], history: { 'events/e': { error: 'Accès refusé' } } })
    expect(load).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('un 403 après la fermeture d’une page ne garde pas les anciennes données privées', async () => {
    const load = vi.spyOn(api, 'bootstrap').mockResolvedValue({ ...EMPTY, permissions: ['teams'] })
    vi.spyOn(api, 'history').mockRejectedValue(new ApiError('Accès refusé', 403))
    useAppStore.setState({ registrations: [signup('ancien')], permissions: ['events'] })
    open('events/e')
    close.pop()!()
    await settled()
    expect(state()).toMatchObject({ status: 'ready', permissions: ['teams'], registrations: [] })
    expect(load).toHaveBeenCalledTimes(1)
  })
})
