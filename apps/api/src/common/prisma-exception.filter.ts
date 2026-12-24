import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common'
import type { Response } from 'express'
import { Prisma } from '../generated/prisma/client'
import { ApiExceptionFilter } from './api-exception.filter'

// Two transactions blocked each other: the database cancelled this one, nothing was written.
const CONFLICT = { status: HttpStatus.CONFLICT, message: 'Ces données viennent d’être modifiées par quelqu’un d’autre. Réessayez.' }

const BUSY = { status: HttpStatus.SERVICE_UNAVAILABLE, message: 'Le serveur est très occupé. Réessayez dans quelques instants.' }

/** No connection was free in time: the transaction never started. Same code as one that lasted too long, only the text differs. */
export const isBusy = (err: Prisma.PrismaClientKnownRequestError) => err.code === 'P2028' && err.message.includes('Unable to start a transaction')

/** Database errors caused by the request (unknown id, duplicate…) become 4xx instead of 500. */
const KNOWN: Record<string, { status: number; message: string }> = {
  P2002: { status: HttpStatus.CONFLICT, message: 'Cet élément existe déjà.' },
  P2003: { status: HttpStatus.BAD_REQUEST, message: 'Référence invalide : un élément lié n’existe pas.' },
  P2025: { status: HttpStatus.NOT_FOUND, message: 'Élément introuvable.' },
  P2034: CONFLICT,
  // Same, when the wait lasted longer than a transaction may.
  P2028: CONFLICT,
}

/** The other errors only carry the PostgreSQL code: raw queries (locks), values that do not fit. */
function fromPostgres(err: Prisma.PrismaClientKnownRequestError) {
  const code = (err.meta as { driverAdapterError?: { cause?: { originalCode?: string } } } | undefined)?.driverAdapterError?.cause?.originalCode ?? ''
  if (code === '40P01' || code === '40001') return CONFLICT
  // 22: impossible value (a date in year 0…). 54: over a limit (an identifier too long for its index).
  if (code.startsWith('22') || code.startsWith('54')) return { status: HttpStatus.BAD_REQUEST, message: 'Une valeur envoyée ne peut pas être enregistrée : date impossible ou texte trop long.' }
  return undefined
}

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends ApiExceptionFilter {
  override catch(err: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const known = isBusy(err) ? BUSY : KNOWN[err.code] ?? fromPostgres(err)
    if (!known) return super.catch(err, host)
    host.switchToHttp().getResponse<Response>().status(known.status).json({ statusCode: known.status, message: known.message })
  }
}
