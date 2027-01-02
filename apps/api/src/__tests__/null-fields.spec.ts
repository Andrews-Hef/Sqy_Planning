import type { BadRequestException, Type } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { getMetadataStorage, type ValidationError } from 'class-validator'
import { beforeAll, describe, expect, it } from 'vitest'
import { AppModule } from '../app.module'
import { CreateEventDto } from '../calendar/calendar.controller'
import { isClearable } from '../common/clearable'
import { createValidationPipe } from '../common/validation.pipe'
import { CreateServiceTypeDto } from '../services/setup.controller'
import { controllersOf } from './controllers'

const pipe = createValidationPipe()
// The pipe loads class-validator the first time it is used.
beforeAll(() => pipe.transform({}, { type: 'body', metatype: class Empty {} }))
/** What the global pipe finds wrong in a body. */
const check = (dto: Type, body: object) => (pipe as unknown as { validate: (dto: object) => Promise<ValidationError[]> }).validate(plainToInstance(dto, body))
/** The messages sent back, or undefined when the body is accepted. */
const refusal = (metatype: Type, body: object) =>
  pipe.transform(body, { type: 'body', metatype }).then(() => undefined, (err: BadRequestException) => (err.getResponse() as { message: string[] }).message)

const storage = getMetadataStorage()
const rulesOf = (dto: Type) => storage.getTargetValidationMetadatas(dto, '', false, false)
const paramsOf = (controller: Type) =>
  Object.getOwnPropertyNames(controller.prototype).flatMap((method): Type[] => Reflect.getMetadata('design:paramtypes', controller.prototype, method) ?? [])
/** Every DTO: those the routes receive, and those nested in them. PartialType and the like add parents of their own. */
const dtos = [...new Set([...controllersOf(AppModule).flatMap(paramsOf), ...(storage as unknown as { validationMetadatas: Map<Type, unknown> }).validationMetadatas.keys()])].filter(
  (dto) => dto && !/^(Partial|Omit|Pick)/.test(dto.name) && rulesOf(dto).length,
)
const fields = dtos.flatMap((dto) => [...new Set(rulesOf(dto).map((r) => r.propertyName))].map((field) => ({ dto, field, name: `${dto.name}.${field}` })))

/**
 * The only fields where null means « erase » (`registration`: closes the sign-ups).
 * Before adding one: is its column nullable, and does its service write null?
 */
