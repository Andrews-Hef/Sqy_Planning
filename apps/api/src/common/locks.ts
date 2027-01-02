/**
 * Verrous des écritures, et l'ordre dans lequel les prendre. Tout est ici : à lire avant d'en ajouter un.
 *
 * Two transactions that need the same two locks must take them in the same order; otherwise each
 * waits for the other, and the database cancels one of them (answered with a 409). A transaction may
 * skip steps, never go back up. Several locks of the same step are taken sorted by id.
 *
 *  Before all of them, the id of what is being created: createOnce (once.ts).
 *  Before accounts in department requests only: settings, then the author's requests (when sending one), then accounts, then the request.
 *  0. who is an admin: lockAdmins, then delegated roles: lockAccessRoles
 *  1. custom fields: holdFields (writing values), lockFields (changing the fields)
 *     then the choices of a dropdown list: holdChoices (an import, a saved list), lockChoices (changing the list)
 *     then, for an import of fiches, its own lock (import.controller.ts): it writes nothing but new fiches
 *  2. bookings of rooms and equipment: lockBookings
 *  3. sign-ups of an event: lockEvent
 *  4. a plan's volunteers, then each volunteer: lockSchedule
 *     then which teams serve on which types: lockServing, before the row of the team or of the type
 *  5. rows, a parent before its children:
 *     a request for an account, households, groups, accounts (including lockRoleAccounts), teams, events, plans, meetings, tasks, forms, pathways,
 *     follow-ups of a pathway, pastoral notes, private conversations, order-of-service items, assignments
 *  6. fiches, last: holdPeople, or the foreign key of whatever is attached to a fiche
 *     then only, to rewrite the preferences of a fiche: holdTypes
 *  7. one choice of a dropdown list: the foreign key of the fiche, event, type of service or group that takes it. To remove it,
 *     holdUses (list-choices/choices.ts) first holds these rows, then the saved lists that name it
 *
 * Writing a row that points to a fiche locks the row, then the fiche. That is why a merge or a
 * deletion, which holds the fiches, first takes everything that already points to them: lockPeople.
 *
 * One song (arrangements.controller.ts, songs.controller.ts) comes after the plans that play it when a deletion rewrites
 * them (lockPlansOf), and before their items.
 *
 * Taken alone, hence outside this order: one type of
 * service (setup.controller.ts), one room or equipment (resources.controller.ts), one headcount, one
 * list of fiches, one position open to sign-ups, the church's information, the public page, the proposals of one person (event-requests.controller.ts),
 * the import of songs, the sending of a request for an account, the access keys for other tools.
 * One announcement comes after the event it is about (announcements.controller.ts), as when that event moves.
 * One gift comes after the fiche it is given to (giving.controller.ts), as when a fiche is deleted.
 */
import type { ChoiceList } from '@rassemble/shared'
import { Prisma } from '../generated/prisma/client'

type Tx = Prisma.TransactionClient
type Row = { id: string }

