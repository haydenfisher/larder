// Runs the real Worker locally, with throwaway data and codes, to prove households can't reach each other.
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'

const OWNER = 'test-owner-code', dir = mkdtempSync(join(tmpdir(), 'two-spoons-'))
let base = '', proc: ChildProcess, log = ''
before(async () => {
  const port = await new Promise<number>(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => ok(port)) }) })
  base = `http://127.0.0.1:${port}`
  mkdirSync(join(dir, 'site')); writeFileSync(join(dir, 'site/index.html'), '<p>app</p>')
  writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({ name: 'households-test', main: resolve('worker/index.ts'), compatibility_date: '2026-12-01', assets: { directory: './site', binding: 'ASSETS', run_worker_first: ['/api/*'] },
    durable_objects: { bindings: [{ name: 'HOUSEHOLD', class_name: 'Household' }] }, migrations: [{ tag: 'v1', new_sqlite_classes: ['Household'] }], vars: { HOUSEHOLD_CODE: OWNER, SCAN_MODEL: 'none' } }))
  proc = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--config', join(dir, 'wrangler.json'), '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', '0', '--persist-to', join(dir, 'data')], { env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } })
  for (const s of [proc.stdout, proc.stderr]) s!.on('data', d => { log += d })
  for (let i = 0; i < 120; i++) { try { await fetch(base + '/api/me'); return } catch { await new Promise(r => setTimeout(r, 250)) } }
  throw new Error('The local server did not start:\n' + log)
}, { timeout: 40_000 })
after(async () => { const gone = new Promise(r => proc.once('exit', r)); proc.kill(); await gone; rmSync(dir, { recursive: true, force: true }) })

let person = 0 // each request looks like it comes from its own address, unless a test says otherwise
async function call(path: string, body?: object, cookie = '', headers: Record<string, string> = {}) {
  const r = await fetch(base + '/api/' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { origin: base, cookie, 'cf-connecting-ip': `10.0.0.${++person}`, ...headers } })
  return { status: r.status, d: await r.json() as any, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' }
}
const signIn = async (code: string) => (await call('login', { code })).cookie
const invited = async (owner: string, name: string) => {
  const token = (await call('friends/invite', { name }, owner)).d.link.split('/').pop()
  const r = await call('join', { token, name })
  assert.equal(r.status, 200); return { ...r, token, code: r.d.code as string }
}
/** Connects, optionally saves one item, and returns every record that household holds. */
function sync(cookie: string, add?: string) {
  return new Promise<string[]>((ok, no) => {
    const ws = new WebSocket(base.replace('http', 'ws') + '/api/sync', { headers: { cookie, origin: base } } as any), got: string[] = []
    const t = setTimeout(() => no(new Error('No reply')), 8000), done = () => { clearTimeout(t); ws.close(); ok(got) }
    ws.onerror = () => { clearTimeout(t); no(new Error('Refused')) }
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', since: 0, cs: ['list'] }))
    ws.onmessage = e => {
      const m = JSON.parse(e.data)
      if (m.t === 'ops') got.push(...m.ops.map((o: any) => o.id))
      if (m.t === 'ready') add ? ws.send(JSON.stringify({ t: 'ops', ks: ['k'], ops: [{ c: 'list', id: add, v: { id: add } }] })) : done()
      if (m.t === 'ack') done()
    }
  })
}

