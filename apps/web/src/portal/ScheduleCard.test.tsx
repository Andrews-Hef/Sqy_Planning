import type { Assignment, Plan } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ScheduleCard } from './ScheduleCard'

beforeEach(() => void vi.useFakeTimers({ now: new Date('2027-01-01T12:00:00Z') }))
afterEach(() => void vi.useRealTimers())

it('les réponses de deux services se distinguent sans voir la carte', () => {
  const plan: Plan = { id: 'p', serviceTypeId: 't', title: 'Culte', date: '2027-01-03T09:30:00.000Z', moment: 'morning', items: [], assignments: [] }
  const assignment: Assignment = { id: 'a', personId: 'x', teamId: 'son', position: 'Son', status: 'pending' }
  const pending = renderToStaticMarkup(<ScheduleCard item={{ plan, assignment, teamName: 'Technique' }} />)
  expect(pending).toContain('aria-label="J’accepte : Culte, Dimanche 3 janvier"')
  expect(pending).toContain('aria-label="Je ne peux pas : Culte, Dimanche 3 janvier"')
  const confirmed = renderToStaticMarkup(<ScheduleCard item={{ plan, assignment: { ...assignment, status: 'confirmed' }, teamName: 'Technique' }} />)
  expect(confirmed.replace(/<[^>]+>/g, '')).toContain('Finalement, je ne suis plus disponible : Culte, Dimanche 3 janvier')
})