/** Named lock, held until the end of the transaction. */
const hold = (tx: Tx, key: string) => tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${key}))) AS l`

/** Before an admin loses their access: two admins removing each other would otherwise leave none. */
export const lockAdmins = (tx: Tx) => hold(tx, 'admins')

/** Taken before defining, assigning or removing delegated roles, including a change of base role. */
export const lockAccessRoles = (tx: Tx) => hold(tx, 'access-roles')

/** Before reading an account's current rights and changing them. */
export const lockAccount = (tx: Tx, id: string) => tx.$queryRaw<Row[]>`SELECT "id" FROM "users" WHERE "id" = ${id} FOR UPDATE`

/** Before invalidating the sessions of everyone holding a changed role, in the same order as lockPeople. */
export const lockRoleAccounts = (tx: Tx, id: string) => tx.$queryRaw<Row[]>`SELECT "id" FROM "users" WHERE "id" IN (SELECT "B" FROM "_AccessRoleToUser" WHERE "A" = ${id}) ORDER BY "id" FOR UPDATE`

/**
 * Before one of these people writes to the other: until the end both accounts stay as they are, and two messages sent
 * together by one person are counted in turn. Returns the fiches that do have an account.
 */
export const lockAccountsOf = (tx: Tx, personIds: string[]) => tx.$queryRaw<{ personId: string }[]>`SELECT "personId" FROM "users" WHERE "personId" = ANY(${personIds}) ORDER BY "id" FOR NO KEY UPDATE`

/** One private conversation, before anything in it is read to be changed: a message, a block, what was read, a report. */
export const lockPrivateConversation = (tx: Tx, id: string) => tx.$queryRaw<Row[]>`SELECT "id" FROM "private_conversations" WHERE "id" = ${id} FOR UPDATE`

/** Serializes the requests for an account: their number is limited. */
export const lockAccountRequests = (tx: Tx) => hold(tx, 'account-requests')

/** Serializes the creation of access keys: their number is limited. */
export const lockApiKeys = (tx: Tx) => hold(tx, 'api-keys')

/** Before deciding on a request for an account: two admins cannot both do it. False when it has been decided already. */
export async function lockAccountRequest(tx: Tx, id: string) {
  return (await tx.$queryRaw<Row[]>`SELECT "id" FROM "account_requests" WHERE "id" = ${id} FOR UPDATE`).length > 0
}

const FIELDS = 'custom-fields'

/** Held to change the fields: one change at a time, and no value being written. */
export const lockFields = (tx: Tx) => hold(tx, FIELDS)

/** Held to write values: the fields stay as they are. */
export const holdFields = (tx: Tx) => tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock_shared(hashtext(${FIELDS}))) AS l`

const choicesKey = (list: ChoiceList) => `choices:${list}`

/** Held to change one dropdown list: one change at a time. */
export const lockChoices = (tx: Tx, list: ChoiceList) => hold(tx, choicesKey(list))

/** Held to rely on a whole list (names read in a file, a status named by a saved list): none is removed meanwhile. */
export const holdChoices = (tx: Tx, list: ChoiceList) => tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock_shared(hashtext(${choicesKey(list)}))) AS l`

/** Two simultaneous requests cannot both take the last room. */
export const lockBookings = (tx: Tx) => hold(tx, 'resource-bookings')

/** Two children arriving together cannot get the same code, unless they are of one family. */
export const lockChildCodes = (tx: Tx, eventId: string) => hold(tx, `children:${eventId}`)

/** Two files sent together cannot both take the last place. */
export const lockFiles = (tx: Tx) => hold(tx, 'files')

/** Serializes sign-ups of one event, so two people cannot both take the last seat. */
export const lockEvent = (tx: Tx, eventId: string) => hold(tx, `registrations:${eventId}`)

/**
 * Taken by every write of an assignment, before reading what it relies on. The plan's lock keeps two
 * people from taking the same last seat; a person's keeps them from being scheduled twice at the
 * same time on two plans, or from being merged meanwhile.
 */
export async function lockSchedule(tx: Tx, planId: string, personIds: string[]) {
  await hold(tx, `plan:${planId}`)
  await lockVolunteers(tx, personIds)
}

async function lockVolunteers(tx: Tx, personIds: string[]) {
  for (const id of [...personIds].sort()) await hold(tx, `service:${id}`)
}

/**
 * Every change of members takes it first: otherwise two members removed at the same time would each
 * see the other one, and leave the household empty. False when it does not exist.
 */
export async function lockHousehold(tx: Tx, id: string) {
  return (await tx.$queryRaw<Row[]>`SELECT "id" FROM "households" WHERE "id" = ${id} FOR UPDATE`).length > 0
}

/** Taken before the order of service is read and renumbered. False when the plan does not exist. */
export async function lockPlan(tx: Tx, id: string) {
  return (await tx.$queryRaw<Row[]>`SELECT "id" FROM "plans" WHERE "id" = ${id} FOR NO KEY UPDATE`).length > 0
}

/** Before a song or one of its arrangements is deleted: the database then rewrites every item that plays it. */
export const lockPlansOf = (tx: Tx, songId: string) =>
  tx.$queryRaw`SELECT "id" FROM "plans" WHERE "id" IN (SELECT "planId" FROM "plan_items" WHERE "songId" = ${songId}) ORDER BY "id" FOR NO KEY UPDATE`

/** Taken by every write that relies on the steps of a pathway, or changes them. False when it does not exist. */
export async function lockPathway(tx: Tx, id: string) {
  return (await tx.$queryRaw<Row[]>`SELECT "id" FROM "pathways" WHERE "id" = ${id} FOR NO KEY UPDATE`).length > 0
}

/** One follow-up, once its pathway is held. False when it was deleted meanwhile. */
export async function lockFollowUp(tx: Tx, id: string) {
  return (await tx.$queryRaw<Row[]>`SELECT "id" FROM "pathway_follow_ups" WHERE "id" = ${id} FOR UPDATE`).length > 0
}

/** Before a step or the pathway is deleted: the database then rewrites or deletes follow-ups in an order of its own. */
export const lockFollowUpsOf = (tx: Tx, pathwayId: string) => tx.$queryRaw`SELECT "id" FROM "pathway_follow_ups" WHERE "pathwayId" = ${pathwayId} ORDER BY "id" FOR UPDATE`

/** Holds an account and everything given to it, before it is left without anyone in charge. */
export async function lockAssigned(tx: Tx, accountId: string) {
  await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${accountId} FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "tasks" WHERE "assigneeId" = ${accountId} ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "automations" WHERE "assigneeId" = ${accountId} ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "pathway_follow_ups" WHERE "assigneeId" = ${accountId} ORDER BY "id" FOR UPDATE`
}

