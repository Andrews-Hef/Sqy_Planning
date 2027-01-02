/** Demandes de compte : ce que l'API en montre, et ce qui doit être encore vrai au moment de décider. */
import type { AccountRequest, AccountRequestSeen, AccountRequestSettings } from '@rassemble/shared'
import type * as db from '../generated/prisma/client'

/** Waiting for an answer, all together: anyone can send one. */
export const MAX_WAITING = 200
export const MESSAGE_MAX = 500

/** Field by field: the hash of the password stays in the database. */
export const toAccountRequest = (r: Omit<db.AccountRequest, 'passwordHash'>): AccountRequest => ({
  id: r.id,
  firstName: r.firstName,
  lastName: r.lastName,
  email: r.email,
  phone: r.phone,
  message: r.message,
  createdAt: r.createdAt.toISOString(),
})

/** No row (deleted by hand): closed. */
export const toAccountRequestSettings = (o?: Pick<db.Organization, 'acceptsAccountRequests'> | null): AccountRequestSettings => ({ enabled: o?.acceptsAccountRequests ?? false })

type Identity = Pick<db.Person, 'firstName' | 'lastName' | 'email' | 'phone'>
const identity = ({ firstName, lastName, email, phone }: Identity): Identity => ({ firstName, lastName, email, phone })

/** What the admin had in front of them, as it is now: compared with `previous`. */
export const seen = (request: Omit<db.AccountRequest, 'passwordHash'>, person?: Identity | null): AccountRequestSeen => ({
  ...identity(request),
  message: request.message,
  ...(person && { person: identity(person) }),
})