test('households are kept apart', async () => {
  const owner = await signIn(OWNER)
  assert.match(owner, /^ts=\d+\.[\da-f]{64}$/) // the same shape as before, so signed-in phones stay signed in
  const a = await invited(owner, 'Household A'), b = await invited(owner, 'Household B')
  await sync(owner, 'owner-item'); await sync(a.cookie, 'a-item'); await sync(b.cookie, 'b-item')
  assert.deepEqual(await sync(owner), ['owner-item'])
  assert.deepEqual(await sync(a.cookie), ['a-item'])
  assert.deepEqual(await sync(b.cookie), ['b-item'])
  assert.deepEqual(await sync(await signIn(a.code.toUpperCase().replaceAll('-', ' '))), ['a-item']) // the code finds its own household, however it's typed
  assert.equal((await call('me', undefined, owner)).d.house, 'home')
  assert.equal((await call('house', undefined, a.cookie)).d.code, a.code)

  const id = (c: string) => c.slice(3).split('.')[0], tail = (c: string) => c.slice(3).split('.').slice(1).join('.')
  for (const forged of [`ts=${id(b.cookie)}.${tail(a.cookie)}`, `ts=${tail(a.cookie)}`, `ts=${id(a.cookie)}.${owner.slice(3)}`, `ts=${'0'.repeat(16)}.${tail(a.cookie)}`]) {
    assert.equal((await call('me', undefined, forged)).status, 401)
    await assert.rejects(sync(forged))
  }
  assert.equal((await call('me', undefined, a.cookie, { 'x-house': 'home' })).d.house, id(a.cookie)) // can't be asked for by header
})

test('only the owner can manage households', async () => {
  const owner = await signIn(OWNER), c = await invited(owner, 'Household C'), list = (await call('house', undefined, owner)).d
  const id = c.cookie.slice(3).split('.')[0]
  for (const [path, body] of [['friends/invite', { name: 'X' }], ['friends/remove', { id }], ['friends/code', { id }]] as const) {
    assert.equal((await call(path, body, c.cookie)).status, 404)
    assert.equal((await call(path, body)).status, 401)
    assert.equal((await call(path, body, owner, { origin: 'https://elsewhere.example' })).status, 403)
  }
  assert.ok(!JSON.stringify(list).includes(c.code))
  assert.equal((await call('friends/remove', { id: 'home' }, owner)).status, 404)
})

test('invites work once, and can be cancelled', async () => {
  const owner = await signIn(OWNER), d = await invited(owner, 'Household D')
  assert.equal((await call('join', { token: d.token, name: 'Again' })).status, 410)
  const token = (await call('friends/invite', { name: 'E' }, owner)).d.link.split('/').pop()
  const both = await Promise.all([call('join', { token, name: 'E1' }), call('join', { token, name: 'E2' })])
  assert.deepEqual(both.map(r => r.status).sort(), [200, 410])
  const link = (await call('friends/invite', { name: 'F' }, owner)).d.link, open = (await call('house', undefined, owner)).d.invites
  assert.equal(open.length, 1)
  await call('friends/cancel', { id: open[0].id }, owner)
  assert.equal((await call('join', { token: link.split('/').pop(), name: 'F' })).status, 410)
})

test('a new code signs everyone out but keeps the data; removing deletes it', async () => {
  const owner = await signIn(OWNER), g = await invited(owner, 'Household G'), id = g.cookie.slice(3).split('.')[0]
  await sync(g.cookie, 'g-item')
  const { code } = (await call('friends/code', { id }, owner)).d
  assert.equal((await call('me', undefined, g.cookie)).status, 401)
  assert.equal((await call('login', { code: g.code })).status, 401)
  const again = await signIn(code)
  assert.deepEqual(await sync(again), ['g-item'])
  assert.equal((await call('friends/remove', { id }, owner)).status, 200)
  assert.equal((await call('me', undefined, again)).status, 401)
  assert.equal((await call('login', { code })).status, 401)
  assert.ok(!(await call('house', undefined, owner)).d.friends.some((f: any) => f.id === id))
  assert.deepEqual(await sync(owner), ['owner-item'])
})

test('guessing is stopped for the guesser, not for everyone', async () => {
  const from = { 'cf-connecting-ip': '192.0.2.1' }
  for (let i = 0; i < 10; i++) assert.equal((await call('login', { code: 'wrong' + i }, '', from)).status, 401)
  assert.equal((await call('login', { code: OWNER }, '', from)).status, 429)
  assert.ok(await signIn(OWNER))
})

