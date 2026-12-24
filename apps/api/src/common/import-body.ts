import type { INestApplication } from '@nestjs/common'
import { json, type NextFunction, type Request, type Response } from 'express'

/**
 * A CSV import (1 MB, 1 000 rows) travels as base64 in JSON: above the default 100 KB limit.
 * Same for an import of up to 100 songs with their lyrics.
 */
export function acceptImports(app: INestApplication) {
  const importJson = json({ limit: '2mb' })
  // Wrapped: Nest skips its global JSON parser if it finds a middleware named "jsonParser".
  app.use(['/api/people/import', '/api/songs/import'], function importBodyParser(req: Request, res: Response, next: NextFunction) {
    importJson(req, res, next)
  })
}
