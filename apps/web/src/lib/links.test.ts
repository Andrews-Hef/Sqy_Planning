import { describe, expect, it } from 'vitest'
import { linkError, moveItem } from './links'

describe('linkError', () => {
  it('accepte une adresse https avec un nom, et une ligne vide', () => {
    expect(linkError({ label: 'Site', url: 'https://exemple.fr/a?b=1' }, true)).toBeUndefined()
    expect(linkError({ label: '', url: '' }, true)).toBeUndefined()
  })

  it('refuse les autres adresses et un nom manquant', () => {
    for (const url of ['', 'http://exemple.fr', 'javascript:alert(1)', 'exemple.fr', 'https://exemple.fr@autre.fr']) expect(linkError({ label: 'x', url }, true), url).toMatch('https://')
    expect(linkError({ label: ' ', url: 'https://exemple.fr' }, true)).toMatch('nom')
  })

  it('accepte http:// si on ne demande pas https', () => {
    for (const url of ['http://exemple.fr', 'https://exemple.fr/a']) expect(linkError({ label: 'x', url }, false), url).toBeUndefined()
    for (const url of ['', 'javascript:alert(1)', 'exemple.fr', 'http://exemple.fr@autre.fr', 'ftp://exemple.fr']) expect(linkError({ label: 'x', url }, false), url).toMatch('http:// ou https://')
  })
})

describe('moveItem', () => {
  it('monte ou descend un élément sans modifier la liste d’origine', () => {
    const items = ['a', 'b', 'c']
    expect(moveItem(items, 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveItem(items, 1, 1)).toEqual(['a', 'c', 'b'])
    expect(items).toEqual(['a', 'b', 'c'])
  })
})
