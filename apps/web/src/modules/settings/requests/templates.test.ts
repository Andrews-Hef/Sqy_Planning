import { expect, it } from 'vitest'
import { settingsProblem } from './requestSettingsRules'
import { requestTemplates } from './templates'

it('propose des modèles modifiables sans accès ni envoi implicite', () => {
  const settings = requestTemplates()
  const { departments, circuits } = settings
  expect(settingsProblem({ ...settings, revision: 0 })).toBeUndefined()
  expect(departments).toHaveLength(23)
  expect(departments.every((d) => !d.recipientIds.length)).toBe(true)
  expect(circuits.every((c) => !c.enabled)).toBe(true)
  expect(circuits.filter((c) => c.steps.length === 1).map((c) => c.steps[0].departmentId)).toEqual(departments.map((d) => d.id))
  const previous = new Set(departments.map((d) => d.id))
  expect(requestTemplates().departments.some((d) => previous.has(d.id))).toBe(false)
})

it('conditionne seulement l’accord de communication à la salle dans le modèle de rencontre', () => {
  const { departments, circuits } = requestTemplates()
  const id = (name: string) => departments.find((d) => d.name === name)!.id
  const steps = circuits.find((c) => c.name === 'Organiser une rencontre')!.steps
  expect(steps.filter((s) => !s.optional).map((s) => s.departmentId)).toEqual([id('Diaconat')])
  expect(steps.filter((s) => s.requires.length)).toMatchObject([{ departmentId: id('Communication'), requires: [id('Diaconat')] }])
})
