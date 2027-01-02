/**
 * « Voir comme » : un super-administrateur regarde l'application avec les droits d'une autre personne, sans rien pouvoir écrire.
 * Le jeton est créé par accounts/view-as.controller.ts et appliqué par JwtAuthGuard.
 */
import { ForbiddenException, SetMetadata, UnauthorizedException } from '@nestjs/common'
import type { AuthUser } from '@rassemble/shared'
import { toAuthUser, type SessionUser } from './session'

export const VIEW_AS_MS = 30 * 60_000

/**
 * Content of its token. Without `sub` nor `ver`, on purpose: whatever expects a session of the person
 * (a refresh, the realtime connection) finds none in it.
 */
export interface ViewAsPayload {
  viewed: string
  viewedVer: number
  by: string
  byVer: number
}

export const isViewAs = (payload: object): payload is ViewAsPayload => 'viewed' in payload

export const VISIBLE_AS = 'visibleAs'
/**
 * A GET that answers in this mode. Without it, a route is refused. Only for a read without any side effect (not even
 * a line in the journal), that gives nothing a super-admin could not already read with their own account.
 */
export const VisibleAs = () => SetMetadata(VISIBLE_AS, true)

const READ_ONLY = 'Lecture seule : vous voyez l’application comme une autre personne. Rien n’a été enregistré.'
const MASKED = 'Masqué dans ce mode : vous voyez l’application comme une autre personne.'

/** HEAD runs the same handler as GET. */
export function checkViewAs(method: string, visible: boolean | undefined) {
  if (method !== 'GET' && method !== 'HEAD') throw new ForbiddenException(READ_ONLY)
  if (!visible) throw new ForbiddenException(MASKED)
}

/**
 * The person seen, with their rights as they are now. Over as soon as either account changes. The personal rights
 * (gifts, pastoral notes) were given to them alone: they never pass to someone else.
 */
export function viewedUser({ viewedVer, byVer }: ViewAsPayload, viewed: SessionUser | null, by: SessionUser | null): AuthUser {
  const valid = viewed?.tokenVersion === viewedVer && viewed.role === 'member' && by?.tokenVersion === byVer && by.role === 'admin'
  if (!valid) throw new UnauthorizedException('Vous ne voyez plus l’application comme cette personne.')
  return { ...toAuthUser({ ...viewed, seesDonations: false, seesPastoral: false }), viewedBy: by.id }
}
