import type { NewPrivateMessage } from '@rassemble/shared'
import { Transform } from 'class-transformer'
import { IsBoolean, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'
import { REASON_MAX, TEXT_MAX } from './rules'

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)

export class NewPrivateMessageDto implements NewPrivateMessage {
  @IsUUID() id: string
  /** In the body, so that no address ever says who writes to whom. */
  @IsString() @IsNotEmpty() @MaxLength(100) personId: string
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Écrivez un message.' }) @MaxLength(TEXT_MAX) text: string
}

export class PrivatePageDto {
  /** Id of the oldest message already read. */
  @IsOptional() @IsString() @MaxLength(100) before?: string
}

export class PrivateReadDto {
  /** Id of the latest message shown. */
  @IsString() @IsNotEmpty() @MaxLength(100) upTo: string
}

export class PrivateBlockDto {
  @IsBoolean() blocked: boolean
}

export class PrivateReportDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(REASON_MAX) reason?: string
}
