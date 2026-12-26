import { DurableObject } from 'cloudflare:workers'
import { publicRecipe, type PublicRecipe, type Shared } from '../src/shared.ts'
import { lastDays, type HouseStats, type Stats } from '../src/stats.ts'
import { validOps, type Op } from '../src/sync.ts'
import { ImportError, readFree, readKitchen, readLook, readRecipe, type Photo, type Reader } from './claude.ts'
import { fromHtml, pageText } from './recipe.ts'

type Env = { HOUSEHOLD: DurableObjectNamespace<Household>; HOUSEHOLD_CODE?: string; ANTHROPIC_API_KEY?: string; SCAN_MODEL: string; AI: Ai; ASSETS: Fetcher }
// Counted in quick readings, each about 1% of the free daily allowance. The careful reader costs about four times as much.
// Friends share that allowance, so they are capped to leave most of it for the owner's household.
const IMPORTS_PER_DAY = 80, FRIEND_IMPORTS = 10, ALL_FRIENDS_IMPORTS = 30, CAREFUL = 4, MAX_FRIENDS = 20, INVITE_DAYS = 7, MAX_SHARED = 1000
const YEAR = 31_536_000, MAX_PAGE = 4_000_000, MAX_SCAN = 14_000_000
const TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
const json = (body: unknown, status = 200, headers = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } })

// Letters and numbers that can't be mistaken for each other: 32 of them, so every byte maps evenly.
const random = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghjkmnpqrstuvwxyz123456789'[b & 31]).join('')
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
const digest = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const plain = (code: string) => code.toLowerCase().replace(/[^a-z\d]/g, '')
const label = (x: unknown) => typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, 40) : ''
const FRIEND = /^[a-f\d]{16}$/
const household = (env: Env, house: string) => env.HOUSEHOLD.get(env.HOUSEHOLD.idFromName(house === 'home' ? 'home' : 'friend:' + house))

export default {
  // Each household is its own object with its own database, connections and code. "home" is the owner's; it also
  // keeps the list of friends' households, so signing in and joining always go there. The cookie only picks which
  // household to ask: that household then checks the signature with its own code.
  fetch(req: Request, env: Env) {
    const path = new URL(req.url).pathname, asked = /(?:^|;\s*)ts=([a-f\d]{16})\./.exec(req.headers.get('cookie') ?? '')?.[1]
    const house = path === '/api/login' || path === '/api/join' ? 'home' : asked ?? 'home', to = new Request(req)
    to.headers.set('x-house', house)
    return household(env, house).fetch(to)
  },
}

