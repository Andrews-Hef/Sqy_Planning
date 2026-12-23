import type { Task } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TaskList } from './TaskList'
import { groupTasks } from './taskUtils'

const today = '2026-12-22'
const task = (id: string, patch: Partial<Task> = {}): Task => ({ id, title: id, details: '', createdAt: '2021-01-01T10:00:00.000Z', ...patch })

describe('historique des tâches', () => {
  it('limite les lignes faites au premier lot, même après plusieurs années, sans masquer les tâches à faire', () => {
    const open = Array.from({ length: 15 }, (_, i) => task(`à-faire-${i}`))
    const old = Array.from({ length: 400 }, (_, i) =>
      task(`historique-${i}`, { doneAt: new Date(Date.UTC(2021, 0, i * 5 + 1)).toISOString() }),
    )
    const { done } = groupTasks(old, today)
    const html = renderToStaticMarkup(<TaskList tasks={open} doneTasks={done} today={today} onEdit={() => {}} />)

    expect(html.match(/<li\b/g)).toHaveLength(25)
    expect(html).toContain('10 sur 400 tâches faites')
    expect(html).toContain('Afficher 10 tâches de plus')
    expect(html).toContain('Modifier « à-faire-14 »')
    expect(html).toContain('Modifier « historique-399 »')
    expect(html).toContain('Supprimer « historique-390 »')
    expect(html).not.toContain('historique-389')
    expect(html).not.toContain('Réduire la liste')
  })

  it('annonce exactement le nombre restant quand il y a moins d’un lot à ajouter', () => {
    const done = Array.from({ length: 11 }, (_, i) => task(`faite-${i}`, { doneAt: '2026-01-01T10:00:00.000Z' }))
    const html = renderToStaticMarkup(<TaskList tasks={[]} doneTasks={done} today={today} onEdit={() => {}} />)
    expect(html).toContain('10 sur 11 tâches faites')
    expect(html).toContain('Afficher 1 tâche de plus')
    expect(html.match(/<li\b/g)).toHaveLength(10)
  })

  it('sans historique ou avec une liste courte, aucune commande de pagination inutile', () => {
    const open = renderToStaticMarkup(<TaskList tasks={[task('ouverte')]} today={today} onEdit={() => {}} />)
    const done = renderToStaticMarkup(<TaskList tasks={[]} doneTasks={[task('faite', { doneAt: '2026-01-01T10:00:00.000Z' })]} today={today} onEdit={() => {}} />)
    expect(open).not.toContain('tâche faite')
    expect(done).toContain('1 sur 1 tâche faite')
    expect(done).not.toContain('Afficher')
    expect(done).not.toContain('Réduire')
  })
})