const CLEARABLE = [
  'CreateAnnouncementDto.eventDate',
  'CreateAnnouncementDto.eventId',
  'CreateAnnouncementDto.eventTime',
  'CreateArrangementDto.tempo',
  'CreateAutomationDto.assigneeId',
  'CreateAutomationDto.days',
  'CreateDonationDto.personId',
  'CreateEventDto.description',
  'CreateEventDto.registration',
  'CreateEventRequestDto.roomId',
  'CreateFollowUpDto.assigneeId',
  'CreateFormDto.deadline',
  'CreateGroupDto.leaderId',
  'CreateHeadcountDto.adults',
  'CreateHeadcountDto.children',
  'CreateItemDto.arrangementId',
  'CreateItemDto.description',
  'CreateItemDto.leadName',
  'CreateItemDto.media',
  'CreateItemDto.needs',
  'CreateItemDto.personId',
  'CreateItemDto.posture',
  'CreateItemDto.role',
  'CreateItemDto.songId',
  'CreateItemDto.songKey',
  'CreateItemDto.technicalNotes',
  'CreatePersonDto.birthdate',
  'CreatePersonDto.gender',
  'CreatePersonDto.notes',
  'CreatePlanDto.series',
  'CreateResourceDto.capacity',
  'CreateSeriesDto.description',
  'CreateSeriesDto.registration',
  'CreateServiceTypeDto.defaultWeekday',
  'CreateTaskDto.assigneeId',
  'CreateTaskDto.dueDate',
  'CreateTaskDto.personId',
  'CreateTeamDto.leaderId',
  'CustomValueDto.previous',
  'CustomValueDto.value',
  'HeadcountValuesDto.adults',
  'HeadcountValuesDto.children',
  'ItemPartDto.description',
  'ItemPartDto.media',
  'ItemPartDto.needs',
  'ItemPartDto.technicalNotes',
  'LeadDto.leadName',
  'LeadDto.personId',
  'PlacementDto.slotId',
  'RegistrationSettingsDto.capacity',
  'RegistrationSettingsDto.deadline',
  'RoleLeadDto.leadName',
  'RoleLeadDto.personId',
  'ServicePreferenceDto.maxPerMonth',
  'UpdateAnnouncementDto.eventDate',
  'UpdateAnnouncementDto.eventId',
  'UpdateAnnouncementDto.eventTime',
  'UpdateArrangementDto.tempo',
  'UpdateAutomationDto.assigneeId',
  'UpdateAutomationDto.days',
  'UpdateDonationDto.personId',
  'UpdateEventDto.description',
  'UpdateEventDto.registration',
  'UpdateFollowUpDto.assigneeId',
  'UpdateFormDto.deadline',
  'UpdateGroupDto.leaderId',
  'UpdateHeadcountDto.adults',
  'UpdateHeadcountDto.children',
  'UpdateItemDto.arrangementId',
  'UpdateItemDto.description',
  'UpdateItemDto.leadName',
  'UpdateItemDto.media',
  'UpdateItemDto.needs',
  'UpdateItemDto.personId',
  'UpdateItemDto.posture',
  'UpdateItemDto.role',
  'UpdateItemDto.songId',
  'UpdateItemDto.songKey',
  'UpdateItemDto.technicalNotes',
  'UpdateItemPartDto.description',
  'UpdateItemPartDto.media',
  'UpdateItemPartDto.needs',
  'UpdateItemPartDto.technicalNotes',
  'UpdatePersonDto.birthdate',
  'UpdatePersonDto.gender',
  'UpdatePersonDto.notes',
  'UpdatePlanDto.series',
  'UpdateResourceDto.capacity',
  'UpdateServiceTypeDto.defaultWeekday',
  'UpdateTaskDto.assigneeId',
  'UpdateTaskDto.dueDate',
  'UpdateTaskDto.personId',
  'UpdateTeamDto.leaderId',
]

describe('null dans une requête', () => {
  it('trouve les vrais DTO', () => {
    expect(fields.length).toBeGreaterThan(150)
    expect(fields.map((f) => f.name)).toContain('UpdateSongDto.title')
  })

  it('n’efface que les champs de cette liste', () => {
    const marked = fields.filter(({ dto, field }) => rulesOf(dto).some((r) => r.propertyName === field && isClearable(r)))
    expect(marked.map((f) => f.name).sort()).toEqual(CLEARABLE)
  })

  it('est refusé pour tous les autres champs, dans tous les DTO', async () => {
    const accepted: string[] = []
    for (const { dto, field, name } of fields) if (!(await check(dto, { [field]: null })).some((e) => e.property === field)) accepted.push(name)
    expect(accepted.sort()).toEqual(CLEARABLE)
  })

  it('est aussi cherché dans les listes et les objets, avec un message en français', async () => {
    const type = { name: 'Culte', defaultTime: '10:00', template: [{ kind: 'item', title: 'Accueil', durationMin: 5 }, { kind: 'song', title: 'Chant', durationMin: 5, songId: null }] }
    expect(await refusal(CreateServiceTypeDto, type)).toEqual(['Étape du modèle 2 › Chant : champ obligatoire.'])
    const event = { title: 'Repas', category: 'communaute', start: '2027-01-01T10:00:00Z', durationMin: 60, checkInEnabled: false }
    const registration = { capacity: null, deadline: null, maxPerSignup: 1, question: '' }
    expect(await refusal(CreateEventDto, { ...event, registration })).toBeUndefined()
    expect(await refusal(CreateEventDto, { ...event, registration: { ...registration, question: null } })).toEqual(['Inscriptions › Question : champ obligatoire.'])
  })
})
