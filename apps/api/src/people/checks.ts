import { BadRequestException } from '@nestjs/common'
import { APP_TIME_ZONE } from '../calendar/rules'

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE }).format(new Date())
const dayOf = (d: string | Date) => (typeof d === 'string' ? d : d.toISOString()).slice(0, 10)

/**
 * What a fiche cannot hold; the web app checks the same while typing: personChecks.ts. As for the
 * e-mail, an old value sent back unchanged is accepted, so that the other fields can still be saved.
 */
export function checkFiche(sent: { birthdate?: string | null; phone?: string }, saved?: { birthdate: Date | null; phone: string }) {
  const { birthdate, phone } = sent
  if (birthdate && dayOf(birthdate) > today() && !(saved?.birthdate && dayOf(saved.birthdate) === dayOf(birthdate))) throw new BadRequestException('La date de naissance est dans le futur.')
  if (phone?.trim() && phone.trim() !== saved?.phone.trim() && !/\d/.test(phone)) throw new BadRequestException('Ce numéro de téléphone ne contient aucun chiffre.')
}
