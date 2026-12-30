import { ConflictException, HttpStatus } from '@nestjs/common'
import type { FormLossRefusal } from '@rassemble/shared'
import { Type } from 'class-transformer'
import { IsInt, IsOptional, Min } from 'class-validator'

/** Query of a deletion that checkLoss may refuse. */
export class ConfirmedLossDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) confirmedLoss?: number
}

/** Refused until the admin sends back the number of answers, follow-ups, assignments… they agree to lose; asked again if it has changed since. */
export function checkLoss(loss: number, confirmed: number | undefined, message: string) {
  if (loss > 0 && loss !== confirmed) throw new ConflictException({ statusCode: HttpStatus.CONFLICT, message, loss } satisfies FormLossRefusal & { statusCode: number })
}
