import type { RequestCircuit, RequestDecision, RequestDepartment, RequestSettings, RequestStep, RequestSubmission } from '@rassemble/shared'
import { Transform, Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator'
import { trim } from '../common/requests'

const DEPARTMENTS_MAX = 64
const CIRCUITS_MAX = 100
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
}

export class RequestSettingsDto implements RequestSettings {
  @IsInt() @Min(0) @Max(2_147_483_646) revision: number
  @IsArray() @ArrayMaxSize(DEPARTMENTS_MAX) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => RequestDepartmentDto) departments: RequestDepartmentDto[]
  @IsArray() @ArrayMaxSize(CIRCUITS_MAX) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => RequestCircuitDto) circuits: RequestCircuitDto[]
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
