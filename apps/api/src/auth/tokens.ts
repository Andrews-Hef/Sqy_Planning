import { createHash, randomBytes } from 'node:crypto'
import { hashPassword } from './passwords'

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

/** Columns of an account whose password is replaced: sessions are signed out and a link not used yet stops working. */
export const passwordColumns = async (password: string) => ({
  passwordHash: await hashPassword(password),
  tokenVersion: { increment: 1 },
  inviteTokenHash: null,
  inviteExpiresAt: null,
})
