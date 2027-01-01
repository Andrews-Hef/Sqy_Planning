/** Fichiers déposés sur un chant ou dans un groupe : ce qui est accepté, et qui les lit. */
import type { AuthUser, StoredFile } from '@rassemble/shared'
import { can, isAdmin } from '../auth/decorators'
import type { Prisma } from '../generated/prisma/client'
import { songsWhere } from '../services/rules'

export const MB = 1024 * 1024
/** Same as MAX_FILE_MB in the front. */
export const MAX_FILE_MB = 15
export const MAX_SONG_FILES = 10
export const MAX_GROUP_FILES = 20
/** All files together. They are in the database, so in each of the daily backups kept. */
export const MAX_TOTAL_MB = 1024

/** Read in the content: neither the name nor the type announced by the browser proves anything. Null: refused. */
export function fileType(bytes: Uint8Array): StoredFile['type'] | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (text(0, 5) === '%PDF-') return 'application/pdf'
  // MP3: an ID3 tag, or directly a frame of layer III.
  if (text(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe6) === 0xe2)) return 'audio/mpeg'
  // M4A, as phones record it. The other kinds of MP4 may be videos.
  if (text(4, 12) === 'ftypM4A ') return 'audio/mp4'
  return null
}

/** The files of the songs the user may load, and of their groups. Used for the list and for the content alike. */
export const filesWhere = (user: AuthUser, served: string[], now = new Date()): Prisma.StoredFileWhereInput =>
  isAdmin(user)
    ? {}
    : { OR: [can(user, 'songs') || can(user, 'planning') ? { songId: { not: null } } : { song: { is: songsWhere(user, served, now) } }, { group: { is: { members: { some: { personId: user.personId } } } } }] }
