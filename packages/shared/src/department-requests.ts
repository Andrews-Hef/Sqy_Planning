/** A department receives just its own part of a request. Accounts are configured only by a full administrator. */
export interface RequestDepartment {
  id: string
  name: string
  recipientIds: string[]
  /** The version of the settings that last changed it. Absent from what is not saved yet. */
  revision?: number
}

export interface RequestStep {
  departmentId: string
  /** One short free-text answer per question, shared only with this department. */
  questions: string[]
  /** When set, the member decides whether to include this step. */
  optional: boolean
  /** Wait for the selected prerequisites. Omitted optional steps never block a decision. */
  requires: string[]
}

export interface RequestCircuit {
  id: string
  name: string
  description: string
  enabled: boolean
  steps: RequestStep[]
  /** Same as for a department. */
  revision?: number
}

export interface RequestSettings {
  revision: number
  departments: RequestDepartment[]
  circuits: RequestCircuit[]
}

export type RequestSettingsItem = Required<Pick<RequestDepartment, 'id' | 'revision'>>

/** Only what was added, changed or removed, each with the version it was read at: two administrators may change different things. */
export interface RequestSettingsUpdate {
  departments: RequestDepartment[]
  circuits: RequestCircuit[]
  removedDepartments: RequestSettingsItem[]
  removedCircuits: RequestSettingsItem[]
}

export interface RequestDestination {
  id: string
  name: string
  /** Display names of active recipients, no account ids or emails. */
  recipients: string[]
}

export interface RequestSubmission {
  id: string
  revision: number
  circuitId: string
  title: string
  eventDate?: string
  parts: { departmentId: string; answers: string[] }[]
}

export type RequestState = 'pending' | 'clarify' | 'accepted' | 'rejected' | 'withdrawn'
export interface RequestMessage {
  at: string
  action: 'submit' | 'clarify' | 'reply' | 'accept' | 'reject' | 'withdraw'
  text: string
  /** Name of who wrote it, given only to the recipients of the same part. */
  by?: string
}

export interface DepartmentPart {
  id: string
  departmentId: string
  departmentName: string
  questions: string[]
  answers: string[]
  state: RequestState
  /** A reference checked by the API to prevent concurrent decisions. */
  revision: number
  blocked: boolean
  /** Only shown to the sender when no original recipient can still act. */
  unassigned?: boolean
  history: RequestMessage[]
}

export interface DepartmentRequest {
  id: string
  circuitName: string
  title: string
  eventDate?: string
  createdAt: string
  parts: DepartmentPart[]
}

export interface AssignedPart extends DepartmentPart {
  circuitName: string
  title: string
  eventDate?: string
  createdAt: string
  authorName: string
}

/** What is open, or accepted for today or later. The rest is read page by page (PastRequests). */
export interface RequestDesk {
  revision: number
  departments: RequestDestination[]
  circuits: RequestCircuit[]
  mine: DepartmentRequest[]
  inbox: AssignedPart[]
  /** The departments this person receives for: their inbox opens even before the first request. */
  receives: Pick<RequestDepartment, 'id' | 'name'>[]
}

export interface RequestDecision {
  revision: number
  action: 'clarify' | 'reply' | 'accept' | 'reject'
  text: string
}

/** Where the following page of finished requests starts. */
export interface RequestCursor {
  at: string
  id: string
}

export interface PastRequests<T> {
  items: T[]
  next?: RequestCursor
}
