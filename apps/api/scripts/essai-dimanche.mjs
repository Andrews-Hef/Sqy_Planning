/**
 * Un dimanche matin : beaucoup de téléphones à la fois, derrière la même adresse IP. Cinq à sept minutes.
 *
 *   node apps/api/scripts/essai-dimanche.mjs comptes 300 | PSQL     crée des personnes inventées, dont deux admins (tout commence par « essai- »)
 *   node apps/api/scripts/essai-dimanche.mjs lancer http://localhost:8080 300
 *   node apps/api/scripts/essai-dimanche.mjs effacer | PSQL         efface tout ce que les deux autres ont créé
 *
 * PSQL, sur le serveur : docker compose -f docker-compose.prod.yml exec -T db psql -v ON_ERROR_STOP=1 -U rassemble -d rassemble
 * ESSAI_MOT_DE_PASSE : mot de passe de ces comptes, 12 caractères au moins. Jamais sur une base qui contient de vraies personnes.
 * Toute adresse qui n'est pas locale est refusée, sauf avec --serveur-de-test=<nom exact du serveur>.
 */
import { randomUUID } from 'node:crypto'
import * as argon2 from 'argon2'
import { io } from 'socket.io-client'

const LEADERS = 5
const ADMINS = 2
const GROUP_SIZE = 20
const SEATS = 20
const PLAN = 'essai-plan'
const SERVICE = 'essai-culte'
const MEAL = 'essai-repas'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const range = (n) => Array.from({ length: n }, (_, i) => i)
const email = (i) => `essai-${i}@exemple.invalid`
const personId = (i) => `essai-p-${i}`
const groupOf = (i) => `essai-g-${Math.floor(i / GROUP_SIZE)}`

// ── Données inventées ──

async function accountsSql(members, password) {
  const hash = await argon2.hash(password)
  const all = range(members + LEADERS + ADMINS)
  const rows = (list) => list.map((values) => `(${values.join(', ')})`).join(',\n')
  const role = (i) => (i >= members + LEADERS ? 'admin' : 'member')
  const leaders = all.slice(members, members + LEADERS)
  return `BEGIN;
INSERT INTO people (id, "firstName", "lastName", gender, email, status, tags, "joinedAt") VALUES
${rows(all.map((i) => [`'${personId(i)}'`, `'Prénom${i}'`, `'Essai${i}'`, `'F'`, `'${email(i)}'`, `'membre'`, `'{}'`, `'2026-01-01'`]))};
INSERT INTO users (id, email, "passwordHash", role, "personId") VALUES
${rows(all.map((i) => [`'essai-u-${i}'`, `'${email(i)}'`, `'${hash}'`, `'${role(i)}'`, `'${personId(i)}'`]))};
INSERT INTO access_roles (id, name, permissions) VALUES ('essai-role', 'Essai accueil', '{attendance}');
INSERT INTO "_AccessRoleToUser" ("A", "B") VALUES ${leaders.map((i) => `('essai-role', 'essai-u-${i}')`).join(', ')};
INSERT INTO groups (id, name, category) VALUES ${[...new Set(range(members).map(groupOf))].map((g) => `('${g}', '${g}', 'maison')`).join(', ')};
INSERT INTO group_members ("groupId", "personId") VALUES ${range(members).map((i) => `('${groupOf(i)}', '${personId(i)}')`).join(', ')};
INSERT INTO service_types (id, name, "defaultTime") VALUES ('essai-type', 'Essai', '10:30');
INSERT INTO teams (id, name, tag, positions) VALUES ('essai-equipe', 'Essai', 'essai', '{Accueil}');
INSERT INTO plans (id, "serviceTypeId", title, date) VALUES ('${PLAN}', 'essai-type', 'Essai', now() + interval '7 days');
INSERT INTO assignments (id, "planId", "personId", "teamId", position) VALUES ${range(members / 5).map((i) => `('essai-a-${i}', '${PLAN}', '${personId(i)}', 'essai-equipe', 'Accueil')`).join(', ')};
INSERT INTO events (id, title, category, start, "durationMin") VALUES ('${SERVICE}', 'Essai culte', 'culte', now(), 90);
INSERT INTO events (id, title, category, start, "durationMin", "registrationEnabled", capacity, "maxPerSignup") VALUES ('${MEAL}', 'Essai repas', 'communaute', now() + interval '7 days', 90, true, ${SEATS}, 2);
COMMIT;`
}

