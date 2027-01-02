import type { ExternalContent } from '@rassemble/shared'

/** What a key may open, in display order. */
export const CONTENTS: { id: ExternalContent; name: string }[] = [
  { id: 'events', name: 'Événements à venir' },
  { id: 'services', name: 'Cultes à venir' },
  { id: 'announcements', name: 'Annonces du site' },
]

/** Same limits as the API. */
export const KEYS_MAX = 20
export const NAME_MAX = 80

/** Where a tool reads this content. */
export const addressOf = (content: ExternalContent, origin: string) => `${origin}/api/external/${content}`
