/**
 * Remplit la base avec les données de démonstration.
 * ATTENTION : vide toutes les tables avant d'insérer.
 *
 *   npm run seed -w @rassemble/api
 *
 * Comptes créés (mot de passe : SEED_PASSWORD, "rassemble" par défaut) :
 *   - julien.roux@exemple.fr   → admin
 *   - chaque personne ayant un e-mail → membre
 */
import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import type { ChoiceList } from '@rassemble/shared'
import * as argon2 from 'argon2'
import { PrismaClient, type Prisma } from '../src/generated/prisma/client'
import { DEFAULT_ACCESS_ROLES, DEFAULT_CHOICES, insertServiceTypes, insertTeams } from '../src/common/defaults'
import { columnsOf, pairOf } from '../src/private-messages/rules'
import { createDemoData } from './demo-data'

const ADMIN_EMAIL = 'julien.roux@exemple.fr'

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })
  const data = createDemoData()
  const date = (iso: string) => new Date(iso)

  console.log('Nettoyage des tables…')
  await prisma.$transaction([
    prisma.journalEntry.deleteMany(),
    prisma.announcement.deleteMany(),
    prisma.eventRequest.deleteMany(),
    prisma.accountRequest.deleteMany(),
    prisma.apiKey.deleteMany(),
    prisma.departmentRequest.deleteMany(),
    prisma.departmentRequestSettings.deleteMany(),
    prisma.donation.deleteMany(),
    prisma.unavailability.deleteMany(),
    prisma.servicePreference.deleteMany(),
    prisma.checkIn.deleteMany(),
    prisma.headcount.deleteMany(),
    prisma.registration.deleteMany(),
    prisma.resourceBooking.deleteMany(),
    prisma.resource.deleteMany(),
    prisma.calendarEvent.deleteMany(),
    prisma.groupMessage.deleteMany(),
    prisma.groupMeeting.deleteMany(),
    prisma.groupLink.deleteMany(),
    prisma.groupMember.deleteMany(),
    prisma.group.deleteMany(),
    prisma.assignment.deleteMany(),
    prisma.openPosition.deleteMany(),
    prisma.planItem.deleteMany(),
    prisma.plan.deleteMany(),
    prisma.song.deleteMany(),
    prisma.serviceType.deleteMany(),
    prisma.team.deleteMany(),
    prisma.task.deleteMany(),
    prisma.creation.deleteMany(),
    prisma.pathway.deleteMany(),
    prisma.form.deleteMany(),
    prisma.user.deleteMany(),
    prisma.accessRole.deleteMany(),
    prisma.household.deleteMany(),
    prisma.personList.deleteMany(),
    prisma.person.deleteMany(),
    prisma.customField.deleteMany(),
    prisma.membershipStatus.deleteMany(),
    prisma.eventCategory.deleteMany(),
    prisma.groupCategory.deleteMany(),
  ])

  const placed = (list: ChoiceList) => DEFAULT_CHOICES[list].map((c, position) => ({ ...c, position }))
  await prisma.membershipStatus.createMany({ data: placed('statuses') })
  await prisma.eventCategory.createMany({ data: placed('eventCategories') })
  await prisma.groupCategory.createMany({ data: placed('groupCategories') })

  console.log('Église…')
  const organization = {
    name: 'Église Saint-Jean',
    city: 'Lyon',
    email: 'contact@exemple.fr',
    phone: '04 78 00 00 00',
    website: 'https://exemple.fr',
    address: '12 rue de la Paix, 69002 Lyon',
  }
  await prisma.organization.upsert({ where: { id: 1 }, create: { id: 1, ...organization }, update: organization })
  // Texts are ready to try, but the public page stays off until an admin turns it on.
  const publicPage = {
    enabled: false,
    intro: 'Bienvenue ! Nous sommes une communauté ouverte à tous, au cœur de Lyon.\nVenez comme vous êtes : quelqu’un vous accueillera à l’entrée.',
    schedule: 'Samedi à 10 h : culte\nMercredi à 19 h 30 : soirée de prière',
    showDonation: false,
    showAnnouncements: false,
    links: [{ label: 'Notre site', url: 'https://exemple.fr' }],
  }
  await prisma.publicPage.upsert({ where: { id: 1 }, create: { id: 1, ...publicPage }, update: publicPage })

  console.log(`Personnes (${data.people.length})…`)
  await prisma.person.createMany({
    data: data.people.map((p) => ({
      ...p,
      birthdate: p.birthdate ? date(p.birthdate) : null,
      joinedAt: date(p.joinedAt),
      keptSince: date(p.joinedAt),
      notes: p.notes ?? null,
    })),
  })

  await prisma.household.createMany({ data: data.households.map(({ id, name }) => ({ id, name })) })
  await prisma.householdMember.createMany({ data: data.households.flatMap((h) => h.members.map((m) => ({ ...m, householdId: h.id }))) })

  await prisma.personList.createMany({ data: data.personLists.map((l) => ({ ...l, criteria: l.criteria as Prisma.InputJsonObject })) })

  for (const [position, { options, ...f }] of data.customFields.entries())
    await prisma.customField.create({ data: { ...f, position, options: { create: options.map((o, i) => ({ ...o, position: i })) } } })
  for (const { choices = [], ...v } of data.customValues)
    await prisma.customValue.create({ data: { ...v, choices: { create: choices.map((optionId) => ({ optionId })) } } })
  for (const { questions, deadline, ...f } of data.forms)
    await prisma.form.create({
      data: { ...f, deadline: deadline && new Date(deadline), questions: { create: questions.map(({ options, ...q }, position) => ({ ...q, position, options: { create: options.map((o, i) => ({ ...o, position: i })) } })) } },
    })
  for (const { answers, ...r } of data.formResponses) await prisma.formResponse.create({ data: { ...r, updatedAt: r.createdAt, answers: { create: answers } } })

  console.log('Comptes…')
  const passwordHash = await argon2.hash(process.env.SEED_PASSWORD ?? 'rassemble')
  await prisma.user.createMany({
    data: data.people
      .filter((p) => p.email)
      .map((p) => ({ email: p.email, passwordHash, personId: p.id, role: p.email === ADMIN_EMAIL ? ('admin' as const) : ('member' as const), seesDonations: p.email === ADMIN_EMAIL, seesPastoral: p.email === ADMIN_EMAIL })),
  })

  await prisma.accessRole.createMany({ data: DEFAULT_ACCESS_ROLES })

  const listed = await prisma.user.findMany({ where: { person: { status: 'membre' } }, orderBy: { email: 'asc' }, take: 8, select: { id: true } })
  await prisma.directoryEntry.createMany({ data: listed.map(({ id }, i) => ({ userId: id, showPhone: i % 2 === 0, showEmail: i % 3 === 0, showCity: true, showBirthday: i % 4 === 0 })) })

  const { id: adminId } = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } })
  await prisma.task.createMany({
    data: data.tasks.map(({ mine, ...t }) => ({
      ...t,
      assigneeId: mine ? adminId : null,
      dueDate: t.dueDate ? date(t.dueDate) : null,
      createdAt: date(t.createdAt),
      doneAt: t.doneAt ? date(t.doneAt) : null,
    })),
  })

  const noteAbout = data.people.filter((p) => p.email !== ADMIN_EMAIL && p.status === 'membre').slice(0, 2)
  await prisma.pastoralNote.createMany({
    data: noteAbout.map((p, i) => ({
      personId: p.id,
      authorId: adminId,
      text: ['Café pris ensemble. Traverse une période chargée au travail : reprendre des nouvelles dans deux semaines.', 'Souhaite rejoindre un groupe de maison. En parler avec le responsable.'][i],
      createdAt: new Date(Date.now() - (i * 9 + 3) * 86_400_000),
    })),
  })

  for (const { steps, ...p } of data.pathways)
    await prisma.pathway.create({ data: { ...p, steps: { create: steps.map((s, position) => ({ ...s, position })) } } })
  for (const { mine, events, enteredAt, endedAt, ...f } of data.pathwayFollowUps)
    await prisma.pathwayFollowUp.create({
      data: {
        ...f,
        active: f.outcome ? null : true,
        assigneeId: mine ? adminId : null,
        enteredAt: date(enteredAt),
        endedAt: endedAt ? date(endedAt) : null,
        events: { create: events.map((e) => ({ ...e, at: date(e.at) })) },
      },
    })

  console.log('Équipes, types de culte, plans…')
  await insertServiceTypes(prisma, data.serviceTypes)
  await insertTeams(prisma, data.teams)
  await prisma.song.createMany({ data: data.songs.map(({ id, title, author, ccli, links, sections }) => ({ id, title, author, ccli, links: links as unknown as Prisma.InputJsonValue, sections: sections as unknown as Prisma.InputJsonValue })) })
  await prisma.arrangement.createMany({ data: data.songs.flatMap((x) => x.arrangements.map((a, position) => ({ ...a, songId: x.id, position }))) })
  await prisma.plan.createMany({
    data: data.plans.map((p) => ({ id: p.id, serviceTypeId: p.serviceTypeId, title: p.title, series: p.series ?? null, date: date(p.date) })),
  })
  await prisma.planItem.createMany({
    data: data.plans.flatMap((p) =>
      p.items.map((it, position) => ({
        id: `${p.id}-${it.id}`,
        planId: p.id,
        position,
        kind: it.kind,
        title: it.title,
        durationMin: it.durationMin,
        description: it.description ?? null,
        posture: it.posture ?? null,
        role: it.role ?? null,
        leadName: it.leadName ?? null,
        needs: it.needs ?? [],
        technicalNotes: it.technicalNotes ?? null,
        media: (it.media ?? []) as unknown as Prisma.InputJsonValue,
        personId: it.personId ?? null,
        songId: it.songId ?? null,
        arrangementId: it.arrangementId ?? null,
        songKey: it.songKey ?? null,
      })),
    ),
  })
  await prisma.assignment.createMany({ data: data.plans.flatMap((p) => p.assignments.map((a) => ({ ...a, planId: p.id }))) })
  await prisma.openPosition.createMany({ data: data.openPositions })
  await prisma.unavailability.createMany({
    data: data.unavailabilities.map((u) => ({ ...u, startDate: date(u.startDate), endDate: date(u.endDate) })),
  })
  for (const { serviceTypeIds, ...preference } of data.servicePreferences)
    await prisma.servicePreference.create({ data: { ...preference, serviceTypes: { connect: serviceTypeIds.map((id) => ({ id })) } } })

  console.log('Groupes et messages…')
  await prisma.group.createMany({
    data: data.groups.map(({ memberIds: _m, ...g }) => ({ ...g, leaderId: g.leaderId ?? null })),
  })
  await prisma.groupMember.createMany({
    data: data.groups.flatMap((g) => [...new Set(g.memberIds)].map((personId) => ({ groupId: g.id, personId }))),
  })
  await prisma.groupMessage.createMany({ data: data.groupMessages.map((m) => ({ ...m, sentAt: date(m.sentAt) })) })
  for (const { from, to, text, sentAt, unread, reported } of data.privateMessages) {
    const pair = pairOf(from, to)
    const { id: conversationId } = await prisma.privateConversation.upsert({ where: { firstId_secondId: pair }, create: { ...pair, createdAt: date(sentAt) }, update: {} })
    const message = await prisma.privateMessage.create({ data: { conversationId, senderId: from, text, sentAt: date(sentAt) } })
    if (!unread) await prisma.privateConversation.update({ where: { id: conversationId }, data: columnsOf(pair, to, { read: message.position }) })
    if (reported) await prisma.privateMessageReport.create({ data: { messageId: message.id, authorId: from, reporterId: to, text, sentAt: date(sentAt), reason: reported, createdAt: date(sentAt) } })
  }
  await prisma.groupJoinRequest.createMany({ data: data.groupRequests.map((r) => ({ ...r, createdAt: date(r.createdAt) })) })
  await prisma.groupMeeting.createMany({ data: data.groupMeetings.map(({ responses: _r, ...m }) => m) })
  await prisma.groupMeetingResponse.createMany({ data: data.groupMeetings.flatMap((m) => m.responses.map((r) => ({ ...r, meetingId: m.id }))) })
  await prisma.groupLink.createMany({ data: data.groupLinks })

  console.log('Agenda, présences, dons…')
  await prisma.resource.createMany({ data: data.resources.map((r) => ({ ...r, capacity: r.capacity ?? null })) })
  await prisma.calendarEvent.createMany({
    data: data.events.map(({ bookings: _b, registration: reg, ...e }) => ({
      ...e,
      start: date(e.start),
      description: e.description ?? null,
      ...(reg && {
        registrationEnabled: true,
        capacity: reg.capacity ?? null,
        registrationDeadline: reg.deadline ? new Date(reg.deadline) : null,
        maxPerSignup: reg.maxPerSignup,
        registrationQuestion: reg.question,
      }),
    })),
  })
  await prisma.resourceBooking.createMany({ data: data.events.flatMap((e) => e.bookings.map((b) => ({ ...b, eventId: e.id }))) })
  await prisma.registration.createMany({ data: data.registrations.map((r) => ({ ...r, createdAt: date(r.createdAt) })) })
  for (const { placements, slots, ...a } of data.allocations) {
    await prisma.allocation.create({ data: { ...a, slots: { create: slots.map((s, position) => ({ ...s, position })) } } })
    await prisma.allocationPlacement.createMany({ data: placements.map((p) => ({ ...p, allocationId: a.id })) })
  }
  await prisma.checkIn.createMany({
    data: data.checkIns.map((c) => ({
      ...c,
      eventId: c.eventId ?? null,
      date: date(c.date),
      checkedInAt: c.checkedInAt ? date(c.checkedInAt) : null,
    })),
  })
  await prisma.headcount.createMany({ data: data.headcounts })
  await prisma.donation.createMany({
    data: data.donations.map((d) => ({ ...d, personId: d.personId ?? null, date: date(d.date) })),
  })

  console.log('Annonces et événements proposés…')
  await prisma.announcement.createMany({
    data: data.announcements.map(({ publishedAt: _published, changedAt, ...a }) => ({
      ...a,
      changedAt: changedAt ? date(changedAt) : null,
      startDate: date(a.startDate),
      endDate: date(a.endDate),
      eventDate: a.eventDate ? date(a.eventDate) : null,
      eventTime: a.eventTime ?? null,
      rejectionReason: a.rejectionReason ?? '',
      authorId: a.authorId ?? null,
      createdAt: date(a.createdAt!),
      reviewedAt: a.status === 'pending' ? null : date(a.createdAt!),
    })),
  })

  await prisma.eventRequest.createMany({
    data: data.eventRequests.map((r) => ({ ...r, start: date(r.start), createdAt: date(r.createdAt!), reviewedAt: r.status === 'pending' ? null : date(r.createdAt!) })),
  })

  const users = await prisma.user.count()
  console.log(`✓ Seed terminé : ${data.people.length} personnes, ${users} comptes, ${data.plans.length} plans, ${data.donations.length} dons.`)
  console.log(`  Admin : ${ADMIN_EMAIL} — membre : sophie.martin@exemple.fr`)
  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
