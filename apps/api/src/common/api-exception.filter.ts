import { type ArgumentsHost, Catch, HttpException, HttpStatus, Logger, PayloadTooLargeException } from '@nestjs/common'
import { BaseExceptionFilter } from '@nestjs/core'
import { STATUS_CODES } from 'node:http'
import { logSafe } from './log-safe'

const MESSAGES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'Requête invalide : données illisibles.',
  [HttpStatus.UNAUTHORIZED]: 'Authentification requise.',
  [HttpStatus.FORBIDDEN]: 'Accès refusé.',
  [HttpStatus.NOT_FOUND]: 'Adresse introuvable.',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'Envoi trop volumineux.',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'Format de données non pris en charge.',
}

const frenchMessage = (status: number) => MESSAGES[status] ?? (status >= 500 ? 'Erreur interne. Réessayez dans quelques instants.' : 'Requête refusée.')

/** Raised by Nest or Express rather than by our code: its message is in English and technical. */
function isFromFramework(err: HttpException) {
  // Nest wraps Express errors (unreadable JSON, body too large…) and keeps the original as the cause.
  if (err.cause instanceof Error) return true
  // Same for a form with a file (multer), without the cause.
  if (err instanceof PayloadTooLargeException) return true
  return err.message === STATUS_CODES[err.getStatus()] || err.message === 'Forbidden resource' || /^Cannot [A-Z]+ \//.test(err.message)
}

/** Last resort for every error: same HTTP status, a French message, and the details only in the log. */
@Catch()
export class ApiExceptionFilter extends BaseExceptionFilter {
  private readonly log = new Logger(ApiExceptionFilter.name)

  override catch(err: unknown, host: ArgumentsHost) {
    if (err instanceof HttpException && !isFromFramework(err)) return super.catch(err, host)

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR
    if (err instanceof HttpException) status = err.getStatus()
    else {
      if (this.isHttpError(err)) status = err.statusCode
      this.log.error(logSafe(err))
    }
    super.catch(new HttpException({ statusCode: status, message: frenchMessage(status) }, status), host)
  }
}
