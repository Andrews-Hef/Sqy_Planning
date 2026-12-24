import type { Task } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMPTY } from '../../store/state'
import { useAppStore } from '../../store/useAppStore'
import { TasksPage } from './TasksPage'

vi.mock('./TaskFormModal', () => ({ TaskFormModal: () => <i>fenêtre</i> }))

const task = (id: string, patch: Partial<Task> = {}): Task => ({ id, title: id, details: '', createdAt: '2021-01-01T10:00:00.000Z', ...patch })
// What React reads when it renders to a string.
const initial = useAppStore.getInitialState()

afterEach(() => void Object.assign(initial, EMPTY, { history: {} }))

describe('fenêtre d’une tâche', () => {
  it('appartient à la page : une section qui se vide pendant la saisie ne la ferme pas', () => {
    Object.assign(initial, { history: { tasks: 'ready' }, tasks: [task('retard', { dueDate: '2021-01-02' }), task('sans date'), task('faite', { doneAt: '2021-01-03T10:00:00.000Z' })] })
    const html = renderToStaticMarkup(<MemoryRouter><TasksPage /></MemoryRouter>)
    expect(html).toContain('En retard (1)')
    expect(html).toContain('Faites (1)')
    expect(html.match(/fenêtre/g)).toHaveLength(1)
  })
})
