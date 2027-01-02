import type { CalendarEvent, CheckIn, ChildArrival, EventImportRequest, EventRequest, Headcount, ImportResult, Resource } from '@rassemble/shared'
import { api, type EventPayload, type EventRequestInput, type HeadcountValues, type RegistrationInput } from '../lib/api'
import type { Changes } from '../lib/changes'
import { byStart, nullify, put, uid, type Slice } from './slice'

/** An event as the admin edits it: sign-up settings without the server's counts. */
export type EventInput = Omit<CalendarEvent, 'id' | 'registration'> & { registration?: RegistrationInput }

/** API body for an event: null clears the settings or their optional fields. */
function eventPayload(input: Changes<EventInput>): Changes<EventPayload> {
  const { registration, ...rest } = input
  if (!('registration' in input)) return rest
  return { ...rest, registration: registration ? { ...registration, capacity: registration.capacity ?? null, deadline: registration.deadline ?? null } : null }
}

/** Events, rooms, sign-ups, check-ins, headcounts and the events proposed by members. */
export interface CalendarActions {
  // Calendar & check-ins
  addEvent: (input: EventInput, id: string) => Promise<void>
  /** Pass `registration: undefined` explicitly to close sign-ups. */
  updateEvent: (id: string, patch: Changes<EventInput>) => Promise<void>
  /** Not optimistic: refused when attendance was recorded, to someone who does not manage it. */
  removeEvent: (id: string) => Promise<void>

  /** Not optimistic: all or nothing on the server, then everything is reloaded. */
  importEvents: (request: EventImportRequest) => Promise<ImportResult>

  // Rooms and equipment (admin)
  addResource: (input: Omit<Resource, 'id'>, id: string) => Promise<void>
  updateResource: (id: string, patch: Changes<Omit<Resource, 'id'>>) => Promise<void>
  removeResource: (id: string) => void

  // Event sign-ups: members for themselves, admins for anyone
  register: (eventId: string, input: { seats: number; answer: string; personId?: string }, id: string) => Promise<void>
  cancelRegistration: (id: string) => void
  checkIn: (input: { personId: string; eventId: string; eventName: string; date: string }) => void
  undoCheckIn: (checkInId: string) => void
  /** Checks a child in. Returns the code for the parent: it is given only once. */
  checkInChild: (input: { personId: string; eventId: string; eventName: string; date: string; withId?: string }, id: string) => Promise<ChildArrival>
  /** Not optimistic: nobody leaves before the server has found the code. Returns the children given back. */
  giveBackWithCode: (eventId: string, code: string) => Promise<CheckIn[]>
  giveBackWithoutCode: (checkInId: string, pickedUpBy: string) => Promise<void>
  cancelGiveBack: (checkInId: string) => Promise<void>

  // Headcounts, without names (admin)
  /** Not optimistic: refused when someone else has just counted the same event. */
  addHeadcount: (input: Omit<Headcount, 'id'>, id: string) => Promise<void>
  /** `opened`: the three numbers as the form showed them. */
  updateHeadcount: (id: string, values: HeadcountValues, opened: HeadcountValues) => Promise<void>
  removeHeadcount: (id: string) => void

  // Events proposed by members
  /** Not optimistic: refused when too many requests are already waiting. */
  proposeEvent: (input: EventRequestInput, id: string) => Promise<void>
  /** Admin. Not optimistic: a room may be taken, and the request then stays pending. */
  acceptEventRequest: (requestId: string, event: EventInput, id: string) => Promise<void>
  rejectEventRequest: (id: string, reason: string) => Promise<void>
  removeEventRequest: (id: string) => void
}

