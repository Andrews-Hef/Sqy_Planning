/** Codes remis aux parents à l'arrivée de leurs enfants. */
import { randomInt } from 'node:crypto'

/** Neither vowels, which could write a word, nor what looks alike on paper (0 O, 1 I L, 2 Z, 5 S, 8 B). */
const SIGNS = 'CDFGHJKMNPQRTVWX34679'
const LENGTH = 4

export const newCode = () => Array.from({ length: LENGTH }, () => SIGNS[randomInt(SIGNS.length)]).join('')

/** As it may be typed: lower case, with spaces or dashes. */
export const readCode = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, '')
