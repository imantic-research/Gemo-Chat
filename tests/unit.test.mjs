/**
 * Gemo unit tests (items 60–62).
 *
 * Run: npm run test:unit   (node --test tests/)
 *
 * These cover the pure decision points that used to be verified only by a
 * hand-written per-release script: CORS resolution, the burst limiter, JSON
 * repair and the token estimator. No network, no browser, no keys.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadUnit } from './unit-build.mjs'

const cors = await loadUnit('worker/src/cors')
const rateLimit = await loadUnit('worker/src/rateLimit')
const jsonRepair = await loadUnit('src/services/agent/jsonRepair')
const tokenEstimate = await loadUnit('src/services/agent/tokenEstimate')

const SELF = 'https://gemo.example/v1/models'

test('cors: parseAllowedOrigins trims, drops blanks and trailing slashes', () => {
  assert.deepEqual(cors.parseAllowedOrigins(' https://a.example/ ,, https://b.example '), [
    'https://a.example',
    'https://b.example',
  ])
  assert.deepEqual(cors.parseAllowedOrigins(undefined), [])
})

test('cors: same-origin is allowed by default, foreign origin is not', () => {
  const same = new Request(SELF, { headers: { Origin: 'https://gemo.example' } })
  const foreign = new Request(SELF, { headers: { Origin: 'https://evil.example' } })
  assert.equal(cors.resolveCorsOrigin(same, []), 'https://gemo.example')
  assert.equal(cors.resolveCorsOrigin(foreign, []), null)
})

test('cors: explicit allowlist wins and never falls back to wildcard', () => {
  const allowed = new Request(SELF, { headers: { Origin: 'https://app.example' } })
  const other = new Request(SELF, { headers: { Origin: 'https://elsewhere.example' } })
  assert.equal(cors.resolveCorsOrigin(allowed, ['https://app.example']), 'https://app.example')
  assert.equal(cors.resolveCorsOrigin(other, ['https://app.example']), null)
  assert.equal(cors.corsHeaders(null)['Access-Control-Allow-Origin'], undefined)
})

test('cors: preflight is 204 for an allowed origin and 403 otherwise', () => {
  assert.equal(cors.preflightResponse('https://app.example').status, 204)
  assert.equal(cors.preflightResponse(null).status, 403)
  const headers = cors.corsHeaders('https://app.example')
  assert.equal(headers['Access-Control-Allow-Origin'], 'https://app.example')
  assert.equal(headers.Vary, 'Origin')
})

test('rateLimit: allows up to the limit, then blocks with Retry-After', () => {
  rateLimit.resetRateLimits()
  const now = 1_000_000
  for (let i = 0; i < 3; i += 1) {
    assert.equal(rateLimit.checkRateLimit('uid:a', 3, now + i).allowed, true)
  }
  const blocked = rateLimit.checkRateLimit('uid:a', 3, now + 3)
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.remaining, 0)
  assert.equal(blocked.retryAfterSeconds, 60)
})

test('rateLimit: identities are isolated and the window slides', () => {
  rateLimit.resetRateLimits()
  const now = 2_000_000
  rateLimit.checkRateLimit('uid:a', 1, now)
  assert.equal(rateLimit.checkRateLimit('uid:a', 1, now + 1).allowed, false)
  assert.equal(rateLimit.checkRateLimit('uid:b', 1, now + 1).allowed, true)
  // One full window later the first identity recovers.
  assert.equal(rateLimit.checkRateLimit('uid:a', 1, now + 60_001).allowed, true)
})

test('rateLimit: resolveRateLimit clamps bad configuration', () => {
  assert.equal(rateLimit.resolveRateLimit(undefined), 30)
  assert.equal(rateLimit.resolveRateLimit('0'), 30)
  assert.equal(rateLimit.resolveRateLimit('abc'), 30)
  assert.equal(rateLimit.resolveRateLimit('12'), 12)
  assert.equal(rateLimit.resolveRateLimit('99999'), 1000)
})

test('rateLimit: callerIdentity prefers the uid over the edge IP', () => {
  const request = new Request(SELF, { headers: { 'cf-connecting-ip': '203.0.113.9' } })
  assert.equal(rateLimit.callerIdentity(request), 'ip:203.0.113.9')
  assert.equal(rateLimit.callerIdentity(request, 'abc'), 'uid:abc')
})

test('jsonRepair: trailing commas and unescaped inner quotes are repaired', () => {
  assert.deepEqual(jsonRepair.repairModelJson('{"a": 1,}'), { a: 1 })
  assert.deepEqual(jsonRepair.repairModelJson('{"a": [1,2,]}'), { a: [1, 2] })
  // Unescaped inner quotes (the write_file HTML case) are repaired, not rejected.
  assert.deepEqual(jsonRepair.repairModelJson('{"content": "<html lang="en">"}'), {
    content: '<html lang="en">',
  })
  assert.equal(jsonRepair.repairModelJson('not json at all'), undefined)
})

test('tokenEstimate: grows with text and is denser for CJK', () => {
  const short = tokenEstimate.estimateTextTokens('hello')
  const long = tokenEstimate.estimateTextTokens('hello world, this is a longer sentence.')
  assert.ok(long > short)
  const latin = tokenEstimate.estimateTextTokens('a'.repeat(400))
  const cjk = tokenEstimate.estimateTextTokens('م'.repeat(400))
  assert.ok(cjk >= latin)
})

// ---------- v1.53.0: one engine — the request decides chat or agent ----------

const engine = await loadUnit('src/services/chat/engineRouting')

test('engine: a plain question stays a conversation', () => {
  assert.equal(engine.classifyEngineIntent('ما هو الفرق بين TCP و UDP؟').mode, 'chat')
  assert.equal(engine.classifyEngineIntent('explain how vectors work').mode, 'chat')
  assert.equal(engine.classifyEngineIntent('hey').mode, 'chat')
  assert.equal(engine.classifyEngineIntent('').mode, 'chat')
})

test('engine: an actionable request routes to the agent pipeline', () => {
  assert.equal(engine.classifyEngineIntent('اعمل لي ملف PDF فيه تقرير عن السوق').mode, 'agent')
  assert.equal(engine.classifyEngineIntent('create a landing page with html and css').mode, 'agent')
  assert.equal(engine.classifyEngineIntent('حلل هذا الرابط https://example.com ولخصه').mode, 'agent')
  assert.equal(engine.classifyEngineIntent('fix the bug in src/app/main.ts').mode, 'agent')
})

test('engine: session pin and explicit override win over the classifier', () => {
  // legacy agent-pinned session (3D entry) stays agent
  assert.equal(engine.resolveEngineForTurn('agent', 'auto', 'hi'), 'agent')
  // explicit one-turn override wins both ways
  assert.equal(engine.resolveEngineForTurn(undefined, 'agent', 'hello'), 'agent')
  assert.equal(engine.resolveEngineForTurn('agent', 'chat', 'build a page'), 'chat')
  // typed @agent is a user action, not a guess
  assert.equal(engine.resolveEngineForTurn('auto', 'auto', '@agent رتب الملفات'), 'agent')
  // v1.57.3 root fix («بالرغم أني اخترت وضع الشات استخدم حركة الأجينت»): a session
  // the user pinned to Chat stays Chat — the pill and the engine obey the same
  // choice. The classifier decides only for 'auto'/unset sessions.
  assert.equal(engine.resolveEngineForTurn('chat', 'auto', 'create index.html'), 'chat')
  assert.equal(engine.resolveEngineForTurn('chat', 'auto', 'build me a landing page website'), 'chat')
  // …but a typed @agent command still wins over the pinned Chat session
  assert.equal(engine.resolveEngineForTurn('chat', 'auto', '@agent create index.html'), 'agent')
  // unset sessions keep the unified classifier path
  assert.equal(engine.resolveEngineForTurn('auto', 'auto', 'what is a monad?'), 'chat')
})
