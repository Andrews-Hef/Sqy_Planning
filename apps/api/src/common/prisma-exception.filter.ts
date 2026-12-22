import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common'
import type { Response } from 'express'
import { Prisma } from '../generated/prisma/client'
import { ApiExceptionFilter } from './api-exception.filter'

/** Database errors caused by the request (unknown id, duplicate…) become 4xx instead of 500. */
const KNOWN: Record<string, { status: number; message: string }> = {
  P2002: { status: HttpStatus.CONFLICT, message: 'Cet élément existe déjà.' },
  P2003: { status: HttpStatus.BAD_REQUEST, message: 'Référence invalide : un élément lié n’existe pas.' },
  P2025: { status: HttpStatus.NOT_FOUND, message: 'Élément introuvable.' },
  // Two transactions blocked each other: the database cancelled this one, nothing was written.
  P2034: { status: HttpStatus.CONFLICT, message: 'Ces données viennent d’être modifiées par quelqu’un d’autre. Réessayez.' },
}

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends ApiExceptionFilter {
  override catch(err: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const known = KNOWN[err.code]
    if (!known) return super.catch(err, host)
    host.switchToHttp().getResponse<Response>().status(known.status).json({ statusCode: known.status, message: known.message })
  }
}
