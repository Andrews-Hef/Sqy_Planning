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

const isJson = (res: Response) => res.headers.get('content-type')?.includes('json') ?? false

/** Calls the API. Throws ConnectionError when no answer comes from it, whatever the browser or the proxy says. */
export async function send(path: string, init: RequestInit): Promise<Response> {
  const res = await fetch(`/api${path}`, init).catch(() => {
    throw new ConnectionError()
  })
  // The API always answers in JSON: any other 5xx comes from the proxy, because the API is down.
  if (res.status >= 500 && !isJson(res)) throw new ConnectionError()
  return res
}

export const postJson = (path: string, body: unknown) => send(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

/** CSV downloads come back as text. */
export const readBody = async <T>(res: Response) => (isJson(res) ? await res.json() : await res.text()) as T

export async function toApiError(res: Response): Promise<ApiError> {
  const data = (await res.json().catch(() => ({}))) as { message?: string | string[]; loss?: number }
  const message = Array.isArray(data.message) ? data.message.join(' · ') : data.message
  return new ApiError(message ?? `Erreur ${res.status}`, res.status, data.loss)
}