const CLEAN_SQL = `BEGIN;
DELETE FROM journal_entries WHERE "authorId" LIKE 'essai-u-%';
DELETE FROM creations WHERE "authorId" LIKE 'essai-u-%';
${['events', 'plans', 'groups', 'teams', 'service_types', 'access_roles', 'people'].map((table) => `DELETE FROM ${table} WHERE id LIKE 'essai-%';`).join('\n')}
COMMIT;`

// ── Mesures ──

const calls = new Map()
function record(kind, ms, status) {
  if (!calls.has(kind)) calls.set(kind, { times: [], statuses: {} })
  const entry = calls.get(kind)
  entry.times.push(ms)
  entry.statuses[status] = (entry.statuses[status] ?? 0) + 1
}
function printCalls(title) {
  console.log(`\n${title}`)
  console.table(Object.fromEntries([...calls].map(([kind, { times, statuses }]) => {
    times.sort((a, b) => a - b)
    const at = (share) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * share))])
    return [kind, { nombre: times.length, 'médiane ms': at(0.5), '95 % ms': at(0.95), 'pire ms': at(1), réponses: Object.entries(statuses).map(([s, n]) => `${s}×${n}`).join(' ') }]
  })))
  calls.clear()
}

// ── Un téléphone : mêmes règles que lib/api.ts, lib/realtime.ts, lib/reconnect.ts et store/load.ts ──

/** No answer from the API (ConnectionError in the web app). */
class Down extends Error {}

const retryDelay = (n) => Math.min(2_000 * 2 ** n, 60_000) * (0.75 + Math.random() / 2)

const count = { reloads: 0, dropped: 0, stuck: 0, toasts: 0, interruptions: 0 }

class Phone {
  constructor(base, i, password) {
    Object.assign(this, { base, i, password, loads: 0, waiting: 0, attempts: 0, failures: 0, lastReload: -Infinity, data: null })
  }

  async send(kind, method, path, body) {
    const start = performance.now()
    const headers = { 'content-type': 'application/json', ...(this.session && { authorization: `Bearer ${this.session.accessToken}` }), ...(this.socket?.id && { 'x-socket-id': this.socket.id }) }
    const res = await fetch(`${this.base}/api${path}`, { method, headers, body: body && JSON.stringify(body) }).catch(() => null)
    const text = await res?.text().catch(() => null)
    const json = res?.headers.get('content-type')?.includes('json')
    const down = text == null || (res.status >= 500 && !json)
    record(kind, performance.now() - start, down ? 'coupure' : res.status)
    if (down) throw new Down()
    return { status: res.status, data: json ? JSON.parse(text) : text }
  }

  async call(kind, method, path, body) {
    const res = await this.send(kind, method, path, body)
    if (res.status !== 401) return res
    await this.refresh()
    return this.send(kind, method, path, body)
  }

  async refresh() {
    this.refreshing ??= this.send('session renouvelée', 'POST', '/auth/refresh', { refreshToken: this.session.refreshToken }).finally(() => (this.refreshing = null))
    const { status, data } = await this.refreshing
    if (status !== 200) throw new Down()
    this.session = data
  }

  /** Tries again as a person would, until it works. Returns the number of refusals. */
  async signIn() {
    for (let refusals = 0; ; refusals++) {
      const res = await this.send('connexion', 'POST', '/auth/login', { email: email(this.i), password: this.password }).catch(() => null)
      if (res?.status === 200) {
        this.session = res.data
        await this.load()
        return refusals
      }
      await sleep(res?.status === 429 ? 15_000 : 3_000)
    }
  }

  async load() {
    const id = ++this.loads
    this.waiting++
    const res = await this.call('chargement', 'GET', '/bootstrap').catch(() => null)
    this.waiting--
    this.busy = res?.status === 503
    if (id !== this.loads) return void count.dropped++
    if (res?.status === 200) {
      this.data = res.data
      this.attempts = 0
      this.follow()
    } else if (res) {
      // An error of the API: a toast, or on the first load a screen that tries again by itself if the server was too busy, or waits for a click.
      count[this.data ? 'toasts' : 'stuck']++
      if (!this.data) setTimeout(() => this.load(), this.busy ? retryDelay(this.attempts++) : 5_000)
    } else {
      count.interruptions++
      this.close()
      setTimeout(() => this.load(), retryDelay(this.attempts++))
    }
  }

