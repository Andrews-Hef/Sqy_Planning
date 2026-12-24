import { BadRequestException } from '@nestjs/common'

/** The web app checks the same thing while typing: personEmail.ts. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const EMAIL_REFUSED = 'Adresse e-mail invalide (exemple : prenom.nom@exemple.fr).'

/** Address of a fiche, typed or read from a file. An empty one is another matter: a fiche may have none. */
export const isFicheEmail = (email: string) => EMAIL.test(email)

/**
 * A fiche may hold an old address that is not one: sent back unchanged it is accepted, so that the
 * other fields can still be saved. Undefined: not sent. Empty: the address is removed.
 */
export function checkNewEmail(email: string | undefined, saved = '') {
  if (email && email !== saved.trim() && !isFicheEmail(email)) throw new BadRequestException(EMAIL_REFUSED)
}
