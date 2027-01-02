import { useMemo } from 'react'
import { create } from 'zustand'
import { announcementsActions, type AnnouncementsActions } from './announcements'
import { calendarActions, type CalendarActions } from './calendar'
import { departmentRequestActions, type DepartmentRequestActions } from './departmentRequests'
import { followUpActions, type FollowUpActions } from './followUp'
import { formsActions, type FormsActions } from './forms'
import { givingActions, type GivingActions } from './giving'
import { groupsActions, type GroupsActions } from './groups'
import { loadActions, type LoadActions } from './load'
import { pastoralActions, type PastoralActions } from './pastoral'
import { peopleActions, type PeopleActions } from './people'
import { privateMessagesActions, type PrivateMessagesActions } from './privateMessages'
import { servicesActions, type ServicesActions } from './services'
import { settingsActions, type SettingsActions } from './settings'
import { songsActions, type SongsActions } from './songs'
import { answeringWith, syncWith } from './slice'
import { EMPTY, type State } from './state'

export type { EventInput } from './calendar'

/** An interface: TypeScript then refuses two domains whose actions share a name with different types. */
interface Actions extends LoadActions, DepartmentRequestActions, PrivateMessagesActions, SettingsActions, PeopleActions, PastoralActions, FollowUpActions, FormsActions, ServicesActions, SongsActions, GroupsActions, CalendarActions, GivingActions, AnnouncementsActions {}

export type AppState = State & Actions

/** The only store. Each domain has its actions in a file next to this one. */
export const useAppStore = create<AppState>()((set, get) => {
  const tools = { set, get, sync: syncWith(set, get), answering: answeringWith(get) }
  return {
    ...EMPTY,
    status: 'idle',
    error: null,
    history: {},
    ...loadActions(tools),
    ...departmentRequestActions(tools),
    ...privateMessagesActions(tools),
    ...settingsActions(tools),
    ...peopleActions(tools),
    ...pastoralActions(tools),
    ...followUpActions(tools),
    ...formsActions(tools),
    ...servicesActions(tools),
    ...songsActions(tools),
    ...groupsActions(tools),
    ...calendarActions(tools),
    ...givingActions(tools),
    ...announcementsActions(tools),
  }
})

/** Lookup helper: id → person. */
export const usePeopleById = () => {
  const people = useAppStore((s) => s.people)
  return useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
}
