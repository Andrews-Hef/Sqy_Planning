import { createHash, randomBytes } from 'node:crypto'

export const MIN_PASSWORD_LENGTH = 8

/** Invitation links stay valid a week; reset links two days. */
export const INVITE_TTL_MS = 7 * 24 * 3600 * 1000
export const RESET_TTL_MS = 2 * 24 * 3600 * 1000

/** A random one-time token and the hash stored in the database (the token itself is never stored). */
export function newLinkToken() {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: hashToken(token) }
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
