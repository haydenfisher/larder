import { DurableObject } from 'cloudflare:workers'
import { validOps } from '../src/sync.ts'
import { ImportError, readFree, readKitchen, readLook, readRecipe, type Photo, type Reader } from './claude.ts'
import { fromHtml, pageText } from './recipe.ts'

type Env = { HOUSEHOLD: DurableObjectNamespace<Household>; HOUSEHOLD_CODE?: string; ANTHROPIC_API_KEY?: string; SCAN_MODEL: string; AI: Ai; ASSETS: Fetcher }
const YEAR = 31_536_000, IMPORTS_PER_DAY = 40, MAX_PAGE = 4_000_000, MAX_SCAN = 14_000_000
const TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
const json = (body: unknown, status = 200, headers = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } })

export default {
  fetch(req: Request, env: Env) {
    // One household, one object: it holds the data, the live connections and the login.
    return env.HOUSEHOLD.get(env.HOUSEHOLD.idFromName('home')).fetch(req)
  },
}

export class Household extends DurableObject<Env> {
  sql = this.ctx.storage.sql
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rec (c TEXT, id TEXT, v TEXT, seq INTEGER, n INTEGER, PRIMARY KEY (c, id));
      CREATE INDEX IF NOT EXISTS rec_seq ON rec (seq);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER, at INTEGER);`)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url), path = url.pathname, code = this.env.HOUSEHOLD_CODE ?? ''
    if (code.length < 10) return json({ error: 'Set HOUSEHOLD_CODE (10 or more characters) first.' }, 503)
    const socket = req.headers.get('upgrade') === 'websocket'
    // Only this site's own pages may change things or open a connection.
    if ((req.method !== 'GET' || socket) && req.headers.get('origin') !== url.origin) return json({ error: 'Wrong origin' }, 403)
    if (path === '/api/login' && req.method === 'POST') return this.login(req, code)
    if (path === '/api/logout' && req.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': this.cookie('', 0) })
    if (!await this.signedIn(req, code)) return json({ error: 'Sign in' }, 401)
    if (path === '/api/me') return json({ ok: true, build: await this.build(url.origin), scan: true, reader: this.env.ANTHROPIC_API_KEY ? 'Claude' : 'Cloudflare' })
    if (path === '/api/sync' && socket) {
      const pair = new WebSocketPair()
      this.ctx.acceptWebSocket(pair[1])
      return new Response(null, { status: 101, webSocket: pair[0] })
    }
    if (path === '/api/import/link' && req.method === 'POST') return this.importing(() => this.link(req, url.host))
    if (path === '/api/import/scan' && req.method === 'POST') return this.importing(() => this.scan(req))
    if (path === '/api/import/kitchen' && req.method === 'POST') return this.importing(async () => { const { photos } = await this.photos(req); return json({ items: await readKitchen(this.free(), photos) }) })
    if (path === '/api/import/drawing' && req.method === 'POST') return this.importing(async () => { const { photos, title, ings } = await this.photos(req); return json({ look: await readLook(this.free(), photos[0], title, ings) }) })
    return json({ error: 'Not found' }, 404)
  }

  /** The current app's script name, so open apps can tell when they are out of date. */
  async build(origin: string) {
    const page = await this.env.ASSETS.fetch(origin + '/').then(r => r.text()).catch(() => '')
    return /\/(index-[\w-]+\.js)"/.exec(page)?.[1]
  }

  // ---- login: one shared code, remembered on each phone for a year ----
  cookie = (v: string, age: number) => `ts=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`
  key = (code: string) => crypto.subtle.importKey('raw', new TextEncoder().encode(code), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  async sign(code: string, msg: string) {
    return [...new Uint8Array(await crypto.subtle.sign('HMAC', await this.key(code), new TextEncoder().encode(msg)))].map(b => b.toString(16).padStart(2, '0')).join('')
  }
  async signedIn(req: Request, code: string) {
    const [exp, sig] = (/(?:^|;\s*)ts=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1] ?? '').split('.')
    if (!exp || !/^[\da-f]{64}$/.test(sig ?? '') || !(+exp > Date.now())) return false
    return crypto.subtle.verify('HMAC', await this.key(code), Uint8Array.from(sig.match(/../g)!, h => parseInt(h, 16)), new TextEncoder().encode('session ' + exp))
  }
  /** Count an event within a time window; false once the limit is reached. */
  allow(k: string, limit: number, ms: number) {
    const now = Date.now(), row = this.sql.exec<{ v: number; at: number }>('SELECT v, at FROM meta WHERE k = ?', k).toArray()[0]
    const live = row && now - row.at < ms
    if (live && row.v >= limit) return false
    this.sql.exec('INSERT OR REPLACE INTO meta VALUES (?, ?, ?)', k, live ? row.v + 1 : 1, live ? row.at : now)
    return true
  }
  async login(req: Request, code: string) {
    const body = await req.json<{ code?: unknown }>().catch(() => null)
    const given = typeof body?.code === 'string' ? body.code.trim().slice(0, 200) : ''
    if (!this.allow('login', 10, 15 * 60_000)) return json({ error: 'Too many tries. Wait 15 minutes.' }, 429)
    if (await this.sign(code, 'check ' + given) !== await this.sign(code, 'check ' + code)) return json({ error: "That code isn't right." }, 401)
    this.sql.exec("DELETE FROM meta WHERE k = 'login'")
    const exp = String(Date.now() + YEAR * 1000)
    return json({ ok: true }, 200, { 'set-cookie': this.cookie(`${exp}.${await this.sign(code, 'session ' + exp)}`, YEAR) })
  }

  // ---- syncing: the last change to a record wins; deletions are kept as empty records ----
  seq = () => this.sql.exec<{ s: number | null }>('SELECT max(seq) s FROM rec').one().s ?? 0
  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    let m: { t?: string; cs?: unknown; since?: unknown; ops?: unknown; ks?: unknown }
    try { m = JSON.parse(raw as string) } catch { return }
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
      const ops = m.ops.map(({ c, id, v }) => ({ c, id, v }))
      let seq = this.seq()
      this.ctx.storage.transactionSync(() => {
        for (const o of ops) {
          seq++
          this.sql.exec('INSERT INTO rec VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT (c, id) DO UPDATE SET v = ?3, seq = ?4', o.c, o.id, o.v && JSON.stringify(o.v), seq)
        }
      })
      ws.send(JSON.stringify({ t: 'ack', ks: m.ks, seq }))
      const out = JSON.stringify({ t: 'ops', ops, seq }), old = JSON.stringify({ t: 'ops', ops: ops.filter(o => o.c !== 'foods'), seq })
      for (const other of this.ctx.getWebSockets()) if (other !== ws) try { other.send(other.deserializeAttachment()?.current ? out : old) } catch { /* closing */ }
    }
  }
  webSocketClose(ws: WebSocket) { try { ws.close() } catch { /* already closed */ } }

  // ---- recipe import ----
  async importing(run: () => Promise<Response>) {
    try { return await run() } catch (e) {
      if (e instanceof ImportError) return json({ error: e.message }, 422)
      console.error(e); return json({ error: 'Something went wrong. Try again.' }, 500)
    }
  }
  limit() { if (!this.allow('scan', IMPORTS_PER_DAY, 864e5)) throw new ImportError("That's the limit for today. Try again tomorrow.") }
  free() { this.limit(); return this.env.AI as unknown as Reader }
  /** Claude if there is a key, otherwise Cloudflare's free allowance. */
  read(photos: Photo[], ask: string, source: string) {
    if (!this.env.ANTHROPIC_API_KEY) return readFree(this.free(), photos, ask, source)
    this.limit()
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
    const source = u.hostname.replace(/^www\./, ''), found = fromHtml(html, source)
    if (found) return json({ recipe: found })
    const text = pageText(html)
    if (text.length > 120_000) throw new ImportError('No recipe data on that page. Copy its text and use Paste text instead.')
    return json({ recipe: await this.read([], `<page>\n${text}\n</page>\n\nCopy the recipe from this web page.`, source) })
  }
  async photos(req: Request): Promise<{ photos: Photo[]; title: string; ings: string }> {
    if (+(req.headers.get('content-length') ?? 0) > MAX_SCAN) throw new ImportError('Those photos are too large.')
    const { images, title, ings } = await req.json<{ images?: Photo[]; title?: unknown; ings?: unknown }>().catch(() => ({ images: undefined, title: '', ings: '' }))
    if (!Array.isArray(images) || !images.length || images.length > 4) throw new ImportError('Add between 1 and 4 photos.')
    for (const i of images) if (!TYPES.some(t => t === i?.type) || typeof i.data !== 'string') throw new ImportError("That photo type isn't supported.")
    return { photos: images.map(({ type, data }) => ({ type, data })), title: typeof title === 'string' ? title : '', ings: typeof ings === 'string' ? ings : '' }
  }
  async scan(req: Request) {
    const { photos } = await this.photos(req)
    return json({ recipe: await this.read(photos, 'Copy the recipe from this cookbook.', 'Cookbook scan') })
  }
}
