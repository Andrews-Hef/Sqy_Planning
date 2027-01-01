import type { Person } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../../lib/api'
import { EMPTY } from '../../../store/state'
import { useAppStore } from '../../../store/useAppStore'
import { NoteList } from './NoteList'

const person = (id: string, firstName: string) => ({ id, firstName, lastName: 'Exemple', status: 'membre' }) as Person
const note = (id: string, authorId?: string) => ({ id, personId: 'p1', text: `Texte ${id}`, authorId, createdAt: '2026-05-04T10:00:00.000Z' })

describe('notes de suivi pastoral', () => {
  // The server render reads the initial state of the store.
  beforeEach(() => {
    Object.assign(useAppStore.getInitialState(), EMPTY, { currentUserId: 'moi', people: [person('p1', 'Zoé'), person('p2', 'Marc')] })
    useAppStore.setState({ ...EMPTY })
  })

  it('seule sa propre note se modifie ; toutes se suppriment', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <NoteList notes={[note('a', 'moi'), note('b', 'p2'), note('c')]} named onEdit={() => {}} />
      </MemoryRouter>,
    )
    expect(html.match(/aria-label="Modifier la note/g)).toHaveLength(1)
    expect(html.match(/aria-label="Supprimer la note/g)).toHaveLength(3)
    expect(html).toContain('par vous')
    expect(html).toContain('par Marc Exemple')
    expect(html).toContain('par un compte retiré')
  })

  it('ne retire une note de l’écran qu’après l’accord de l’API', async () => {
    useAppStore.setState({ pastoralNotes: [note('a')] })
    const remove = vi.spyOn(api.pastoralNotes, 'remove').mockRejectedValueOnce(new Error('Panne')).mockResolvedValueOnce(undefined as never)
    await expect(useAppStore.getState().removePastoralNote('a')).rejects.toThrow('Panne')
    expect(useAppStore.getState().pastoralNotes).toHaveLength(1)
    await useAppStore.getState().removePastoralNote('a')
    expect(useAppStore.getState().pastoralNotes).toEqual([])
    remove.mockRestore()
  })
})