/**
 * Held to answer a form: until the end, it stays open and its questions stay the same. People may
 * answer together. False when it does not exist.
 */
export async function holdForm(tx: Tx, id: string) {
  return (await tx.$queryRaw<Row[]>`SELECT "id" FROM "forms" WHERE "id" = ${id} FOR SHARE`).length > 0
}

/** Held to change, open, close or delete a form: no answer is being written. False when it does not exist. */
export async function lockForm(tx: Tx, id: string) {
  return (await tx.$queryRaw<Row[]>`SELECT "id" FROM "forms" WHERE "id" = ${id} FOR UPDATE`).length > 0
}

/** Which teams serve on which types is changed from both sides, a team or a type: neither row alone protects it. */
export const lockServing = (tx: Tx) => hold(tx, 'teams-of-types')

/**
 * Before rewriting which types a volunteer prefers. Deleting a type also deletes these links: without this, each
 * could hold a link or a type that the other one waits for. Nothing waits for a fiche once it holds a type this way.
 */
export const holdTypes = (tx: Tx) => tx.$queryRaw`SELECT "id" FROM "service_types" ORDER BY "id" FOR KEY SHARE`

/** Before the types of service are put in another order. After lockServing. */
export const lockTypes = (tx: Tx) => tx.$queryRaw`SELECT "id" FROM "service_types" ORDER BY "id" FOR NO KEY UPDATE`

/** Before comparing a row with what a form showed (previous.ts), then replacing its lists. */
export const lockRow = (tx: Tx, table: 'songs' | 'service_types' | 'teams' | 'people' | 'tasks' | 'automations' | 'pastoral_notes' | 'resources' | 'organization' | 'public_page' | 'announcements' | 'events' | 'headcounts' | 'person_lists' | 'open_positions' | 'donations', id: string | number) =>
  tx.$queryRaw`SELECT "id" FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id} FOR NO KEY UPDATE`

/** Before attaching something to several fiches, or something a fiche has only once. */
export const holdPeople = (tx: Tx, ids: string[]) => tx.$queryRaw<Row[]>`SELECT "id" FROM "people" WHERE "id" = ANY(${ids}) ORDER BY "id" FOR NO KEY UPDATE`

/**
 * Before merging or deleting fiches: holds what points to them, then the fiches. From there, no other
 * request can attach anything to them (foreign keys wait for the lock). Returns the events and the
 * households held: something may have been attached to another one just before.
 */
