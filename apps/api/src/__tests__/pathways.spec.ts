import 'reflect-metadata'
import type { PathwayStep } from '@rassemble/shared'
import type { ArgumentMetadata, Type } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { createValidationPipe } from '../common/validation.pipe'
import { CreateFollowUpDto, EndFollowUpDto, MoveFollowUpDto } from '../pathways/follow-ups.controller'
import { CreatePathwayDto, RemovePathwayDto, UpdatePathwayDto } from '../pathways/pathways.controller'
import { isOutdated, occupiedRefusal, removalRefusal, stepsRefusal } from '../pathways/rules'

const A = 'a0000000-0000-4000-8000-000000000001'
const B = 'a0000000-0000-4000-8000-000000000002'
const step = (id: string, name = id): PathwayStep => ({ id, name })
const steps = [step(A, 'Contact'), step(B, 'Repas')]

describe('parcours : étapes', () => {
  it('refuse deux étapes du même nom, sans tenir compte de la casse, ou du même id', () => {
    expect(stepsRefusal(steps)).toBeNull()
    expect(stepsRefusal([{ name: 'Contact' }, { name: 'contact' }])).toMatch('deux fois')
    expect(stepsRefusal([{ id: A, name: 'Un' }, { id: A, name: 'Deux' }])).toMatch('doublon')
  })

  it('reconnaît un écran qui n’était pas à jour : une étape disparaîtrait sans que personne l’ait dit', () => {
    expect(isOutdated(steps, [{ id: A }], [])).toBe(true)
    expect(isOutdated(steps, [{ id: A }], [{ stepId: B }])).toBe(false)
    expect(isOutdated(steps, [{ id: B }, { id: A }, {}], [])).toBe(false)
  })

  it('refuse de retirer une étape occupée, avec le nombre de personnes, sauf si l’on dit où elles vont', () => {
    const uses = new Map([[B, 2]])
    expect(removalRefusal(steps, [{ id: A }], [{ stepId: B }], uses)).toMatch('« Repas » (2 personnes)')
    expect(removalRefusal(steps, [{ id: A }], [{ stepId: B }], new Map([[B, 1]]))).toMatch('(1 personne)')
    expect(removalRefusal(steps, [{ id: A }], [{ stepId: B, toStepId: A }], uses)).toBeNull()
    expect(removalRefusal(steps, [{ id: A }], [{ stepId: B }], new Map())).toBeNull()
  })

  it('refuse une destination qui disparaît aussi, et une étape à la fois gardée et retirée', () => {
    expect(removalRefusal(steps, [{ id: A }], [{ stepId: B, toStepId: B }], new Map([[B, 1]]))).toMatch('qui reste')
    expect(removalRefusal(steps, steps, [{ stepId: B }], new Map())).toMatch('à la fois')
  })

  it('accorde le refus de supprimer un parcours suivi', () => {
    expect(occupiedRefusal(1)).toMatch(/^1 personne suit .*son suivi/)
    expect(occupiedRefusal(3)).toMatch(/^3 personnes suivent .*leur suivi/)
  })
})

describe('parcours : demandes', () => {
  const pipe = createValidationPipe()
  const accepted = (metatype: Type, value: unknown, type: ArgumentMetadata['type'] = 'body') =>
    pipe.transform(value, { type, metatype }).then(
      () => true,
      () => false,
    )

  it.each<[string, Type, unknown, boolean]>([
    ['parcours complet', CreatePathwayDto, { name: 'Accueil', steps: [{ name: 'Contact', days: 7 }, { name: 'Repas' }] }, true],
    ['sans étape', CreatePathwayDto, { name: 'Accueil', steps: [] }, false],
    ['nom vide', CreatePathwayDto, { name: '  ', steps: [{ name: 'Contact' }] }, false],
    ['étape sans nom', CreatePathwayDto, { name: 'Accueil', steps: [{ name: ' ' }] }, false],
    ['20 étapes', CreatePathwayDto, { name: 'Accueil', steps: Array.from({ length: 20 }, (_, i) => ({ name: `Étape ${i}` })) }, true],
    ['21 étapes', CreatePathwayDto, { name: 'Accueil', steps: Array.from({ length: 21 }, (_, i) => ({ name: `Étape ${i}` })) }, false],
    ['délai nul', CreatePathwayDto, { name: 'Accueil', steps: [{ name: 'Contact', days: 0 }] }, false],
    ['délai à virgule', CreatePathwayDto, { name: 'Accueil', steps: [{ name: 'Contact', days: 1.5 }] }, false],
    ['deux destinations pour une étape', UpdatePathwayDto, { steps: [{ id: A, name: 'Contact' }], removedSteps: [{ stepId: B }, { stepId: B, toStepId: A }] }, false],
    ['nom seul', UpdatePathwayDto, { name: 'Accueil' }, true],
    ['placement', CreateFollowUpDto, { personId: 'p1', assigneeId: null }, true],
    ['texte libre', CreateFollowUpDto, { personId: 'p1', note: 'Texte' }, false],
    ['déplacement sans étape de départ', MoveFollowUpDto, { stepId: A }, false],
    ['fin inconnue', EndFollowUpDto, { outcome: 'entered' }, false],
  ])('%s', async (_, dto, value, expected) => {
    expect(await accepted(dto, value)).toBe(expected)
  })

  it('le nombre confirmé vient de l’adresse', async () => {
    expect(await accepted(RemovePathwayDto, { confirmedLoss: '2' }, 'query')).toBe(true)
    expect(await accepted(RemovePathwayDto, { confirmedLoss: 'x' }, 'query')).toBe(false)
  })
})