test("friends can't use up the owner's photo readings", async () => {
  const owner = await signIn(OWNER), scan = async (c: string, careful = false) => /limit for today|left for that today/.test((await call('import/scan', { images: [{ type: 'image/png', data: 'AA' }], careful }, c)).d.error)
  const [x, y, z, last] = [await invited(owner, 'X'), await invited(owner, 'Y'), await invited(owner, 'Z'), await invited(owner, 'Last')].map(f => f.cookie)
  for (const c of [x, y]) { for (let i = 0; i < 10; i++) assert.equal(await scan(c), false); assert.equal(await scan(c), true) } // 10 each
  assert.deepEqual([await scan(z, true), await scan(z, true), await scan(z, true)], [false, false, true]) // a careful one counts as 4
  assert.deepEqual([await scan(z), await scan(z), await scan(z)], [false, false, true])
  assert.equal(await scan(last), true) // 30 between them
  for (let i = 0; i < 50; i++) assert.equal(await scan(owner), false)
  assert.equal(await scan(owner), true) // 80 in all
  const { d } = await call('stats', undefined, owner), today = (name: string) => d.households.find((h: any) => h.name === name).totals.today
  assert.deepEqual([d.readings.used, d.friends.used, d.reads[29]], [80, 30, 80]) // refused readings aren't counted
  assert.deepEqual(['X', 'Y', 'Z', 'Last'].map(today), [10, 10, 10, 0])
})

/** Sends changes as a phone would, then returns the household's recipes as another phone would see them. */
function recipes(cookie: string, ops: { id: string; v: object | null }[] = []) {
  return new Promise<Record<string, any>>((ok, no) => {
    const ws = new WebSocket(base.replace('http', 'ws') + '/api/sync', { headers: { cookie, origin: base } } as any), got: Record<string, any> = {}
    const t = setTimeout(() => no(new Error('No reply')), 8000), done = () => { clearTimeout(t); ws.close(); ok(got) }
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', since: 0, cs: ['recipes'] }))
    ws.onmessage = e => {
      const m = JSON.parse(e.data)
      if (m.t === 'ops') for (const o of m.ops) got[o.id] = o.v
      if (m.t === 'ready') ops.length ? ws.send(JSON.stringify({ t: 'ops', ks: ['k'], ops: ops.map(o => ({ c: 'recipes', ...o })) })) : done()
      if (m.t === 'ack') done()
    }
  })
}
const recipe = (id: string, more = {}) => ({ id, v: { id, title: 'Soup ' + id, serves: 2, mins: 10, tags: [], ings: ['1 leek'], steps: ['Cook.'], source: '', art: 1, notes: 'PRIVATE', fav: true, ratings: { PRIVATE: 5 }, cooks: ['2026-01-01'], ...more } })
const shared = async (c: string) => (await call('shared', undefined, c)).d.recipes as any[]
const titles = async (c: string) => (await shared(c)).map(s => s.recipe.title).sort()

test('shared recipes reach every household, and nothing private does', async () => {
  const owner = await signIn(OWNER), a = await invited(owner, 'Sharers'), b = await invited(owner, 'Readers')
  await recipes(a.cookie, [recipe('one', { shared: true }), recipe('two'), recipe('three', { shared: 'yes' })])
  await recipes(owner, [recipe('ours', { shared: true })])
  for (const c of [owner, a.cookie, b.cookie]) assert.deepEqual(await titles(c), ['Soup one', 'Soup ours'])
  const seen = await shared(b.cookie), id = a.cookie.slice(3).split('.')[0]
  assert.ok(!/PRIVATE|cooks|fav|notes|ratings/.test(JSON.stringify(seen)) && !JSON.stringify(seen).includes(id))
  assert.deepEqual(seen.map(s => [s.by, s.mine]).sort(), [['Our host', false], ['Sharers', false]])
  assert.deepEqual((await shared(a.cookie)).map(s => s.mine).sort(), [false, true])
  assert.equal((await call('shared')).status, 401)
  assert.equal((await call('house/name', { name: 'The Hosts' }, owner)).status, 200)
  assert.ok((await shared(b.cookie)).some(s => s.by === 'The Hosts'))
  assert.equal((await call('house/name', { name: 'Not mine' }, b.cookie)).status, 404)
})