export const calendarActions: Slice<CalendarActions> = ({ set, get, sync }) => {
  const replaceEventRequest = (r: EventRequest) => set((s) => ({ eventRequests: s.eventRequests.map((x) => (x.id === r.id ? r : x)) }))

  const putCheckIns = (...rows: CheckIn[]) => set((s) => ({ checkIns: rows.reduce(put, s.checkIns) }))

  return {
    // ── Calendar & check-ins ──
    addEvent: async (input, id) => {
      const event = await api.events.create({ ...(eventPayload(input) as EventPayload), id })
      set((s) => ({ events: put(s.events, event).sort(byStart) }))
    },
    updateEvent: async (id, patch) => {
      const event = await api.events.update(id, nullify(eventPayload(patch)))
      set((s) => ({ events: put(s.events, event).sort(byStart) }))
      // More seats may confirm people on the waiting list: reload to see it.
      void get().load()
    },
    removeEvent: async (id) => {
      await api.events.remove(id)
      set((s) => ({
        events: s.events.filter((e) => e.id !== id),
        registrations: s.registrations.filter((r) => r.eventId !== id),
        headcounts: s.headcounts.filter((h) => h.eventId !== id),
        announcements: s.announcements.filter((a) => a.eventId !== id),
        eventRequests: s.eventRequests.map((r) => (r.eventId === id ? { ...r, eventId: undefined } : r)),
      }))
    },

    importEvents: async (request) => {
      const result = await api.events.import(request)
      await get().load()
      return result
    },

    // ── Rooms and equipment ──
    addResource: async (input, id) => {
      const resource = await api.resources.create({ ...input, id })
      set((s) => ({ resources: put(s.resources, resource) }))
    },
    updateResource: async (id, patch) => {
      const resource = await api.resources.update(id, nullify(patch))
      set((s) => ({ resources: put(s.resources, resource) }))
    },
    removeResource: (id) => {
      set((s) => ({
        resources: s.resources.filter((r) => r.id !== id),
        events: s.events.map((e) => ({ ...e, bookings: e.bookings.filter((b) => b.resourceId !== id) })),
        eventRequests: s.eventRequests.map((r) => (r.roomId === id ? { ...r, roomId: undefined } : r)),
      }))
      sync(api.resources.remove(id))
    },

    // ── Event sign-ups ── (the server decides confirmed / waiting list)
    register: async (eventId, input, id) => {
      const saved = await api.events.register(eventId, { ...input, id })
      // Outside the event's full history, bootstrap can have counted this sign-up without returning its row.
      if (saved.personId !== get().currentUserId && get().history[`events/${eventId}`] !== 'ready') {
        await get().load()
        return
      }
      // The realtime reload may have brought it already, with the right counts.
      if (get().registrations.some((r) => r.id === saved.id)) return
      const seats = saved.status === 'confirmed' ? 'confirmedSeats' : 'waitlistSeats'
      set((s) => ({
        registrations: [...s.registrations, saved],
        events: s.events.map((e) => (e.id === eventId && e.registration ? { ...e, registration: { ...e.registration, [seats]: e.registration[seats] + saved.seats } } : e)),
      }))
    },
    cancelRegistration: (id) => {
      const registration = get().registrations.find((r) => r.id === id)
      if (!registration) return
      set((s) => ({
        registrations: s.registrations.filter((r) => r.id !== id),
        events: s.events.map((e) =>
          e.id === registration.eventId && e.registration
            ? {
                ...e,
                registration: {
                  ...e.registration,
                  confirmedSeats: e.registration.confirmedSeats - (registration.status === 'confirmed' ? registration.seats : 0),
                  waitlistSeats: e.registration.waitlistSeats - (registration.status === 'waitlist' ? registration.seats : 0),
                },
              }
            : e,
        ),
      }))
      // Freed seats may confirm people on the waiting list: reload to see it.
      sync(api.registrations.remove(id), () => void get().load())
    },
    checkIn: (input) => {
      if (get().checkIns.some((c) => c.personId === input.personId && c.eventId === input.eventId)) return
      const id = uid()
      set((s) => ({ checkIns: [...s.checkIns, { ...input, id, checkedInAt: new Date().toISOString() }] }))
      // The server is idempotent and may return an existing check-in with another id.
      sync(api.checkIns.create({ ...input, id }), (c) => set((s) => ({ checkIns: s.checkIns.map((x) => (x.id === id ? c : x)) })))
    },
    undoCheckIn: (checkInId) => {
      set((s) => ({ checkIns: s.checkIns.filter((c) => c.id !== checkInId) }))
      sync(api.checkIns.remove(checkInId))
    },
    checkInChild: async (input, id) => {
      const arrival = await api.checkIns.createChild({ ...input, id })
      const { code: _code, ...checkIn } = arrival
      putCheckIns(checkIn)
      return arrival
    },
    giveBackWithCode: async (eventId, code) => {
      const left = await api.checkIns.leaveWithCode(eventId, code)
      putCheckIns(...left)
      return left
    },
    giveBackWithoutCode: async (id, pickedUpBy) => putCheckIns(await api.checkIns.leaveWithoutCode(id, pickedUpBy)),
    cancelGiveBack: async (id) => putCheckIns(await api.checkIns.cancelLeave(id)),

    addHeadcount: async (input, id) => {
      const created = await api.headcounts.create({ ...input, id })
      // The realtime reload may have brought it already.
      set((s) => ({ headcounts: [...s.headcounts.filter((h) => h.id !== created.id), created] }))
    },
    updateHeadcount: async (id, values, { total, adults, children }) => {
      const updated = await api.headcounts.update(id, { ...nullify(values), previous: nullify({ total, adults, children }) })
      set((s) => ({ headcounts: s.headcounts.map((h) => (h.id === id ? updated : h)) }))
    },
    removeHeadcount: (id) => {
      set((s) => ({ headcounts: s.headcounts.filter((h) => h.id !== id) }))
      sync(api.headcounts.remove(id))
    },

    // ── Events proposed by members ──
    proposeEvent: async (input, id) => {
      const request = await api.eventRequests.create({ ...input, id })
      set((s) => ({ eventRequests: [...s.eventRequests.filter((r) => r.id !== request.id), request] }))
    },
    acceptEventRequest: async (requestId, input, id) => {
      const { request, event } = await api.eventRequests.accept(requestId, { ...(eventPayload(input) as EventPayload), id })
      replaceEventRequest(request)
      // A reload may have brought the event already.
      set((s) => ({ events: [...s.events.filter((e) => e.id !== event.id), event].sort(byStart) }))
    },
    rejectEventRequest: async (id, reason) => {
      replaceEventRequest(await api.eventRequests.reject(id, reason))
    },
    removeEventRequest: (id) => {
      set((s) => ({ eventRequests: s.eventRequests.filter((r) => r.id !== id) }))
      sync(api.eventRequests.remove(id))
    },
  }
}
