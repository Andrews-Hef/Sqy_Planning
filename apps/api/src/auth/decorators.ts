import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common'
import type { AuthUser, Permission, PersonalPermission, Role } from '@rassemble/shared'

export const IS_PUBLIC = 'isPublic'
/** Route reachable without a token. */
export const Public = () => SetMetadata(IS_PUBLIC, true)

export const ROLES = 'roles'
/** Restrict a route (or controller) to some roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles)

/** The authenticated user, set on the request by JwtAuthGuard. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user)

export const isAdmin = (user: AuthUser) => user.role === 'admin'

/** Only explicit exceptions to @Roles('admin') can be delegated. */
export const DELEGATIONS = 'delegatedPermissions'
export const Delegate = (...permissions: Permission[]) => SetMetadata(DELEGATIONS, permissions)
/** Given account by account, admins included: with their name on the screens. */
export const PERSONAL: Record<PersonalPermission, string> = { giving: 'Dons', pastoral: 'Suivi pastoral' }
export const isPersonal = (permission: Permission): permission is PersonalPermission => permission in PERSONAL
/** Being an admin gives every right but the personal ones. */
export const can = (user: AuthUser, permission: Permission) => (!isPersonal(permission) && isAdmin(user)) || !!user.permissions?.includes(permission)
