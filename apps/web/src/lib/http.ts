import { noteServerDate } from './serverClock'

/** The API answered with an error; its message is in French and can be shown as is. */
export class ApiError extends Error {
  readonly status: number
  /** Number of answers the change would erase, when that is why it is refused (FormLossRefusal). */
  readonly loss?: number
  constructor(message: string, status: number, loss?: number) {
    super(message)
    this.status = status
    this.loss = loss
  }
}

/** The API did not answer (network down, server restarting): says nothing about the session. */
export class ConnectionError extends Error {
  constructor() {
    super('Connexion interrompue : le serveur ne répond pas.')
  }
}

/** The API gave up waiting for its database. Trying again a little later is enough. */
export const isBusy = (err: unknown) => err instanceof ApiError && err.status === 503

/** Beyond this, a read counts as an interruption: on a phone that changes network, the answer may never come. Never for a write, which may be saved. */
const READ_LIMIT_MS = 60_000
/** A file of 15 MB takes longer on a slow phone. */
const FILE_LIMIT_MS = 5 * 60_000
export const readLimit = (file = false) => AbortSignal.timeout(file ? FILE_LIMIT_MS : READ_LIMIT_MS)

const isJson = (res: Response) => res.headers.get('content-type')?.includes('json') ?? false

/** Calls the API. Throws ConnectionError when no answer comes from it, whatever the browser or the proxy says. */
export async function send(path: string, init: RequestInit): Promise<Response> {
  const res = await fetch(`/api${path}`, init).catch(() => {
    throw new ConnectionError()
  })
  // The API always answers in JSON: any other 5xx comes from the proxy, because the API is down.
  if (res.status >= 500 && !isJson(res)) throw new ConnectionError()
  noteServerDate(res.headers.get('date'))
  return res
}

export const postJson = (path: string, body: unknown, signal?: AbortSignal) =>
  send(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })

const isFile = (res: Response) => /^(application\/pdf|audio\/)/.test(res.headers.get('content-type') ?? '')

/** CSV downloads come back as text, files of songs and groups as they are. Throws ConnectionError when the answer is cut before its end. */
export const readBody = <T>(res: Response): Promise<T> =>
  (isJson(res) ? res.json() : isFile(res) ? res.blob() : res.text()).catch(() => {
    throw new ConnectionError()
  })

export async function toApiError(res: Response): Promise<ApiError> {
  const data = (await res.json().catch(() => ({}))) as { message?: string | string[]; loss?: number }
  const message = Array.isArray(data.message) ? data.message.join(' · ') : data.message
  return new ApiError(message ?? `Erreur ${res.status}`, res.status, data.loss)
}
