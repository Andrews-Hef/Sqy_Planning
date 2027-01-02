import { type INestApplication, PayloadTooLargeException } from '@nestjs/common'
import { json, type NextFunction, type Request, type Response } from 'express'

/** In one list or object: the lines of a file, at most 1 000. */
const MAX_ENTRIES = 1000
/** In the whole body. The largest import, 100 songs of 60 sections, has about 31 000. */
const MAX_TOTAL = 50_000

/** The time validation takes grows with the square of a list: 2 MB of tiny items would hold the whole API for several seconds. */
function hasTooMany(body: unknown): boolean {
  const left = [body]
  let total = 0
  for (let value = left.pop(); value !== undefined; value = left.pop()) {
    if (typeof value !== 'object' || value === null) continue
    const items: unknown[] = Object.values(value)
    total += items.length
    if (items.length > MAX_ENTRIES || total > MAX_TOTAL) return true
    left.push(...items)
  }
  return false
}

/**
 * A CSV import (1 MB, 1 000 rows) travels as base64 in JSON: above the default 100 KB limit.
 * Same for an import of up to 100 songs with their lyrics.
 */
export function acceptImports(app: INestApplication) {
  const importJson = json({ limit: '2mb' })
  // Wrapped: Nest skips its global JSON parser if it finds a middleware named "jsonParser".
  app.use(['/api/people/import', '/api/songs/import', '/api/events/import'], function importBodyParser(req: Request, res: Response, next: NextFunction) {
    importJson(req, res, (err?: unknown) => next(err ?? (hasTooMany(req.body) ? new PayloadTooLargeException() : undefined)))
  })
}
