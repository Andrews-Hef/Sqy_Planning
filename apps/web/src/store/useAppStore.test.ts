import type { Account, Announcement, CalendarEvent, Plan, Song, Task } from '@rassemble/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api'
import { useAppStore } from './useAppStore'

const plan: Plan = { id: 'p', serviceTypeId: 't', title: 'Culte', series: 'Avent', date: '2027-01-03T09:30:00.000Z', items: [], assignments: [] }
const event = { id: 'e', title: 'Repas', category: 'communaute', start: '2027-01-10T11:30:00.000Z', durationMin: 60, location: '', description: 'Un plat', checkInEnabled: false, bookings: [] } as CalendarEvent

/** JSON drops undefined: what the API would really receive. */
const sent = (body: unknown) => JSON.parse(JSON.stringify(body)) as unknown

afterEach(() => vi.restoreAllMocks())

describe('champ vidé à l’écran', () => {
  it('efface la série d’une célébration', () => {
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

describe('tâches d’un admin rétrogradé', () => {
  it('restent à l’écran, sans responsable', async () => {
    const account: Account = { id: 'u', personId: 'x', email: 'x@exemple.fr', role: 'admin', status: 'active' }
    const task: Task = { id: 't', title: 'Appeler', details: '', assigneeId: 'u', createdAt: '2026-12-01T10:00:00.000Z' }
    vi.spyOn(api.accounts, 'update').mockResolvedValue({ ...account, role: 'member' })
    useAppStore.setState({ accounts: [account], tasks: [task] })
    await useAppStore.getState().updateAccount('u', { role: 'member' })
    expect(useAppStore.getState().tasks).toEqual([{ ...task, assigneeId: undefined }])
  })
})

describe('annonces', () => {
  const saved: Announcement = { id: 'a', title: 'Repas', body: 'Texte', startDate: '2027-01-01', endDate: '2027-01-10', contact: 'C', location: '', audience: '', link: '', channels: ['portail'], status: 'pending' }
  const { title, body, startDate, endDate, contact, location, audience, link, channels } = saved
  const input = { title, body, startDate, endDate, contact, location, audience, link, channels }

  it('n’affiche une annonce qu’une fois enregistrée, et transmet le refus au formulaire', async () => {
    useAppStore.setState({ announcements: [saved], error: null })
    vi.spyOn(api.announcements, 'create').mockRejectedValue(new Error('Lien refusé'))
    vi.spyOn(api.announcements, 'update').mockRejectedValue(new Error('Lien refusé'))
    const { proposeAnnouncement, addAnnouncement, updateAnnouncement } = useAppStore.getState()
    for (const save of [proposeAnnouncement(input), addAnnouncement(input), updateAnnouncement('a', { link: 'x' })]) await expect(save).rejects.toThrow('Lien refusé')
    expect(useAppStore.getState()).toMatchObject({ announcements: [saved], error: null })
  })

  it('ajoute l’annonce enregistrée une seule fois', async () => {
    useAppStore.setState({ announcements: [saved] })
    vi.spyOn(api.announcements, 'create').mockResolvedValue({ ...saved, title: 'À jour' })
    await useAppStore.getState().proposeAnnouncement(input)
    expect(useAppStore.getState().announcements).toEqual([{ ...saved, title: 'À jour' }])
  })
})

describe('chants', () => {
  const song = (id: string, title: string): Song => ({ id, title, author: '', key: '', ccli: '', link: '', sections: [], arrangements: [{ id: `${id}-1`, name: 'Principal', key: '', link: '', chart: '' }] })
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
    await expect(store.addSong({ ...songs[0], link: 'x' })).rejects.toThrow(refusal)
    await expect(store.updateSong('a', { link: 'x' })).rejects.toThrow(refusal)
    await expect(store.addArrangement('a', arrangement)).rejects.toThrow(refusal)
    await expect(store.updateArrangement('a', 'a-1', arrangement)).rejects.toThrow(refusal)
    expect(useAppStore.getState().songs).toEqual(songs)
  })

  it('un titre modifié reprend sa place, un chant déjà reçu n’est pas doublé', async () => {
    useAppStore.setState({ songs })
    vi.spyOn(api.songs, 'update').mockResolvedValue(song('a', 'Cascade inventée'))
    await useAppStore.getState().updateSong('a', { title: 'Cascade inventée' })
    vi.spyOn(api.songs, 'create').mockResolvedValue(song('b', 'Brise inventée'))
    await useAppStore.getState().addSong({ ...songs[1] })
    expect(useAppStore.getState().songs.map((s) => s.id)).toEqual(['b', 'a'])
  })
})
