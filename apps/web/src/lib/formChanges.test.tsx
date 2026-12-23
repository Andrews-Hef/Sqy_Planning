import type { Group, GroupLink, Household, Resource, Task } from '@rassemble/shared'
import type { FormEvent, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GroupFormModal } from '../modules/groups/GroupFormModal'
import { GroupLinkFormModal } from '../modules/groups/GroupLinkFormModal'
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
})
