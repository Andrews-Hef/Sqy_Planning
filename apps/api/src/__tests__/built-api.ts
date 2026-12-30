/** L'API construite (dist), lancée comme en production sur une base à elle : commun aux *.e2e.ts. */
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { createServer, type AddressInfo } from 'node:net'
import { Client } from 'pg'

export async function query<T extends object = Record<string, unknown>>(url: string, sql: string, values?: unknown[]) {
  const db = new Client({ connectionString: url })
  await db.connect()
  try {
    return (await db.query<T>(sql, values)).rows
  } finally {
    await db.end()
  }
}

/** An empty database next to the test one, whose name it extends. Replaces what an interrupted run left. */
export async function ownDatabase(suffix: string) {
  const test = process.env.TEST_DATABASE_URL!
  const own = new URL(test)
  own.pathname += `_${suffix}`
  const name = `"${decodeURIComponent(own.pathname.slice(1))}"`
  const drop = () => query(test, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
  await drop()
  await query(test, `CREATE DATABASE ${name}`)
  return { url: own.href, drop }
}

/** Runs a command of the API, and gives what it wrote. Fails with it if the command does. */
export const run = (databaseUrl: string, command: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
  execFileSync(command, args, { encoding: 'utf8', stdio: 'pipe', shell: process.platform === 'win32', env: { ...process.env, DATABASE_URL: databaseUrl, ...env } })

async function freePort() {
  const server = createServer().listen(0)
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  server.close()
  await once(server, 'close')
  return port
}

export async function startBuiltApi(databaseUrl: string) {
  const port = await freePort()
  const secret = () => randomBytes(32).toString('hex')
  const api = spawn(process.execPath, ['dist/main.js'], {
    stdio: 'pipe',
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), DATABASE_URL: databaseUrl, JWT_ACCESS_SECRET: secret(), JWT_REFRESH_SECRET: secret() },
  })
  let output = ''
  for (const stream of [api.stdout, api.stderr]) stream.on('data', (text) => (output += text))
  const ended = once(api, 'exit')
  const base = `http://127.0.0.1:${port}/api`

  const healthy = () => fetch(`${base}/health`).then((res) => res.ok, () => false)
  for (const limit = Date.now() + 30_000; !(await healthy()); ) {
    if (api.exitCode !== null || Date.now() > limit) {
      api.kill()
      throw new Error(`L’API construite ne démarre pas (npm run build -w @rassemble/api ?) :\n${output}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }

  async function call<T = unknown>(token: string | null, method: string, path: string, body?: unknown) {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await res.text()
    return { status: res.status, data: (text ? JSON.parse(text) : undefined) as T }
  }

  /** For a call that must succeed. */
  async function ok<T = { id: string }>(token: string | null, method: string, path: string, body?: unknown) {
    const { status, data } = await call<T>(token, method, path, body)
    if (status >= 300) throw new Error(`${method} ${path} : ${status} ${JSON.stringify(data)}`)
    return data
  }

  async function stop() {
    api.kill()
    await ended
  }

  return { call, ok, stop }
}
