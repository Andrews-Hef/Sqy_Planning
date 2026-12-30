import type { RequestCircuit, RequestCursor, RequestDecision, RequestDepartment, RequestSettingsItem, RequestSettingsUpdate, RequestStep, RequestSubmission } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator'
import { trim } from '../common/requests'
import { CIRCUITS_MAX, DEPARTMENTS_MAX } from './rules'

const RECIPIENTS_MAX = 20
const STEPS_MAX = 32
const QUESTIONS_MAX = 20
const ID_MAX = 100
const NAME_MAX = 100
const TEXT_MAX = 2000

const trimList = ({ value }: { value: unknown }) => Array.isArray(value) ? value.map((item) => trim({ value: item })) : value

class RequestDepartmentDto implements RequestDepartment {
  @IsString() @IsNotEmpty() @MaxLength(ID_MAX) id: string
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(NAME_MAX) name: string
  @IsArray() @ArrayMaxSize(RECIPIENTS_MAX) @ArrayUnique() @IsString({ each: true }) @IsNotEmpty({ each: true }) @MaxLength(ID_MAX, { each: true }) recipientIds: string[]
  @IsOptional() @IsInt() @Min(0) revision?: number
}

class RequestStepDto implements RequestStep {
  @IsString() @IsNotEmpty() @MaxLength(ID_MAX) departmentId: string
  @Transform(trimList) @IsArray() @ArrayMaxSize(QUESTIONS_MAX) @IsString({ each: true }) @IsNotEmpty({ each: true }) @MaxLength(200, { each: true }) questions: string[]
  @IsBoolean() optional: boolean
  @IsArray() @ArrayMaxSize(STEPS_MAX) @ArrayUnique() @IsString({ each: true }) @IsNotEmpty({ each: true }) @MaxLength(ID_MAX, { each: true }) requires: string[]
}

class RequestCircuitDto implements RequestCircuit {
  @IsString() @IsNotEmpty() @MaxLength(ID_MAX) id: string
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(NAME_MAX) name: string
  @Transform(trim) @IsString() @MaxLength(500) description: string
  @IsBoolean() enabled: boolean
  @IsArray() @ArrayMaxSize(STEPS_MAX) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => RequestStepDto) steps: RequestStepDto[]
  @IsOptional() @IsInt() @Min(0) revision?: number
}

class RequestSettingsItemDto implements RequestSettingsItem {
  @IsString() @IsNotEmpty() @MaxLength(ID_MAX) id: string
  @IsInt() @Min(0) revision: number
}

export class RequestSettingsDto implements RequestSettingsUpdate {
  @IsArray() @ArrayMaxSize(DEPARTMENTS_MAX) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => RequestDepartmentDto) departments: RequestDepartmentDto[]
  @IsArray() @ArrayMaxSize(CIRCUITS_MAX) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => RequestCircuitDto) circuits: RequestCircuitDto[]
  @IsArray() @ArrayMaxSize(DEPARTMENTS_MAX) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => RequestSettingsItemDto) removedDepartments: RequestSettingsItemDto[]
  @IsArray() @ArrayMaxSize(CIRCUITS_MAX) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => RequestSettingsItemDto) removedCircuits: RequestSettingsItemDto[]
}

class RequestSubmissionPartDto {
  @IsString() @IsNotEmpty() @MaxLength(ID_MAX) departmentId: string
  @Transform(trimList) @IsArray() @ArrayMaxSize(QUESTIONS_MAX) @IsString({ each: true }) @MaxLength(TEXT_MAX, { each: true }) answers: string[]
}

export class RequestSubmissionDto implements RequestSubmission {
  @IsUUID() id: string
  @IsInt() @Min(0) @Max(2_147_483_647) revision: number
  @IsString() @IsNotEmpty() @MaxLength(ID_MAX) circuitId: string
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) title: string
  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) eventDate?: string
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(STEPS_MAX) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => RequestSubmissionPartDto) parts: RequestSubmissionPartDto[]
}

export class RequestDecisionDto implements RequestDecision {
  @IsInt() @Min(0) @Max(2_147_483_646) revision: number
  @IsIn(['clarify', 'reply', 'accept', 'reject']) action: RequestDecision['action']
  @Transform(trim) @IsString() @MaxLength(TEXT_MAX) text: string
}

/** Finished requests, after the last one already read. */
export class PastRequestsDto implements Partial<RequestCursor> {
  /** As pageOf() wrote it: the database refuses a date without its time or its seconds. */
  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/) at?: string
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(ID_MAX) id?: string
}

/** With `week` (its Monday): only what was accepted for one of its days. */
export class PastInboxDto extends PastRequestsDto {
  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) week?: string
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(ID_MAX) departmentId?: string
}