export class Household extends DurableObject<Env> {
  sql = this.ctx.storage.sql
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }
  /** Only the owner's household and invited ones get tables, so made-up cookies store nothing. */
  open() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rec (c TEXT, id TEXT, v TEXT, seq INTEGER, n INTEGER, PRIMARY KEY (c, id));
      CREATE INDEX IF NOT EXISTS rec_seq ON rec (seq);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER, at INTEGER);
      CREATE TABLE IF NOT EXISTS info (k TEXT PRIMARY KEY, v TEXT);
      CREATE TABLE IF NOT EXISTS friends (id TEXT PRIMARY KEY, name TEXT, key TEXT UNIQUE, since INTEGER);
      CREATE TABLE IF NOT EXISTS invites (id INTEGER PRIMARY KEY, name TEXT, key TEXT UNIQUE, until INTEGER, used INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS out (id TEXT PRIMARY KEY, todo INTEGER);
      CREATE TABLE IF NOT EXISTS shared (id TEXT PRIMARY KEY, house TEXT, rid TEXT, v TEXT, UNIQUE (house, rid));
      CREATE TABLE IF NOT EXISTS days (d TEXT PRIMARY KEY, reads INTEGER DEFAULT 0);`)
  }
  house = ''
  opened = false
  /** Tables may be newer than this household, and another household's call can be what wakes it. */
  ready() { if (!this.opened) { this.open(); this.opened = true } }
  info(k: string) {
    if (!this.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'info'").toArray().length) return ''
    return this.sql.exec<{ v: string }>('SELECT v FROM info WHERE k = ?', k).toArray()[0]?.v ?? ''
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url), path = url.pathname, house = req.headers.get('x-house')!, home = house === 'home'
    if (home) this.ready()
    this.house = house
    const code = home ? this.env.HOUSEHOLD_CODE ?? '' : this.info('code')
    if (home && code.length < 10) return json({ error: 'Set HOUSEHOLD_CODE (10 or more characters) first.' }, 503)
    const socket = req.headers.get('upgrade') === 'websocket'
    // Only this site's own pages may change things or open a connection.
    if ((req.method !== 'GET' || socket) && req.headers.get('origin') !== url.origin) return json({ error: 'Wrong origin' }, 403)
    if (path === '/api/login' && req.method === 'POST') return this.login(req, code)
    if (path === '/api/join' && req.method === 'POST') return this.join(req)
    if (path === '/api/logout' && req.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': this.cookie('', 0) })
    if (!code || !await this.signedIn(req, code)) return json({ error: 'Sign in' }, 401)
    this.ready()
    if (!this.info('house')) this.keep('house', house) // so it knows itself when woken by a message
    if (path === '/api/me') return json({ ok: true, house, name: this.info('name'), build: await this.build(url.origin), scan: true, reader: home && this.env.ANTHROPIC_API_KEY ? 'Claude' : 'Cloudflare' })
    if (path === '/api/sync' && socket) {
      const pair = new WebSocketPair()
      this.ctx.acceptWebSocket(pair[1])
      return new Response(null, { status: 101, webSocket: pair[0] })
    }
    if (path === '/api/import/link' && req.method === 'POST') return this.importing(() => this.link(req, url.host))
    if (path === '/api/import/scan' && req.method === 'POST') return this.importing(() => this.scan(req))
    if (path === '/api/import/kitchen' && req.method === 'POST') return this.importing(async () => { const { photos } = await this.photos(req); return json({ items: await readKitchen(await this.free(CAREFUL), photos) }) })
    if (path === '/api/import/drawing' && req.method === 'POST') return this.importing(async () => { const { photos, title, ings } = await this.photos(req); return json({ look: await readLook(await this.free(), photos[0], title, ings) }) })
    if (path === '/api/shared') return json({ recipes: await this.browse(house) })
    if (home && path === '/api/house/name' && req.method === 'POST') {
      const name = label((await req.json<{ name?: unknown }>().catch(() => null))?.name)
      if (!name) return json({ error: 'Give your household a name.' }, 422)
      this.keep('name', name); return json({ name })
    }
    if (home && path === '/api/stats') return json(await this.stats())
    if (path === '/api/house') return json(home ? this.friends() : { name: this.info('name'), code })
    if (home && path.startsWith('/api/friends/') && req.method === 'POST') return this.manage(path.slice(13), req, url.origin)
    return json({ error: 'Not found' }, 404)
  }

  keep(k: string, v: string) { this.sql.exec('INSERT OR REPLACE INTO info VALUES (?, ?)', k, v) }

  /** The current app's script name, so open apps can tell when they are out of date. */
  async build(origin: string) {
    const page = await this.env.ASSETS.fetch(origin + '/').then(r => r.text()).catch(() => '')
    return /\/(index-[\w-]+\.js)"/.exec(page)?.[1]
  }

  // ---- login: one shared code, remembered on each phone for a year ----
  cookie = (v: string, age: number) => `ts=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`
  key = (code: string) => crypto.subtle.importKey('raw', new TextEncoder().encode(code), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  sign = async (code: string, msg: string) => hex(await crypto.subtle.sign('HMAC', await this.key(code), new TextEncoder().encode(msg)))
  async session(code: string, house: string) {
    const exp = String(Date.now() + YEAR * 1000)
    return this.cookie(`${house === 'home' ? '' : house + '.'}${exp}.${await this.sign(code, 'session ' + exp)}`, YEAR)
  }
  async signedIn(req: Request, code: string) {
    const [exp, sig] = (/(?:^|;\s*)ts=(?:[a-f\d]{16}\.)?([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1] ?? '').split('.')
    if (!exp || !/^[\da-f]{64}$/.test(sig ?? '') || !(+exp > Date.now())) return false
    return crypto.subtle.verify('HMAC', await this.key(code), Uint8Array.from(sig.match(/../g)!, h => parseInt(h, 16)), new TextEncoder().encode('session ' + exp))
  }
  /** Count an event within a time window; false once the limit is reached. */
  allow(k: string, limit: number, ms: number, by = 1) {
    const now = Date.now(), row = this.sql.exec<{ v: number; at: number }>('SELECT v, at FROM meta WHERE k = ?', k).toArray()[0]
    const live = row && now - row.at < ms
    if (live && row.v + by > limit) return false
    this.sql.exec('INSERT OR REPLACE INTO meta VALUES (?, ?, ?)', k, live ? row.v + by : by, live ? row.at : now)
    return true
  }
  /** Limits guesses from one place, and more loosely from everywhere. */
  tries(req: Request) {
    const k = 'login:' + (req.headers.get('cf-connecting-ip') ?? ''), ms = 15 * 60_000
    this.sql.exec("DELETE FROM meta WHERE k LIKE 'login:%' AND at < ?", Date.now() - ms)
    return this.allow(k, 10, ms) && this.allow('login', 30, ms) ? k : null
  }
  /** Only failures count towards the limits. */
  worked(k: string) { this.sql.exec('DELETE FROM meta WHERE k = ?', k); this.sql.exec("UPDATE meta SET v = max(v - 1, 0) WHERE k = 'login'") }
  async login(req: Request, code: string) {
    const body = await req.json<{ code?: unknown }>().catch(() => null)
    const given = typeof body?.code === 'string' ? body.code.trim().slice(0, 200) : '', k = this.tries(req)
    if (!k) return json({ error: 'Too many tries. Wait 15 minutes.' }, 429)
    let cookie = ''
    if (await this.sign(code, 'check ' + given) === await this.sign(code, 'check ' + code)) cookie = await this.session(code, 'home')
    else {
      const f = this.sql.exec<{ id: string }>('SELECT id FROM friends WHERE key = ?', await digest(plain(given))).toArray()[0]
      if (f) cookie = await household(this.env, f.id).enter(f.id)
    }
    if (!cookie) return json({ error: "That code isn't right." }, 401)
    this.worked(k)
    return json({ ok: true }, 200, { 'set-cookie': cookie })
  }

  // ---- friends' households, looked after by the owner's. The owner's app sees their names and usage totals, never what's in their data ----
  friends() {
    return { friends: this.sql.exec('SELECT id, name, since FROM friends ORDER BY since').toArray(),
      invites: this.sql.exec('SELECT id, name, until FROM invites WHERE used = 0 AND until > ? ORDER BY id', Date.now()).toArray() }
  }
  async manage(what: string, req: Request, origin: string) {
    const { id, name } = await req.json<{ id?: unknown; name?: unknown }>().catch(() => ({ id: '', name: '' }))
    if (what === 'invite') {
      const who = label(name), now = Date.now()
      if (!who) return json({ error: 'Say who the invite is for.' }, 422)
      this.sql.exec('DELETE FROM invites WHERE used = 1 OR until <= ?', now)
      if (this.sql.exec<{ n: number }>('SELECT (SELECT count(*) FROM friends) + (SELECT count(*) FROM invites) n').one().n >= MAX_FRIENDS) return json({ error: `There is room for ${MAX_FRIENDS} households, including open invites.` }, 422)
      const token = random(20)
      this.sql.exec('INSERT INTO invites (name, key, until) VALUES (?, ?, ?)', who, await digest(token), now + INVITE_DAYS * 864e5)
      return json({ link: `${origin}/#/join/${token}`, days: INVITE_DAYS })
    }
    if (what === 'cancel') { this.sql.exec('DELETE FROM invites WHERE id = ? AND used = 0', Number(id) || 0); return json({ ok: true }) }
    if (what === 'unshare') { // the owner can take anything out of the collection
      const s = this.sql.exec<{ house: string; rid: string }>('SELECT house, rid FROM shared WHERE id = ?', String(id)).toArray()[0]
      if (s) { await (s.house === 'home' ? this : household(this.env, s.house)).retract(s.rid); this.sql.exec('DELETE FROM shared WHERE id = ?', String(id)) }
      return json({ ok: true })
    }
    if (typeof id !== 'string' || !FRIEND.test(id) || !this.sql.exec('SELECT 1 FROM friends WHERE id = ?', id).toArray().length) return json({ error: 'That household is no longer here.' }, 404)
    if (what === 'remove') {
      await household(this.env, id).erase()
      this.sql.exec('DELETE FROM friends WHERE id = ?', id)
      this.sql.exec('DELETE FROM shared WHERE house = ?', id)
      return json({ ok: true })
    }
    if (what === 'code') {
      const code = this.newCode()
      await household(this.env, id).recode(code)
      this.sql.exec('UPDATE friends SET key = ? WHERE id = ?', await digest(plain(code)), id)
      return json({ code })
    }
    return json({ error: 'Not found' }, 404)
  }
  newCode = () => random(12).replace(/(.{4})(?=.)/g, '$1-')
  async join(req: Request) {
    const body = await req.json<{ token?: unknown; name?: unknown }>().catch(() => null), name = label(body?.name), k = this.tries(req)
    if (!k) return json({ error: 'Too many tries. Wait 15 minutes.' }, 429)
    if (!name) return json({ error: 'Give your household a name.' }, 422)
    const key = await digest(typeof body?.token === 'string' ? body.token.slice(0, 100) : '')
    // Marked as used before anything else, so one link can't make two households.
    const invite = this.sql.exec<{ id: number }>('UPDATE invites SET used = 1 WHERE key = ? AND used = 0 AND until > ? RETURNING id', key, Date.now()).toArray()[0]
    if (!invite) return json({ error: 'This invite has been used or has run out. Ask for a new one.' }, 410)
    const id = hex(crypto.getRandomValues(new Uint8Array(8))), code = this.newCode()
    try {
      const cookie = await household(this.env, id).create(id, name, code)
      this.sql.exec('INSERT INTO friends VALUES (?, ?, ?, ?)', id, name, await digest(plain(code)), Date.now())
      this.worked(k)
      return json({ name, code }, 200, { 'set-cookie': cookie })
    } catch (e) {
      console.error(e); this.sql.exec('UPDATE invites SET used = 0 WHERE id = ?', invite.id)
      return json({ error: 'Something went wrong. Try again.' }, 500)
    }
  }
  // Called by the owner's household on a friend's one. None of these can be reached from the web.
  async create(id: string, name: string, code: string) {
    this.open()
    this.sql.exec("INSERT INTO info VALUES ('name', ?), ('code', ?)", name, code)
    return this.session(code, id)
  }
  async enter(id: string) { const code = this.info('code'); return code ? this.session(code, id) : '' }
  hangUp() { for (const ws of this.ctx.getWebSockets()) try { ws.close(1000) } catch { /* closing */ } }
  async recode(code: string) { this.sql.exec("UPDATE info SET v = ? WHERE k = 'code'", code); this.hangUp() }
  async erase() { this.hangUp(); await this.ctx.storage.deleteAll() }
  /** Counts a friend's reading against everyone's allowance. */
  async friendImport(by: number) { return this.allow('friends', ALL_FRIENDS_IMPORTS, 864e5, by) && this.allow('scan', IMPORTS_PER_DAY, 864e5, by) }

  // ---- syncing: the last change to a record wins; deletions are kept as empty records ----
  seq = () => this.sql.exec<{ s: number | null }>('SELECT max(seq) s FROM rec').one().s ?? 0
  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    let m: { t?: string; cs?: unknown; since?: unknown; ops?: unknown; ks?: unknown }
    try { m = JSON.parse(raw as string) } catch { return }
    if (m.t === 'hello' || m.t === 'ops') this.count(0)
    if (m.t === 'hello') {
      const seq = this.seq()
      let since = Number(m.since) || 0
      const current = Array.isArray(m.cs) // apps from before 'foods' existed fail on it, so they are never sent it
      ws.serializeAttachment({ current })
      // Start again if this phone knows nothing, or knows a database that no longer exists. Old apps get everything, deletions included.
      const fresh = current && (!since || since > seq)
      if (fresh || !current) since = 0
      const ops = this.sql.exec<{ c: string; id: string; v: string | null }>('SELECT c, id, v FROM rec WHERE seq > ? ORDER BY n', since).toArray()
        .filter(r => current ? since || r.v !== null : r.c !== 'foods').map(r => ({ c: r.c, id: r.id, v: r.v && JSON.parse(r.v) }))
      for (let i = 0; i < ops.length; i += 100) ws.send(JSON.stringify({ t: 'ops', ops: ops.slice(i, i + 100), fresh: fresh && !i }))
      ws.send(JSON.stringify({ t: 'ready', seq, fresh: fresh && !ops.length }))
    } else if (m.t === 'ops') {
      if (!validOps(m.ops)) { ws.send(JSON.stringify({ t: 'bad', ks: m.ks })); return }
      this.change(m.ops.map(({ c, id, v }) => ({ c, id, v })), ws, m.ks)
    }
  }
  /** Save changes and pass them to every other phone in the household. */
  change(ops: Op[], ws?: WebSocket, ks?: unknown) {
    let seq = this.seq(), sharing = false
    this.ctx.storage.transactionSync(() => {
      for (const o of ops) {
        seq++
        this.sql.exec('INSERT INTO rec VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT (c, id) DO UPDATE SET v = ?3, seq = ?4', o.c, o.id, o.v && JSON.stringify(o.v), seq)
        if (o.c !== 'recipes') continue
        if ((o.v as { shared?: unknown } | null)?.shared === true) { sharing = true; this.sql.exec('INSERT INTO out VALUES (?, 1) ON CONFLICT (id) DO UPDATE SET todo = todo + 1', o.id) }
        else if (this.sql.exec('UPDATE out SET todo = todo + 1 WHERE id = ? RETURNING id', o.id).toArray().length) sharing = true
      }
    })
    ws?.send(JSON.stringify({ t: 'ack', ks, seq }))
    if (sharing) this.ctx.waitUntil(this.publish().catch(e => console.error(e))) // tried again when anyone here opens the collection
    const out = JSON.stringify({ t: 'ops', ops, seq }), old = JSON.stringify({ t: 'ops', ops: ops.filter(o => o.c !== 'foods'), seq })
    for (const other of this.ctx.getWebSockets()) if (other !== ws) try { other.send(other.deserializeAttachment()?.current ? out : old) } catch { /* closing */ }
  }

  // ---- the shared collection: kept by the owner's household, filled from each household's own records ----
  // A recipe is shared while its record says so. "out" lists what has been passed on, with todo above 0 until the latest version has.
  publishing: Promise<void> = Promise.resolve()
  publish() { return this.publishing = this.publishing.catch(() => {}).then(() => this.sendOut()) }
  async sendOut() {
    const house = this.info('house'), to = house === 'home' ? this : household(this.env, 'home')
    for (;;) {
      const rows = this.sql.exec<{ id: string; todo: number; v: string | null }>("SELECT out.id, todo, v FROM out LEFT JOIN rec ON c = 'recipes' AND rec.id = out.id WHERE todo > 0 LIMIT 50").toArray()
      if (!rows.length) return
      const items = rows.map(r => { const v = r.v && JSON.parse(r.v); return { rid: r.id, recipe: v?.shared === true ? publicRecipe(v) : null } })
      await to.collect(house, items)
      rows.forEach((r, k) => { // unless it changed again meanwhile
        if (items[k].recipe) this.sql.exec('UPDATE out SET todo = 0 WHERE id = ? AND todo = ?', r.id, r.todo)
        else this.sql.exec('DELETE FROM out WHERE id = ? AND todo = ?', r.id, r.todo)
      })
    }
  }
  /** On the owner's household: take in what another one shares or stops sharing. */
  async collect(house: string, items: { rid: string; recipe: PublicRecipe | null }[]) {
    this.ready()
    if (house !== 'home' && !this.sql.exec('SELECT 1 FROM friends WHERE id = ?', house).toArray().length) return
    for (const { rid, recipe } of items) {
      if (!recipe) { this.sql.exec('DELETE FROM shared WHERE house = ? AND rid = ?', house, rid); continue }
      const v = JSON.stringify(recipe)
      if (this.sql.exec('UPDATE shared SET v = ? WHERE house = ? AND rid = ? RETURNING id', v, house, rid).toArray().length) continue
      if (this.sql.exec<{ n: number }>('SELECT count(*) n FROM shared WHERE house = ?', house).one().n < MAX_SHARED) this.sql.exec('INSERT INTO shared VALUES (?, ?, ?, ?)', random(16), house, rid, v)
    }
  }
  /** On the owner's household: everything shared, newest first. Only names say whose it is. */
  async collection(house: string): Promise<Shared[]> {
    this.ready()
    return this.sql.exec<{ id: string; house: string; name: string | null; v: string }>('SELECT shared.id, house, name, v FROM shared LEFT JOIN friends ON friends.id = house ORDER BY shared.rowid DESC').toArray()
      .map(s => ({ id: s.id, by: s.name || this.info('name') || 'Our host', mine: s.house === house, recipe: JSON.parse(s.v) }))
  }
  async browse(house: string) {
    await this.publish().catch(e => console.error(e))
    return house === 'home' ? this.collection(house) : household(this.env, 'home').collection(house)
  }
  /** Stop sharing one of this household's recipes, here and on its phones. */
  async retract(rid: string) {
    this.ready()
    const v = this.sql.exec<{ v: string | null }>("SELECT v FROM rec WHERE c = 'recipes' AND id = ?", rid).toArray()[0]?.v
    if (v) { const { shared: _, ...rest } = JSON.parse(v); this.change([{ c: 'recipes', id: rid, v: rest }]) }
  }
  webSocketClose(ws: WebSocket) { try { ws.close() } catch { /* already closed */ } }

  // ---- totals for the owner's dashboard ----
  /** Notes that this household was used today, and any readings it spent. */
  count(reads: number) { this.sql.exec('INSERT INTO days VALUES (?1, ?2) ON CONFLICT (d) DO UPDATE SET reads = reads + ?2', lastDays(1)[0], reads) }
  /** All the owner's household ever asks of another one: numbers, plus which shared recipes it has saved so they can be added up. */
  async totals(): Promise<HouseStats> {
    this.ready()
    const days = Object.fromEntries(this.sql.exec<{ d: string; reads: number }>('SELECT d, reads FROM days WHERE d >= ?', lastDays(30)[0]).toArray().map(r => [r.d, r.reads]))
    const ends = this.sql.exec<{ a: string | null; b: string | null }>('SELECT min(d) a, max(d) b FROM days').one()
    return { days, first: ends.a, last: ends.b, bytes: this.sql.databaseSize,
      recipes: this.sql.exec<{ n: number }>("SELECT count(*) n FROM rec WHERE c = 'recipes' AND v IS NOT NULL").one().n,
      saved: this.sql.exec<{ f: string }>("SELECT DISTINCT json_extract(v, '$.fromId') f FROM rec WHERE c = 'recipes' AND v IS NOT NULL AND json_type(v, '$.fromId') = 'text'").toArray().map(r => r.f) }
  }
  async stats(): Promise<Stats> {
    await this.publish().catch(e => console.error(e))
    const friends = this.sql.exec<{ id: string; name: string }>('SELECT id, name FROM friends ORDER BY since').toArray()
    const houses = [{ id: 'home', name: this.info('name') }, ...friends]
    const got = await Promise.all(houses.map(h => (h.id === 'home' ? this.totals() : household(this.env, h.id).totals()).catch(e => { console.error(e); return null })))
    const spent = (k: string, limit: number) => {
      const r = this.sql.exec<{ v: number; at: number }>('SELECT v, at FROM meta WHERE k = ?', k).toArray()[0], live = r && Date.now() - r.at < 864e5
      return { used: live ? r.v : 0, limit, until: live ? r.at + 864e5 : null }
    }
    const days = lastDays(30), today = days[29], shared = this.sql.exec<{ id: string; house: string; title: string }>("SELECT id, house, json_extract(v, '$.title') title FROM shared ORDER BY rowid DESC").toArray()
    const each = shared.map(s => ({ id: s.id, title: s.title, by: houses.find(h => h.id === s.house)?.name || '', mine: s.house === 'home',
      copies: got.filter((g, i) => houses[i].id !== s.house && g?.saved.includes(s.id)).length }))
    return { readings: spent('scan', IMPORTS_PER_DAY), friends: spent('friends', ALL_FRIENDS_IMPORTS), days,
      reads: days.map(d => got.reduce((n, g) => n + (g?.days[d] ?? 0), 0)), active: days.map(d => got.filter(g => g && d in g.days).length),
      first: got.flatMap(g => g?.first ?? []).sort()[0] ?? null,
      households: houses.map((h, i) => { const g = got[i]; return { name: h.name, mine: h.id === 'home', shared: shared.filter(s => s.house === h.id).length,
        totals: g && { recipes: g.recipes, last: g.last, bytes: g.bytes, today: g.days[today] ?? 0, month: Object.values(g.days).reduce((a, b) => a + b, 0) } } }),
      shared: shared.length, newest: each.slice(0, 5), saved: each.filter(s => s.copies).sort((a, b) => b.copies - a.copies).slice(0, 5) }
  }

  // ---- recipe import ----
  async importing(run: () => Promise<Response>) {
    try { return await run() } catch (e) {
      if (e instanceof ImportError) return json({ error: e.message }, 422)
      console.error(e); return json({ error: 'Something went wrong. Try again.' }, 500)
    }
  }
  async limit(by = 1) {
    const home = this.house === 'home'
    if (!this.allow('scan', home ? IMPORTS_PER_DAY : FRIEND_IMPORTS, 864e5, by) || !home && !await household(this.env, 'home').friendImport(by)) throw new ImportError(by > 1 ? "There isn't enough photo reading left for that today. Try again tomorrow." : "That's the limit for today. Try again tomorrow.")
    this.count(by)
  }
  async free(by = 1) { await this.limit(by); return this.env.AI as unknown as Reader }
  /** Claude if the owner has a key, which only their own household spends. Otherwise Cloudflare's free allowance. */
  async read(photos: Photo[], ask: string, source: string, careful = false) {
    if (!this.env.ANTHROPIC_API_KEY || this.house !== 'home') return readFree(await this.free(careful ? CAREFUL : 1), photos, ask, source, careful)
    await this.limit()
    return readRecipe(this.env.ANTHROPIC_API_KEY, this.env.SCAN_MODEL, [...photos.map(p => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: p.type as typeof TYPES[number], data: p.data } })), { type: 'text', text: ask }], source)
  }
  async link(req: Request, self: string) {
    const { url } = await req.json<{ url?: unknown }>().catch(() => ({ url: '' }))
    let u: URL
    try { u = new URL(String(url)) } catch { throw new ImportError("That doesn't look like a web address.") }
    if (!/^https?:$/.test(u.protocol) || u.host === self || u.username) throw new ImportError("That doesn't look like a web address.")
    let html = ''
    try {
      const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; RecipeImporter/1.0)', accept: 'text/html', 'accept-language': 'en,fr;q=0.8' }, signal: AbortSignal.timeout(12_000) })
      if (!r.ok) throw new ImportError(`That site wouldn't share the page (${r.status}). Copy its text and use Paste text instead.`)
      if (!/html/.test(r.headers.get('content-type') ?? '')) throw new ImportError("That link isn't a web page.")
      const dec = new TextDecoder(); let size = 0
      for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) { size += chunk.length; if (size > MAX_PAGE) throw new ImportError('That page is too large to read.'); html += dec.decode(chunk, { stream: true }) }
    } catch (e) { if (e instanceof ImportError) throw e; throw new ImportError("That page couldn't be opened. Check the link.") }
    u.hash = ''
    const source = u.href.length <= 500 ? u.href : u.origin, found = fromHtml(html, source)
    if (found) return json({ recipe: found })
    const text = pageText(html)
    if (text.length > 120_000) throw new ImportError('No recipe data on that page. Copy its text and use Paste text instead.')
    return json({ recipe: await this.read([], `<page>\n${text}\n</page>\n\nCopy the recipe from this web page.`, source) })
  }
  async photos(req: Request): Promise<{ photos: Photo[]; title: string; ings: string; careful: boolean }> {
    if (+(req.headers.get('content-length') ?? 0) > MAX_SCAN) throw new ImportError('Those photos are too large.')
    const { images, title, ings, careful } = await req.json<{ images?: Photo[]; title?: unknown; ings?: unknown; careful?: unknown }>().catch(() => ({ images: undefined, title: '', ings: '', careful: false }))
    if (!Array.isArray(images) || !images.length || images.length > 4) throw new ImportError('Add between 1 and 4 photos.')
    for (const i of images) if (!TYPES.some(t => t === i?.type) || typeof i.data !== 'string') throw new ImportError("That photo type isn't supported.")
    return { photos: images.map(({ type, data }) => ({ type, data })), title: typeof title === 'string' ? title : '', ings: typeof ings === 'string' ? ings : '', careful: careful === true }
  }
  async scan(req: Request) {
    const { photos, careful } = await this.photos(req)
    return json({ recipe: await this.read(photos, 'Copy the recipe from this cookbook.', '', careful) })
  }
}