  reloadSoon() {
    if (this.reloading) this.changedMeanwhile = true
    else this.timer ??= setTimeout(() => this.reload(), Math.max(300, 3_000 - (Date.now() - this.lastReload)) + Math.random() * 1_000)
  }

  /** One at a time: what changes meanwhile is read by a single one after it. */
  async reload() {
    this.timer = undefined
    this.lastReload = Date.now()
    this.changedMeanwhile = false
    this.reloading = true
    count.reloads++
    await this.load()
    this.reloading = false
    if (!this.socket) return
    if (this.busy) this.timer = setTimeout(() => this.reload(), retryDelay(this.failures++))
    else {
      this.failures = 0
      if (this.changedMeanwhile) this.reloadSoon()
    }
  }

  follow() {
    if (this.socket) return
    let connectedBefore = false
    let refusals = 0
    const socket = (this.socket = io(this.base, { path: '/socket.io', forceNew: true, auth: (cb) => cb({ token: this.session.accessToken }) }))
    socket.on('connect', () => {
      if (connectedBefore || refusals > 0) this.reloadSoon()
      connectedBefore = true
      refusals = 0
    })
    socket.on('disconnect', (reason) => reason === 'io server disconnect' && socket.connect())
    socket.on('connect_error', () => {
      if (socket.active) return
      const wait = refusals === 0 ? 0 : Math.min(2_000 * 2 ** (refusals - 1), 60_000)
      refusals++
      setTimeout(() => this.refresh().then(() => socket.connect(), () => {}), wait)
    })
    socket.on('invalidate', () => this.reloadSoon())
  }

  close() {
    this.socket?.disconnect()
    this.socket = undefined
    clearTimeout(this.timer)
    this.timer = undefined
  }

  /** A write the person repeats, with the same id, until the API accepts it. */
  async write(kind, method, path, body) {
    let res
    for (let n = 0; n < 60; n++) {
      res = await this.call(kind, method, path, body).catch(() => null)
      if (res && res.status < 409) return res
      await sleep(2_000)
    }
    throw new Error(`${kind} : refusé pendant deux minutes (${res?.status ?? 'coupure'} ${res?.data?.message ?? ''})`)
  }
}

// ── Le dimanche ──

