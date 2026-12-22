/* eslint-disable test/no-import-node-test */

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const tokens = await import(new URL('../dist/tokens/index.js', import.meta.url).href)

function parseCssVars(block) {
  const result = {}
  for (const match of block.matchAll(/(--simple-[a-z0-9-]+):([^;]+);/g)) {
    result[match[1]] = match[2].trim()
  }
  return result
}

test('tokens subpath and tokens.json maintain 100% parity with theme.css', async () => {
  const css = await readFile(new URL('../theme.css', import.meta.url), 'utf8')
  const json = JSON.parse(await readFile(new URL('../tokens.json', import.meta.url), 'utf8'))

  const rootBlock = css.match(/:root\s*\{([^}]*)\}/)?.[1]
  const darkBlock = css.match(/\.dark\s*\{([^}]*)\}/)?.[1]
  assert.ok(rootBlock, 'theme.css must define :root tokens')
  assert.ok(darkBlock, 'theme.css must define .dark overrides')

  const cssLight = parseCssVars(rootBlock)
  const cssDark = { ...cssLight, ...parseCssVars(darkBlock) }

  assert.equal(tokens.SIMPLE_TOKEN_COUNT, 131)
  assert.equal(json.count, 131)
  assert.deepEqual(tokens.SIMPLE_LIGHT_TOKENS, cssLight)
  assert.deepEqual(tokens.SIMPLE_DARK_TOKENS, cssDark)
  assert.deepEqual(json.light, cssLight)
  assert.deepEqual(json.dark, cssDark)

  for (const key of [
    '--simple-duration-instant',
    '--simple-duration-fast',
    '--simple-duration-normal',
    '--simple-duration-slow',
    '--simple-easing-standard',
    '--simple-easing-emphasized',
    '--simple-z-base',
    '--simple-z-sticky',
    '--simple-z-dropdown',
    '--simple-z-overlay',
    '--simple-z-modal',
    '--simple-z-toast',
  ]) {
    assert.equal(tokens.isSimpleTokenName(key), true, `${key} must be in canonical tokens`)
  }
  assert.equal(tokens.isSimpleTokenName('--simple-does-not-exist'), false)
})