test('only the household that shared a recipe, or the owner, can change or remove it', async () => {
  const owner = await signIn(OWNER), a = await invited(owner, 'A'), b = await invited(owner, 'B')
  await recipes(owner, [{ id: 'ours', v: null }]) // deleting a recipe takes it out
  for (const s of await shared(owner)) await call('friends/unshare', { id: s.id }, owner)
  assert.deepEqual(await titles(owner), [])
  await recipes(a.cookie, [recipe('x', { shared: true }), recipe('y', { shared: true }), recipe('z', { shared: true })])
  const before = (await shared(b.cookie)).find(s => s.recipe.title === 'Soup x')
  await recipes(b.cookie, [recipe('x', { title: 'Hijacked' }), { id: 'y', v: null }]) // the same ids in another household
  assert.equal((await call('friends/unshare', { id: before.id }, b.cookie)).status, 404)
  assert.deepEqual(await titles(b.cookie), ['Soup x', 'Soup y', 'Soup z'])
  await recipes(a.cookie, [recipe('x', { shared: true, title: 'Better soup' }), recipe('y')])
  assert.deepEqual(await titles(b.cookie), ['Better soup', 'Soup z'])
  assert.equal((await shared(b.cookie)).find(s => s.recipe.title === 'Better soup').id, before.id) // saved copies still match it
  await call('friends/unshare', { id: before.id }, owner)
  assert.deepEqual(await titles(b.cookie), ['Soup z'])
  const kept = (await recipes(a.cookie)).x
  assert.deepEqual([kept.title, kept.notes, kept.shared], ['Better soup', 'PRIVATE', undefined]) // still theirs, just not shared
  await call('friends/remove', { id: a.cookie.slice(3).split('.')[0] }, owner)
  assert.deepEqual(await titles(b.cookie), [])
})

test('sharing a whole collection at once works', async () => {
  const owner = await signIn(OWNER), a = await invited(owner, 'Many')
  await recipes(a.cookie, Array.from({ length: 130 }, (_, i) => recipe('m' + i, { shared: true })))
  assert.equal((await shared(owner)).length, 130)
})

test('the dashboard gives the owner totals, and nobody else anything', async () => {
  const owner = await signIn(OWNER), a = await invited(owner, 'Counted'), b = await invited(owner, 'Quiet')
  const stats = async () => (await call('stats', undefined, owner)).d, of = (s: any, name: string) => s.households.find((h: any) => h.name === name)
  const before = await stats()
  assert.equal(of(before, 'Counted').totals.last, null) // signing up alone isn't use
  await recipes(a.cookie, [recipe('pub', { shared: true, title: 'Public pie' }), recipe('hid', { title: 'HIDDEN pie' }), recipe('gone')])
  await recipes(a.cookie, [{ id: 'gone', v: null }]); await sync(a.cookie, 'HIDDEN-item')
  const id = (await shared(owner)).find(s => s.recipe.title === 'Public pie').id
  await recipes(b.cookie, [recipe('copy1', { fromId: id }), recipe('copy2', { fromId: id }), recipe('odd', { fromId: 'HIDDEN-id' }), recipe('odder', { fromId: { HIDDEN: 1 } })])
  await recipes(a.cookie, [recipe('own-copy', { fromId: id })])
  await call('import/scan', { images: [{ type: 'image/png', data: 'AA' }], careful: true }, a.cookie)
  const s = await stats(), t = of(s, 'Counted')
  assert.deepEqual([t.shared, t.totals.recipes, t.totals.last, t.mine], [1, 3, s.days[29], false])
  assert.equal(s.saved.find((x: any) => x.id === id).copies, 1) // two copies in one household count once, and the sharer's own don't
  assert.equal(s.reads[29] - before.reads[29], t.totals.today); assert.equal(t.totals.today, t.totals.month)
  assert.equal(s.days.length, 30); assert.ok(s.active[29] >= 2)
  const raw = JSON.stringify(s), house = a.cookie.slice(3).split('.')[0]
  assert.ok(!/HIDDEN|PRIVATE/.test(raw) && !raw.includes(house) && !raw.includes(a.code), raw)
  assert.equal((await call('stats', undefined, a.cookie)).status, 404)
  assert.equal((await call('stats')).status, 401)
  assert.equal((await call('stats', undefined, owner.replace('ts=', `ts=${house}.`))).status, 401)
  await call('friends/remove', { id: house }, owner)
  assert.equal(of(await stats(), 'Counted'), undefined)
})
