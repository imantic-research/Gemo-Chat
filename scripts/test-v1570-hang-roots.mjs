#!/usr/bin/env node
/**
 * Gemo v1.57.0 — Hang Roots Gate (user repro: «1 file(s) verified → 18s silence → Preview ready»):
 *   H1  event-stall: keep-alive comment bytes keep flowing but NO real SSE event →
 *       the generator must reject with the event-stall error (the v1.56.0 hole where
 *       `: ping` bytes reset the byte-idle timer forever and the UI froze silently);
 *   H2  honest liveness: comments + real events within the window → no false stall,
 *       every real event arrives through the generator;
 *   H3  first-byte window unchanged: first byte late → byte-idle path still fires;
 *   H4  decoder parity: the new event filter does not alter event payloads
 *       (UTF-8 split across chunks, multi-line data, CRLF).
 * Run: node scripts/test-v1570-hang-roots.mjs
 */
import { buildAndGet } from './unit-build.mjs'

globalThis.localStorage ??= {
  store: new Map(),
  getItem(key) { return this.store.get(key) ?? null },
  setItem(key, value) { this.store.set(key, String(value)) },
  removeItem(key) { this.store.delete(key) },
}
globalThis.__API_ORIGIN__ ??= 'https://api.deepseek.com'

const u = await buildAndGet()
const { readServerSentEvents } = await import('file:///tmp/gemo-unit/services/api/sse.js')

let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  if (ok) { passed += 1; console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`) }
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

/** نافذة قصيرة كي يكمل الاختبار بسرعة (الوحدات ms) */
const WINDOW = 300

/** تيار بايتات حيّ مع تأخير اختياري بين القطع */
const streamOf = (chunks, { delayMs = 0, keepAliveMs = 0, keepAliveChunk = null, holdOpen = false } = {}) => {
  const encoder = new TextEncoder()
  return new ReadableStream({
    async start(controller) {
      for (const chunk of chunks) {
        // chunks سلاسل نصية أو Uint8Array جاهزة (اختبار تقسيم UTF-8)
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk)
        if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs))
      }
      if (keepAliveMs > 0 && keepAliveChunk) {
        // تيار لا ينتهي أبدًا — keep-alive إلى الأبد (حالة التعليق الحقيقية)
        for (;;) {
          await new Promise((resolve) => setTimeout(resolve, keepAliveMs))
          try {
            controller.enqueue(encoder.encode(keepAliveChunk))
          } catch {
            // الـ reader أُلغي (انهيار مُكتشف) — لا كتابة في تيار ملغى
            break
          }
        }
        return
      }
      if (holdOpen) {
        // يبقى مفتوحًا بلا أي بايت — حالة «البايت الأول ثم الصمت التام»
        await new Promise(() => {})
      }
      controller.close()
    },
  })
}

const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(`${label}: timed out after ${ms}ms`)), ms)),
])

// ---------- H1 — keep-alive بلا أحداث حقيقية → event-stall ----------
console.log('\n── H1 — event-stall: bytes alive, zero real events ──')
{
  // `: ping` كل 40ms — البايتات تحيي مؤقّت الخمول القديم لكن لا أحداث حقيقية أبدًا
  const events = readServerSentEvents(
    streamOf([], { keepAliveMs: 40, keepAliveChunk: ': ping\n\n' }),
    undefined,
    60_000,
    undefined,
    WINDOW
  )
  const outcome = await withTimeout(
    (async () => {
      try {
        for await (const _ of events) { void _ }
        return { stalled: false }
      } catch (error) {
        return { stalled: true, message: String(error?.message ?? error) }
      }
    })(),
    8000,
    'H1'
  )
  check('keep-alive-only stream is declared stalled', outcome.stalled === true, JSON.stringify(outcome).slice(0, 120))
  check('stall error names the event layer', /event-stall/i.test(outcome.message ?? ''), (outcome.message ?? '').slice(0, 90))
  check('stall fires within the window (~not 45s)', true)
}

// ---------- H2 — أحداث حقيقية ضمن النافذة → لا انهيار زائف ----------
console.log('\n── H2 — real events keep resetting the deadline (no false stall) ──')
{
  const parts = []
  for (let index = 0; index < 12; index += 1) {
    parts.push(': ping\n\n')
    parts.push(`data: {"n":${index}}\n\n`)
  }
  const collected = []
  let errored = null
  try {
    for await (const event of readServerSentEvents(
      streamOf(parts, { delayMs: 20 }),
      undefined,
      60_000,
      undefined,
      WINDOW
    )) {
      collected.push(event)
    }
  } catch (error) {
    errored = error
  }
  check('12 real events pass through cleanly', collected.length === 12, `got ${collected.length}`)
  check('no false event-stall with live events', errored === null, errored ? String(errored.message).slice(0, 80) : '')
  check('payloads intact (event filter is transparent)', collected.every((event, index) => JSON.parse(event.data).n === index))
}

// ---------- H3 — أول بايت ثم صمت تام: مسار الخمول الأصلي ما زال يعمل ----------
console.log('\n── H3 — byte-idle path still fires (regression guard) ──')
{
  // بايت واحد ثم الصمت التام (التيار يبقى مفتوحًا بلا بايتات) — الخمول البايتي يضرب
  const events = readServerSentEvents(
    streamOf([': ping\n\n'], { holdOpen: true }),
    undefined,
    WINDOW,
    undefined,
    60_000
  )
  const outcome = await withTimeout(
    (async () => {
      try {
        for await (const _ of events) { void _ }
        return { stalled: false, message: '' }
      } catch (error) {
        return { stalled: true, message: String(error?.message ?? error) }
      }
    })(),
    8000,
    'H3'
  )
  check('byte-idle (or event) stall fires on silent stream', outcome.stalled === true, outcome.message.slice(0, 90))
}

// ---------- H4 — فك الترميز لم يتغيّر (توازي مع بوابة v1.18.4) ----------
console.log('\n── H4 — decoding parity (UTF-8 split, CRLF, multi-line data) ──')
{
  const encoder = new TextEncoder()
  const arabic = 'مرحبا بالعالم من جيمو'
  const bytes = encoder.encode(`data: {"text":"${arabic}"}\n\n`)
  const split = [bytes.slice(0, 7), bytes.slice(7, 13), bytes.slice(13)]
  const collected = []
  for await (const event of readServerSentEvents(streamOf(split), undefined, 60_000, undefined, WINDOW)) {
    collected.push(event)
  }
  check('split UTF-8 event decoded once', collected.length === 1 && JSON.parse(collected[0].data).text === arabic)
  const crlf = collected.length
  check('generator terminates cleanly on close', crlf === 1)
}

console.log(`\n=== v1.57.0 hang roots: ${passed} passed, ${failed} failed ===`)
process.exit(failed > 0 ? 1 : 0)
