import type { AuthUser } from '@rassemble/shared'

/** Include effective rights so reopening the same account with new rights starts a new data gate. */
export const sessionKey = (user?: AuthUser) => JSON.stringify([user?.id, user?.role, [...new Set(user?.permissions)].sort(), user?.viewedBy])
