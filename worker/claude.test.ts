import test from 'node:test'
import assert from 'node:assert/strict'
import { ImportError, readRecipe } from './claude.ts'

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
