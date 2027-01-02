import type { Account, PathwayFollowUp, Task } from '@rassemble/shared'
import { describe, expect, it } from 'vitest'
import { todayIn } from '../../lib/churchTime'
import { assigneeLossNotice, groupTasks, isLate, openTasks, personRemovalNotice, withoutFollowed, withoutTaskPerson } from './taskUtils'

const task = (id: string, patch: Partial<Task> = {}): Task => ({ id, title: id, details: '', createdAt: '2026-12-01T10:00:00.000Z', ...patch })
const account = (id: string, personId: string): Account => ({ id, personId, email: `${id}@exemple.fr`, role: 'admin', status: 'active' })
const ids = (tasks: Task[]) => tasks.map((t) => t.id)

describe('en retard', () => {
  it('à partir du lendemain de la date limite', () => {
    const t = task('t', { dueDate: '2026-12-22' })
    expect(isLate(t, '2026-12-21')).toBe(false)
    expect(isLate(t, '2026-12-22')).toBe(false)
    expect(isLate(t, '2026-12-23')).toBe(true)
  })

  it('jamais sans date, ni une fois faite', () => {
    expect(isLate(task('t'), '2026-12-22')).toBe(false)
    expect(isLate(task('t', { dueDate: '2026-01-01', doneAt: '2026-12-01T10:00:00.000Z' }), '2026-12-22')).toBe(false)
  })

  it('le jour est celui du fuseau de l’application, pas celui de l’appareil', () => {
    const now = new Date('2026-12-22T23:30:00Z')
    const t = task('t', { dueDate: '2026-12-22' })
    expect(todayIn('Europe/Paris', now)).toBe('2026-12-23')
    expect(isLate(t, todayIn('Europe/Paris', now))).toBe(true)
    expect(isLate(t, todayIn('America/Martinique', now))).toBe(false)
    // Summer time: two hours ahead of UTC.
    expect(todayIn('Europe/Paris', new Date('2026-07-01T22:00:00Z'))).toBe('2026-07-02')
  })
})

describe('classement', () => {
  const tasks = [
    task('sans-date-2', { createdAt: '2026-12-05T10:00:00.000Z' }),
    task('sans-date-1'),
    task('demain', { dueDate: '2026-12-23' }),
    task('aujourd’hui', { dueDate: '2026-12-22' }),
    task('hier', { dueDate: '2026-12-21' }),
    task('avant-hier', { dueDate: '2026-12-20' }),
    task('faite-1', { dueDate: '2026-12-01', doneAt: '2026-12-02T10:00:00.000Z' }),
    task('faite-2', { doneAt: '2026-12-03T10:00:00.000Z' }),
  ]

  it('chaque tâche dans un seul groupe, la plus urgente d’abord', () => {
    const g = groupTasks(tasks, '2026-12-22')
    expect(ids(g.late)).toEqual(['avant-hier', 'hier'])
    expect(ids(g.upcoming)).toEqual(['aujourd’hui', 'demain'])
    expect(ids(g.undated)).toEqual(['sans-date-1', 'sans-date-2'])
    expect(ids(g.done)).toEqual(['faite-2', 'faite-1'])
  })

  it('ce qui reste à faire, sans les tâches faites', () => {
    expect(ids(openTasks(tasks, '2026-12-22'))).toEqual(['avant-hier', 'hier', 'aujourd’hui', 'demain', 'sans-date-1', 'sans-date-2'])
  })
})

describe('fiche ou compte retiré', () => {
  const accounts = [account('u1', 'p1'), account('u2', 'p2')]
  const followUp = (id: string, personId: string, assigneeId?: string): PathwayFollowUp => ({ id, pathwayId: 'v', personId, assigneeId, stepId: 's', enteredAt: '2026-12-01T10:00:00.000Z', events: [] })
  const tasks = [task('sur-p1', { personId: 'p1', assigneeId: 'u2' }), task('à-p1', { personId: 'p2', assigneeId: 'u1' })]

  it('la tâche reste, sans le lien perdu', () => {
    expect(withoutTaskPerson(tasks, 'p1', accounts)).toEqual([
      { ...tasks[0], personId: undefined },
      { ...tasks[1], assigneeId: undefined },
    ])
  })

  it('les suivis d’une fiche supprimée partent avec elle ; ceux qui lui étaient confiés restent', () => {
    expect(withoutFollowed([followUp('de-p1', 'p1', 'u2'), followUp('à-p1', 'p2', 'u1')], 'p1', accounts)).toEqual([{ ...followUp('à-p1', 'p2'), assigneeId: undefined }])
  })

  it('le dit avant, seulement s’il y a des tâches', () => {
    expect(personRemovalNotice({ tasks, accounts, pathwayFollowUps: [] }, 'p1')).toBe(
      ' 1 tâche qui la concerne restera, sans lien vers sa fiche : relisez son texte. Son accès à l’application sera supprimé. 1 tâche confiée à cette personne restera, sans responsable.',
    )
    expect(assigneeLossNotice({ tasks: [...tasks, task('t', { assigneeId: 'u1' })], pathwayFollowUps: [] }, 'u1')).toBe(' 2 tâches confiées à cette personne resteront, sans responsable.')
    expect(personRemovalNotice({ tasks, accounts, pathwayFollowUps: [] }, 'p3')).toBe('')
    const over = { ...followUp('fini', 'p2', 'u1'), outcome: 'completed' as const }
    expect(personRemovalNotice({ tasks: [], accounts, pathwayFollowUps: [followUp('a', 'p1'), followUp('b', 'p2', 'u1'), over] }, 'p1')).toBe(
      ' Ses parcours et leur historique seront effacés. Son accès à l’application sera supprimé. 1 suivi de parcours confié à cette personne restera, sans responsable.',
    )
  })

  it('signale aussi les tâches terminées, même lorsqu’aucune tâche ouverte ne concerne la personne', () => {
    const doneAt = '2026-12-02T10:00:00.000Z'
    const done = [
      task('faite-sur-p1', { personId: 'p1', doneAt }),
      task('faite-par-u1', { assigneeId: 'u1', doneAt }),
    ]
    expect(personRemovalNotice({ tasks: done, accounts, pathwayFollowUps: [] }, 'p1')).toBe(
      ' 1 tâche qui la concerne restera, sans lien vers sa fiche : relisez son texte. Son accès à l’application sera supprimé. 1 tâche confiée à cette personne restera, sans responsable.',
    )
    expect(assigneeLossNotice({ tasks: done, pathwayFollowUps: [] }, 'u1')).toBe(' 1 tâche confiée à cette personne restera, sans responsable.')
  })
})
