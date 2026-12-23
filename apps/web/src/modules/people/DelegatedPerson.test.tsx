import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { DelegatedPerson } from './DelegatedPerson'

it('fiche inconnue d’un délégué : même écran que les autres pages introuvables', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <DelegatedPerson />
    </MemoryRouter>,
  )
  expect(html).toMatch(/<h1[^>]*>Personne introuvable<\/h1>/)
  expect(html).toContain('Retour à l’annuaire')
  expect(html).not.toContain('<form')
})
