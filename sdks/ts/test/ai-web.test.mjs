/* eslint-disable test/no-import-node-test */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import test from 'node:test'

import { build } from 'esbuild'

const context = { logic: { execution_id: 'LEX-AI-WEB' } }

async function bundle() {
  const result = await build({
    bundle: true,
    entryPoints: [new URL('../dist/ai.js', import.meta.url).pathname],
    format: 'esm',
    logLevel: 'silent',
    platform: 'neutral',
    write: false,
  })

  const source = Buffer.from(result.outputFiles[0].text).toString('base64')

  return import(`data:text/javascript;base64,${source}`)
}

const ai = await bundle()

function install(response) {
  const calls = []

  globalThis.__host = {
    call(name, params) {
      calls.push({ name, params: JSON.parse(JSON.stringify(params)) })
      return response
    },
    cast() {},
    getContext: () => ({}),
  }

  return calls
}

test('searchWeb sends its query and set options and returns the host result', async () => {
  const data = { pages: [{ url: 'https://example.com/transit' }] }
  const calls = install({ data, ok: true })

  const result = await ai.searchWeb(
    'public transit plans',
    { focus: undefined, freshWithinHours: 0, fullText: false, limit: 10 },
    context,
  )

  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, 'action:ai/web/search')
  assert.deepEqual(calls[0].params, {
    options: { freshWithinHours: 0, fullText: false, limit: 10 },
    query: 'public transit plans',
  })
  assert.strictEqual(result, data)
})

test('parseWeb sends its addresses and set options and returns the host result', async () => {
  const data = { pages: [{ ok: true, text: 'A new plan', title: 'Transit plans', url: 'https://example.com/transit' }] }
  const calls = install({ data, ok: true })

  const result = await ai.parseWeb(
    ['https://example.com/transit'],
    { freshWithinHours: 0, fullText: false, subpages: 0, summary: undefined },
    context,
  )

  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, 'action:ai/web/parse')
  assert.deepEqual(calls[0].params, {
    options: { freshWithinHours: 0, fullText: false, subpages: 0 },
    urls: ['https://example.com/transit'],
  })
  assert.strictEqual(result, data)
})

test('askWeb sends its question and set options and returns the host result', async () => {
  const data = { answer: '1895', sources: [{ url: 'https://example.com/history' }] }
  const schema = { properties: { year: { type: 'integer' } }, type: 'object' }
  const calls = install({ data, ok: true })

  const result = await ai.askWeb(
    'When was the first public library founded?',
    { country: undefined, schema },
    context,
  )

  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, 'action:ai/web/ask')
  assert.deepEqual(calls[0].params, {
    options: { schema },
    question: 'When was the first public library founded?',
  })
  assert.strictEqual(result, data)
})

test('web calls preserve a host refusal message', async () => {
  const message = 'web_invalid_request: the request cannot be completed.'
  const calls = [
    { action: 'action:ai/web/search', run: () => ai.searchWeb('plans', {}, context) },
    { action: 'action:ai/web/parse', run: () => ai.parseWeb(['https://example.com'], {}, context) },
    { action: 'action:ai/web/ask', run: () => ai.askWeb('When was the first public library founded?', {}, context) },
  ]

  for (const { action, run } of calls) {
    const hostCalls = install({ error: { message }, ok: false })

    await assert.rejects(run(), error => error instanceof Error && error.message === message)
    assert.equal(hostCalls[0].name, action)
  }
})
