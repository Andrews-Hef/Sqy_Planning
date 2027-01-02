/** Fiches sans activité depuis trois ans : signalées aux administrateurs, jamais effacées seules. */
import { Prisma } from '../generated/prisma/client'
import type { PersonRelation } from './merge-relations'

export const INACTIVE_YEARS = 3

/** The same day, some years earlier. 29 February becomes 1 March. */
export function yearsBefore(day: string, years: number): Date {
  const date = new Date(day)
  date.setUTCFullYear(date.getUTCFullYear() - years)
  return date
}

const ongoing = Prisma.sql`now()::timestamp`

/**
 * What each relation of a fiche says about when the person was last there: rows of (fiche, moment).
 * null: says nothing of it. A new relation does not compile until it is handled here.
 */
const TRACES: Record<PersonRelation, Prisma.Sql | null> = {
  user: Prisma.sql`
    SELECT "personId", GREATEST("createdAt", "lastLoginAt") FROM "users"
    UNION ALL SELECT u."personId", j."createdAt" FROM "journal_entries" j JOIN "users" u ON u."id" = j."authorId"
    UNION ALL SELECT u."personId", r."createdAt" FROM "department_requests" r JOIN "users" u ON u."id" = r."authorId"`,
  // Unanswered, a past one only says that someone else thought of them.
  assignments: Prisma.sql`SELECT a."personId", p."date" FROM "assignments" a JOIN "plans" p ON p."id" = a."planId" WHERE a."status" <> 'pending' OR p."date" > now()`,
  planItems: Prisma.sql`SELECT i."personId", p."date" FROM "plan_items" i JOIN "plans" p ON p."id" = i."planId" WHERE i."personId" IS NOT NULL`,
  groupsLed: Prisma.sql`SELECT "leaderId", ${ongoing} FROM "groups" WHERE "leaderId" IS NOT NULL`,
  teamsLed: Prisma.sql`SELECT "leaderId", ${ongoing} FROM "teams" WHERE "leaderId" IS NOT NULL`,
  memberships: Prisma.sql`SELECT "personId", "joinedAt" FROM "group_members"`,
  messages: Prisma.sql`SELECT "personId", "sentAt" FROM "group_messages"`,
  // Apart, like the gifts.
  privateMessages: null,
  privateFirst: null,
  privateSecond: null,
  reportsAbout: null,
  reportsMade: null,
  checkIns: Prisma.sql`SELECT "personId", "date" FROM "check_ins"`,
  // Apart: see inactivePeople.
  donations: null,
  pastoralNotes: null,
  unavailabilities: Prisma.sql`SELECT "personId", "endDate"::timestamp FROM "unavailabilities"`,
  registrations: Prisma.sql`SELECT r."personId", GREATEST(r."createdAt", e."start") FROM "registrations" r JOIN "events" e ON e."id" = r."eventId"`,
  announcements: Prisma.sql`SELECT "authorId", "createdAt" FROM "announcements" WHERE "authorId" IS NOT NULL`,
  eventRequests: Prisma.sql`SELECT "authorId", "createdAt" FROM "event_requests" WHERE "authorId" IS NOT NULL`,
  household: null,
  meetingResponses: Prisma.sql`SELECT "personId", "updatedAt" FROM "group_meeting_responses"`,
  joinRequests: Prisma.sql`SELECT "personId", "createdAt" FROM "group_join_requests"`,
  tasks: Prisma.sql`SELECT "personId", COALESCE("doneAt", ${ongoing}) FROM "tasks" WHERE "personId" IS NOT NULL`,
  servicePreference: null,
  customValues: null,
  pathwayFollowUps: Prisma.sql`SELECT "personId", COALESCE("endedAt", ${ongoing}) FROM "pathway_follow_ups"`,
  formResponses: Prisma.sql`SELECT "personId", GREATEST("createdAt", "updatedAt") FROM "form_responses"`,
}

const ALL_TRACES = Prisma.join(Object.values(TRACES).filter((t) => t !== null), ' UNION ALL ')

/**
 * The fiches without any trace since `before`, the oldest first. A recent gift, pastoral note or private message
 * keeps a fiche out of the list, but an old one is never what `last` shows: whoever reads it may not have the right to them.
 */
export const inactivePeople = (db: Prisma.TransactionClient, before: Date) => db.$queryRaw<{ id: string; last: Date }[]>`
  WITH "traces"("personId", "at") AS (${ALL_TRACES}),
       "seen" AS (SELECT "personId", max("at") AS "at" FROM "traces" GROUP BY "personId"),
       "private"("personId", "at") AS (SELECT "personId", "date" FROM "donations" WHERE "personId" IS NOT NULL UNION ALL SELECT "personId", "createdAt" FROM "pastoral_notes"
         UNION ALL SELECT "senderId", "sentAt" FROM "private_messages"),
       "gifts" AS (SELECT "personId", max("at") AS "at" FROM "private" GROUP BY "personId")
  SELECT p."id", GREATEST(p."joinedAt"::timestamp, s."at") AS "last"
  FROM "people" p
  LEFT JOIN "seen" s ON s."personId" = p."id"
  LEFT JOIN "gifts" g ON g."personId" = p."id"
  WHERE GREATEST(p."joinedAt"::timestamp, p."keptSince"::timestamp, s."at", g."at") < ${before}::timestamp
  ORDER BY "last", p."id"`
