import test from 'node:test'
import assert from 'node:assert/strict'
import { ImportError, readFree, readRecipe } from './claude.ts'

// Stands in for the API, so this costs nothing and needs no key.
async function ask(status: number, body: object) {
  const real = globalThis.fetch; let sent: Record<string, any> = {}, beta = ''
  globalThis.fetch = (async (_u: unknown, o: RequestInit) => {
    sent = JSON.parse(String(o.body)); beta = new Headers(o.headers).get('anthropic-beta') ?? ''
    return Response.json(body, { status, headers: { 'x-should-retry': 'false' } })
  }) as typeof fetch
  try { return { recipe: await readRecipe('test', 'claude-opus-5-6', [{ type: 'text', text: 'hi' }], 'Cookbook scan'), sent, beta } } finally { globalThis.fetch = real }
}
const reply = (r: object, stop_reason = 'end_turn') => ({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason, usage: {}, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(r) }] })
const good = { found: true, title: 'Leek soup', serves: 4, mins: 40, tags: ['Vegetarian'], ings: ['3 leeks, sliced'], steps: ['Cook for 10 minutes.'] }

test('returns the recipe Claude read', async () => {
  const { recipe, sent, beta } = await ask(200, reply(good))
  assert.equal(recipe.title, 'Leek soup'); assert.equal(recipe.source, 'Cookbook scan'); assert.ok(!('found' in recipe))
  assert.equal(sent.output_config.format.type, 'json_schema'); assert.equal(sent.fallbacks, 'default'); assert.match(beta, /server-side-fallback/)
})
test('explains failures plainly', async () => {
  await assert.rejects(ask(200, reply({ ...good, found: false })), /No recipe was found/)
  await assert.rejects(ask(200, reply(good, 'refusal')), ImportError)
  await assert.rejects(ask(200, reply(good, 'max_tokens')), ImportError)
  await assert.rejects(ask(401, { type: 'error', error: { type: 'authentication_error', message: 'x' } }), /key was refused/)
  await assert.rejects(ask(400, { type: 'error', error: { type: 'invalid_request_error', message: 'x' } }), /credit/)
})
test('the free reader works and explains its limit', async () => {
  let sent: any
  const ai = (out: unknown) => ({ run: async (_m: string, i: object) => { sent = i; if (out instanceof Error) throw out; return out } })
  const go = (out: unknown) => readFree(ai(out), [{ type: 'image/jpeg', data: 'x' }], 'Copy.', 'Cookbook scan')
  assert.equal((await go({ choices: [{ message: { content: JSON.stringify(good) }, finish_reason: 'stop' }] })).title, 'Leek soup')
  assert.equal(sent.messages[1].content[0].image_url.url, 'data:image/jpeg;base64,x')
  assert.equal((await go({ response: good })).serves, 4)
  await assert.rejects(go({ choices: [{ message: { content: '{"found"' }, finish_reason: 'length' }] }), /could not be read/)
  await assert.rejects(go(new Error('4006: you have used up your daily free allocation of 10,000 neurons')), /free scans are used up/)
})
test('the backup reader takes over only when the first fails', async () => {
  const run = (first: unknown) => { let n = 0; return { calls: () => n, run: async () => { if (n++) return { response: good }; if (first instanceof Error) throw first; return first } } }
  const busy = run(new Error('3040: capacity')), junk = run({ response: 'not json' }), none = run({ response: { ...good, found: false } })
  assert.equal((await readFree(busy, [], 'Copy.', 's')).title, 'Leek soup'); assert.equal((await readFree(junk, [], 'Copy.', 's')).title, 'Leek soup')
  await assert.rejects(readFree(none, [], 'Copy.', 's'), /No recipe was found/); assert.equal(none.calls(), 1)
})
