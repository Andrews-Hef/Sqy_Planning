import { ConflictException, HttpStatus } from '@nestjs/common'
import type { FormLossRefusal } from '@rassemble/shared'

/** Refused until the admin sends back the number of answers, or of follow-ups, they agree to lose; asked again if it has changed since. */
export function checkLoss(loss: number, confirmed: number | undefined, message: string) {
  if (loss > 0 && loss !== confirmed) throw new ConflictException({ statusCode: HttpStatus.CONFLICT, message, loss } satisfies FormLossRefusal & { statusCode: number })
}
