import type { Plan, PlanItem } from '@rassemble/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { noteServerDate, serverNow } from '../../lib/serverClock'
import { delayLabel, delayMs, elapsedLabel, liveMoments, liveStatus } from './live'
import { LiveView } from './LiveView'

const item = (id: string, durationMin: number, kind: PlanItem['kind'] = 'item'): PlanItem => ({ id, kind, title: id, durationMin })
const at = (time: string) => Date.parse(`2027-01-02T${time}Z`)
const live = (itemId: string, itemStartedAt: string) => ({ itemId, startedAt: '2027-01-02T09:00:00Z', itemStartedAt: `2027-01-02T${itemStartedAt}Z` })
const plan: Plan = {
  id: 'p',
  serviceTypeId: 't',
  title: 'Culte',
  date: '2027-01-02T09:00:00Z',
  moment: 'morning',
  items: [item('Accueil', 5), item('Louange', 0, 'header'), item('Chant', 10), item('Message', 30)],
  assignments: [],
}

describe('suivi en direct', () => {
  it('passe les titres, dans les deux sens', () => {
    const around = (id: string) => {
      const { previous, next } = liveMoments({ ...plan, live: live(id, '09:00:00') })
      return [previous?.id, next?.id]
    }
    expect(around('Accueil')).toEqual([undefined, 'Chant'])
    expect(around('Chant')).toEqual(['Accueil', 'Message'])
    expect(around('Message')).toEqual(['Chant', undefined])
    expect(liveMoments({ ...plan, live: live('supprimé', '09:00:00') })).toEqual({})
  })

  it('compte le retard du début du moment, puis son dépassement', () => {
    const running = { ...plan, live: live('Chant', '09:09:00') }
    expect(delayMs(running, at('09:10:00'))).toBe(4 * 60_000)
    expect(delayMs(running, at('09:21:00'))).toBe(6 * 60_000)
    expect(delayMs({ ...plan, live: live('Chant', '09:02:00') }, at('09:03:00'))).toBe(-3 * 60_000)
    expect(delayMs(plan, at('09:00:00'))).toBeUndefined()
  })

  it('écrit le retard, l’avance et le temps écoulé', () => {
    expect([0, 59_999, -59_999, 240_000, -125_000].map(delayLabel)).toEqual(['À l’heure', 'À l’heure', 'À l’heure', '4 min de retard', '2 min d’avance'])
    expect([-5, 0, 65_000, 3_725_000].map(elapsedLabel)).toEqual(['0:00', '0:00', '1:05', '1:02:05'])
  })

  it('n’est en direct que le jour du culte, à l’heure de l’église', () => {
    const running = { ...plan, live: live('Chant', '09:05:00') }
    expect(liveStatus(running, 'Europe/Paris', at('10:00:00'))).toBe('running')
    expect(liveStatus(plan, 'Europe/Paris', at('08:00:00'))).toBe('idle')
    expect(liveStatus({ ...plan, live: { ...running.live, endedAt: '2027-01-02T10:00:00Z' } }, 'Europe/Paris', at('10:01:00'))).toBe('ended')
    // 23:30 UTC is the next day in Paris.
    expect(liveStatus(running, 'Europe/Paris', at('23:30:00'))).toBe('otherDay')
  })

  it('corrige l’horloge du téléphone avec celle du serveur', () => {
    noteServerDate('Sat, 02 Jan 2027 09:10:00 GMT', at('09:00:00'))
    expect(serverNow(at('09:00:00'))).toBe(at('09:10:00') + 500)
    noteServerDate(null)
    noteServerDate('Sat, 02 Jan 2027 09:00:00 GMT', at('09:00:00') + 500)
    expect(serverNow(0)).toBe(0)
  })

  const view = (shown: Plan, canRun: boolean) =>
    renderToStaticMarkup(
      <LiveView plan={shown} now={at('09:10:00')} timeZone="Europe/Paris" peopleById={new Map()} canRun={canRun} busy={false} onStart={() => {}} onMove={() => {}} onStop={() => {}} />,
    )
  const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

  it('montre le moment en cours, le suivant et le retard', () => {
    const html = view({ ...plan, live: live('Chant', '09:09:00') }, false)
    expect(text(html)).toContain('4 min de retard En cours Chant 1:00 Durée prévue : 10 min Ensuite : Message')
    expect(html).toContain('aria-current="step"')
    expect(html).not.toContain('<button')
  })

  it('ne donne les boutons qu’à qui peut modifier le culte', () => {
    expect(text(view(plan, true))).toContain('Lancer le direct')
    expect(view(plan, false)).not.toContain('<button')
    expect(text(view({ ...plan, live: live('Message', '09:09:00') }, true))).toMatch(/Précédent +Terminer/)
    expect(text(view({ ...plan, live: { ...live('Chant', '09:09:00'), endedAt: '2027-01-02T09:09:30Z' } }, true))).toContain('Relancer')
  })
})
