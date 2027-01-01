import { expect, it } from 'vitest'
import { fileError, sizeText } from './fileUtils'

it('taille lisible', () => {
  expect([0, 300, 50_000, 2_500_000, 15 * 1024 * 1024].map(sizeText)).toEqual(['1 Ko', '1 Ko', '49 Ko', '2,4 Mo', '15 Mo'])
})

it('refusé avant l’envoi : autre type, vide ou trop lourd', () => {
  expect(fileError({ name: 'Partition.PDF', size: 10 })).toBe('')
  expect(fileError({ name: 'voix.m4a', size: 15 * 1024 * 1024 })).toBe('')
  expect(fileError({ name: 'photo.jpg', size: 10 })).toContain('PDF, MP3 et M4A')
  expect(fileError({ name: 'a.pdf', size: 0 })).toContain('vide')
  expect(fileError({ name: 'a.mp3', size: 20 * 1024 * 1024 })).toContain('20 Mo')
})
