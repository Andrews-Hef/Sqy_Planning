import { ValidateIf } from 'class-validator'
import type { ValidationMetadata } from 'class-validator/types/metadata/ValidationMetadata'

const isFilled = (_: object, value: unknown) => value !== undefined && value !== null

/**
 * Optional field that null erases (no leader, no date limit…): only for nullable columns.
 * With a plain @IsOptional(), null is refused by the global validation pipe.
 * PartialType copies the mark, so it holds in PATCH too.
 */
export const Clearable = () => ValidateIf(isFilled)

export const isClearable = (rule: ValidationMetadata) => rule.constraints?.[0] === isFilled