export async function lockPeople(tx: Tx, ids: string[]) {
  const events = await tx.$queryRaw<Row[]>`SELECT DISTINCT "eventId" AS "id" FROM "registrations" WHERE "personId" = ANY(${ids}) ORDER BY 1`
  for (const { id } of events) await lockEvent(tx, id)
  await lockVolunteers(tx, ids)

  const households = await tx.$queryRaw<Row[]>`SELECT "id" FROM "households" WHERE "id" IN (SELECT "householdId" FROM "household_members" WHERE "personId" = ANY(${ids})) ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`
    SELECT "id" FROM "groups" WHERE "leaderId" = ANY(${ids}) OR "id" IN (
      SELECT "groupId" FROM "group_members" WHERE "personId" = ANY(${ids})
      UNION SELECT "groupId" FROM "group_join_requests" WHERE "personId" = ANY(${ids})
      UNION SELECT "groupId" FROM "group_messages" WHERE "personId" = ANY(${ids})
      UNION SELECT "groupId" FROM "group_meetings" m JOIN "group_meeting_responses" r ON r."meetingId" = m."id" WHERE r."personId" = ANY(${ids})
    ) ORDER BY "id" FOR NO KEY UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "users" WHERE "personId" = ANY(${ids}) ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "teams" WHERE "leaderId" = ANY(${ids}) OR "id" IN (SELECT "teamId" FROM "assignments" WHERE "personId" = ANY(${ids})) ORDER BY "id" FOR NO KEY UPDATE`
  await tx.$queryRaw`
    SELECT "id" FROM "plans" WHERE "id" IN (
      SELECT "planId" FROM "assignments" WHERE "personId" = ANY(${ids}) UNION SELECT "planId" FROM "plan_items" WHERE "personId" = ANY(${ids})
    ) ORDER BY "id" FOR NO KEY UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "group_meetings" WHERE "id" IN (SELECT "meetingId" FROM "group_meeting_responses" WHERE "personId" = ANY(${ids})) ORDER BY "id" FOR NO KEY UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "tasks" WHERE "personId" = ANY(${ids}) OR "assigneeId" IN (SELECT "id" FROM "users" WHERE "personId" = ANY(${ids})) ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "forms" WHERE "id" IN (SELECT "formId" FROM "form_responses" WHERE "personId" = ANY(${ids})) ORDER BY "id" FOR NO KEY UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "pathway_follow_ups" WHERE "personId" = ANY(${ids}) OR "assigneeId" IN (SELECT "id" FROM "users" WHERE "personId" = ANY(${ids})) ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "pastoral_notes" WHERE "personId" = ANY(${ids}) OR "authorId" IN (SELECT "id" FROM "users" WHERE "personId" = ANY(${ids})) ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "private_conversations" WHERE "firstId" = ANY(${ids}) OR "secondId" = ANY(${ids}) ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "plan_items" WHERE "personId" = ANY(${ids}) ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "assignments" WHERE "personId" = ANY(${ids}) ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "people" WHERE "id" = ANY(${ids}) ORDER BY "id" FOR UPDATE`
  return { events: events.map((e) => e.id), households: households.map((h) => h.id) }
}

/** One version of the configured circuits and recipients: changed exclusively, held by submissions and decisions. */
const DEPARTMENT_REQUESTS = 'department-request-settings'
export const lockDepartmentRequestSettings = (tx: Tx) => hold(tx, DEPARTMENT_REQUESTS)
export const holdDepartmentRequestSettings = (tx: Tx) => tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock_shared(hashtext(${DEPARTMENT_REQUESTS}))) AS l`

/** After the settings: two requests sent together by one person cannot both take their last place. */
export const lockDepartmentRequestsOf = (tx: Tx, authorId: string) => hold(tx, `department-requests:${authorId}`)

/** After the settings, before a request: keep the accounts active until the write completes. */
export const holdDepartmentRequestAccounts = (tx: Tx, ids: string[]) => tx.$queryRaw<Row[]>`SELECT "id" FROM "users" WHERE "id" = ANY(${ids}) ORDER BY "id" FOR SHARE`

/** Every decision and withdrawal locks its parent, then reads all the prerequisite states again. */
export const lockDepartmentRequest = (tx: Tx, id: string) => tx.$queryRaw<Row[]>`SELECT "id" FROM "department_requests" WHERE "id" = ${id} FOR NO KEY UPDATE`