let failures = 0
function check(title, ok, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? '✓' : '✗'} ${title}${detail && ` : ${detail}`}`)
}

/** Runs `job` for each item, spread over `ms`. */
const spread = (items, ms, job) => Promise.all(items.map(async (item, n) => {
  await sleep((n * ms) / items.length)
  return job(item, n)
}))

async function sunday(base, members, password) {
  const phones = range(members + LEADERS + ADMINS).map((i) => new Phone(base, i, password))
  const leaders = phones.slice(members, members + LEADERS)
  const admins = phones.slice(members + LEADERS)
  const people = phones.slice(0, members)
  const connected = () => phones.filter((p) => p.socket?.connected).length
  /** Until every phone is connected and quiet. */
  const settle = async (max = 120_000) => {
    const start = Date.now()
    let before
    while (Date.now() - start < max && !(connected() === phones.length && before === count.reloads + count.dropped && phones.every((p) => !p.timer && !p.waiting))) {
      before = count.reloads + count.dropped
      await sleep(5_000)
    }
    if (Date.now() - start >= max) check('tous les téléphones reviennent au calme', false, `${connected()} connectés sur ${phones.length}`)
    return Math.round((Date.now() - start) / 1000)
  }

  console.log(`${phones.length} téléphones se connectent en 10 secondes…`)
  const start = Date.now()
  // Those who work that morning arrive first.
  await Promise.all([...leaders, ...admins].map((p) => p.signIn()))
  const refusals = await spread(people, 10_000, (p) => p.signIn())
  console.log(`Tous connectés en ${Math.round((Date.now() - start) / 1000)} s ; ${refusals.filter(Boolean).length} personnes refusées au moins une fois ; ${count.stuck} écrans d’erreur au premier chargement.`)
  await settle()
  printCalls('Arrivée')

  console.log('Affluence pendant 60 secondes : pointages, réponses, inscriptions, messages et planning…')
  Object.assign(count, { reloads: 0, dropped: 0, stuck: 0, toasts: 0, interruptions: 0 })
  const arrived = people.slice(0, 200)
  const answering = people.slice(0, members / 5)
  const hungry = people.slice(-SEATS * 3)
  const date = new Date().toISOString()
  const point = (p, by) => by.write('pointage', 'POST', '/check-ins', { id: randomUUID(), personId: personId(p.i), eventId: SERVICE, eventName: 'Essai culte', date })
  const items = range(20).map((n) => ({ id: randomUUID(), kind: 'item', title: `Essai ${n}`, durationMin: 5 }))
  const sent = []
  const [, , signUps] = await Promise.all([
    // One person in ten is ticked on two tablets at the same instant.
    spread(arrived, 60_000, (p, n) => Promise.all([point(p, leaders[n % 3]), ...(n % 10 ? [] : [point(p, leaders[3])])])),
    spread(answering, 60_000, (p, n) => p.write('réponse', 'PATCH', `/plans/${PLAN}/assignments/essai-a-${p.i}`, { status: n % 3 ? 'confirmed' : 'declined' })),
    // All at once: the sign-ups have just been announced.
    sleep(15_000).then(() => Promise.all(hungry.map((p, n) => p.write('inscription', 'POST', `/events/${MEAL}/registrations`, { id: randomUUID(), seats: 1 + (n % 2) })))),
    spread(people.filter((_, n) => n % 4 === 0), 60_000, async (p) => {
      const message = { id: randomUUID(), text: `Bonjour de ${p.i}` }
      sent.push({ ...message, groupId: groupOf(p.i) })
      await p.write('message', 'POST', `/groups/${groupOf(p.i)}/messages`, message)
    }),
    // One change after the other, as a person does.
    (async () => {
      for (const item of items) await Promise.all([admins[0].write('planning', 'POST', `/plans/${PLAN}/items`, item), sleep(3_000)])
    })(),
  ])
  console.log(`Calme revenu ${await settle()} s après la dernière action. Rechargements : ${count.reloads}, dont ${count.dropped} réponses arrivées trop tard ; ${count.toasts} messages d’erreur, ${count.interruptions} interruptions.`)
  printCalls('Affluence')

  console.log('Coupure du réseau de la salle : tous les téléphones reviennent au même instant…')
  Object.assign(count, { reloads: 0, dropped: 0 })
  for (const p of phones) p.socket?.io.engine.close()
  // Changed while nobody listens.
  await admins[1].write('planning', 'PATCH', `/plans/${PLAN}`, { title: 'Essai après la coupure' })
  console.log(`Tous revenus et à jour en ${await settle()} s, ${count.reloads} rechargements.`)
  printCalls('Retour du réseau')

  console.log('Un geste à la fois : combien de téléphones rechargent ?')
  const joker = people[0]
  const gestures = {
    'un pointage': () => point(people[members - 1], leaders[4]),
    'un message de groupe': () => joker.write('message', 'POST', `/groups/${groupOf(0)}/messages`, { id: randomUUID(), text: 'Seul' }).then((r) => sent.push({ ...r.data })),
    'une réponse au planning': () => joker.write('réponse', 'PATCH', `/plans/${PLAN}/assignments/essai-a-0`, { status: 'declined' }),
    'une inscription': () => people[members - SEATS * 3 - 1].write('inscription', 'POST', `/events/${MEAL}/registrations`, { id: randomUUID(), seats: 1 }).then((r) => signUps.push(r)),
    'un changement du planning': () => admins[1].write('planning', 'PATCH', `/plans/${PLAN}`, { title: 'Essai fini' }),
  }
  for (const [title, act] of Object.entries(gestures)) {
    count.reloads = 0
    await act()
    await settle()
    console.log(`  ${title} : ${count.reloads} téléphones sur ${phones.length}`)
  }

  console.log('\nVérifications')
  const read = async (path) => (await admins[0].call('contrôle', 'GET', path)).data
  const { checkIns } = await read(`/history/events/${SERVICE}`)
  const expected = new Set([...arrived, people[members - 1]].map((p) => personId(p.i)))
  check('chaque personne pointée une fois, et une seule', checkIns.length === expected.size && checkIns.every((c) => expected.has(c.personId)), `${checkIns.length} pointages pour ${expected.size} personnes`)

  const { registrations } = await read(`/history/events/${MEAL}`)
  const taken = registrations.filter((r) => r.status === 'confirmed').reduce((sum, r) => sum + r.seats, 0)
  check('aucune place donnée deux fois', taken <= SEATS, `${taken} places prises sur ${SEATS}, ${registrations.length} inscriptions`)
  check('chacun a gardé la réponse reçue à son inscription', registrations.length === signUps.length && signUps.every(({ data }) => registrations.some((r) => r.id === data.id && r.status === data.status)))

  const fresh = await admins[0].call('contrôle', 'GET', '/bootstrap')
  const plan = fresh.data.plans.find((p) => p.id === PLAN)
  check('chaque réponse au planning est gardée', answering.every((p, n) => plan.assignments.find((a) => a.personId === personId(p.i)).status === (n % 3 ? 'confirmed' : 'declined')))
  check('le déroulé est complet et dans l’ordre', plan.items.map((x) => x.id).join() === items.map((x) => x.id).join())

  let leaks = 0
  let lost = 0
  let different = 0
  for (let from = 0; from < phones.length; from += 10) {
    await Promise.all(phones.slice(from, from + 10).map(async (p) => {
      const { data } = await p.call('contrôle', 'GET', '/bootstrap')
      // admins[1] made the last change itself: its screen is not told to reload.
      if (p !== admins[1] && JSON.stringify(data) !== JSON.stringify(p.data)) different++
      if (p.i >= members) return
      const own = groupOf(p.i)
      const other = groupOf((p.i + GROUP_SIZE) % members)
      const [mine, theirs] = await Promise.all([own, other].map((g) => p.call('contrôle', 'GET', `/groups/${g}/messages`)))
      leaks += p.data.groupMessages.filter((m) => m.groupId !== own).length + (theirs.data.groupMessages?.length ?? 0)
      const texts = mine.data.groupMessages.map((m) => m.id)
      lost += sent.filter((m) => m.groupId === own && texts.filter((id) => id === m.id).length !== 1).length
    }))
  }
  check('chaque téléphone montre ce que contient la base', different === 0, `${different} téléphones différents`)
  check('aucun message reçu hors de son groupe', leaks === 0)
  check('aucun message perdu ou en double', lost === 0, `${sent.length} messages`)

  const attacked = email(members - 1)
  const tries = []
  for (const n of range(12)) tries.push((await people[0].send('attaque', 'POST', '/auth/login', { email: attacked, password: `faux-${n}` })).status)
  check('un seul compte attaqué est freiné', tries.at(-1) === 429, tries.join(' '))
  const other = await people[0].send('connexion', 'POST', '/auth/login', { email: email(0), password })
  check('les autres comptes se connectent encore', other.status === 200, `réponse ${other.status}`)
  printCalls('Contrôles')
  for (const p of phones) p.close()
}

// ── Commandes ──

const [command, ...args] = process.argv.slice(2)
const members = Number(args.findLast((x) => /^\d+$/.test(x)) ?? 150)
const password = process.env.ESSAI_MOT_DE_PASSE

function target() {
  const url = new URL(args[0])
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (!local && !args.includes(`--serveur-de-test=${url.hostname}`)) throw new Error(`${url.hostname} n’est pas une adresse locale. Si c’est bien votre serveur de test, ajoutez --serveur-de-test=${url.hostname}`)
  return url.origin
}

try {
  if (command === 'effacer') console.log(CLEAN_SQL)
  else if (!['comptes', 'lancer'].includes(command)) throw new Error('Commandes : comptes <nombre>, lancer <adresse> <nombre>, effacer')
  else if (!password || password.length < 12) throw new Error('ESSAI_MOT_DE_PASSE : au moins 12 caractères.')
  else if (members < 100 || members % 10) throw new Error('Nombre de membres : au moins 100, multiple de 10.')
  else if (command === 'comptes') console.log(await accountsSql(members, password))
  else await sunday(target(), members, password)
} catch (err) {
  console.error(err.message)
  process.exit(1)
}
// Not process.exit(): it would cut short what a pipe has not read yet.
process.exitCode = failures ? 1 : 0
