/* eslint-disable antfu/no-import-dist, test/no-import-node-test */
import assert from 'node:assert/strict'
import test from 'node:test'

import { connect, SpaceProtocolError } from '../dist/space/index.js'

class FakePort {
  onmessage = null
  sent = []

  emit(data) {
    this.onmessage?.({ data })
  }

  postMessage(message) {
    this.sent.push(message)
  }

  start() {}
}

class FakeSpaceWindow {
  listeners = new Set()

  document = {
    documentElement: {
      style: { overscrollBehaviorY: 'auto' },
    },
  }

  parent = {
    postMessage() {},
  }

  addEventListener(_type, listener) {
    this.listeners.add(listener)
  }

  dispatchMessage(event) {
    for (const listener of this.listeners)
      listener(event)
  }

  removeEventListener(_type, listener) {
    this.listeners.delete(listener)
  }
}

function replaceGlobal(name, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value,
    writable: true,
  })

  return () => {
    if (descriptor)
      Object.defineProperty(globalThis, name, descriptor)
    else
      delete globalThis[name]
  }
}

async function connectWithHost(
  origin = 'https://acme.simple.lcl',
  context = { applicationId: 'app-a', kind: 'record', recordId: 'rec-1', tableName: 'contacts' },
  protocols = { params: 1 },
  params = undefined,
) {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: origin })
    spaceWindow.dispatchMessage({
      data: { context, params, protocols, type: 'INIT_RPC' },
      origin,
      ports: [port],
    })
    return { port, simple: await connection }
  }
  finally {
    restoreWindow()
  }
}

test('navigation opens typed record, table, space, knowledge, and url destinations with default appId', async () => {
  const { port, simple } = await connectWithHost('https://acme.simple.lcl', { applicationId: 'app-a', kind: 'standalone' })

  simple.navigation.open({ kind: 'record', recordId: 'rec-2', tab: 'terms', tableName: 'contacts' })
  simple.navigation.open({ appId: 'app-b', kind: 'table', tableName: 'orders', target: 'new-tab' })
  simple.navigation.open({ kind: 'space', params: { job: 'J-1' }, space: 'time-review', tab: 'pending' })
  simple.navigation.open({ documentId: 'DOC-9', kind: 'knowledge' })
  simple.navigation.open({ kind: 'url', target: 'new-tab', url: 'https://docs.example.com/guide?topic=a#part-2' })

  assert.deepEqual(port.sent, [
    {
      payload: {
        destination: { appId: 'app-a', kind: 'record', recordId: 'rec-2', tab: 'terms', tableName: 'contacts' },
        target: 'same-tab',
        url: 'https://acme.simple.lcl/om/app-a/contacts/rec-2?tab=terms',
      },
      type: 'NAVIGATE_REQUEST',
    },
    {
      payload: {
        destination: { appId: 'app-b', kind: 'table', tableName: 'orders' },
        target: 'new-tab',
        url: 'https://acme.simple.lcl/om/app-b/orders',
      },
      type: 'NAVIGATE_REQUEST',
    },
    {
      payload: {
        destination: { appId: 'app-a', kind: 'space', params: { job: 'J-1' }, space: 'time-review', tab: 'pending' },
        target: 'same-tab',
      },
      type: 'NAVIGATE_REQUEST',
    },
    {
      payload: {
        destination: { documentId: 'DOC-9', kind: 'knowledge' },
        target: 'same-tab',
        url: 'https://acme.simple.lcl/knowledge/DOC-9',
      },
      type: 'NAVIGATE_REQUEST',
    },
    {
      payload: {
        destination: { kind: 'url', url: 'https://docs.example.com/guide?topic=a#part-2' },
        target: 'new-tab',
        url: 'https://docs.example.com/guide?topic=a#part-2',
      },
      type: 'NAVIGATE_REQUEST',
    },
  ])
})

test('navigation rejects legacy path options, invalid destinations, and invalid targets', async () => {
  const { port, simple } = await connectWithHost()

  for (const invalid of [
    null,
    {},
    { path: '/om/app-a/contacts/rec-2' },
    { kind: 'unknown' },
    { kind: 'record', recordId: '', tableName: 'contacts' },
    { kind: 'table', tableName: 'bad table' },
    { kind: 'space', space: 'bad/space' },
    { documentId: '', kind: 'knowledge' },
    { kind: 'record', recordId: 'rec-2', tableName: 'contacts', target: '_blank' },
    { kind: 'url', target: 'same-tab', url: 'https://docs.example.com/guide' },
    { kind: 'url', url: 'https://docs.example.com/guide' },
    { kind: 'url', target: 'new-tab', url: 'http://docs.example.com/guide' },
    { kind: 'url', target: 'new-tab', url: 'javascript:alert(1)' },
    { kind: 'url', target: 'new-tab', url: 'https://user:secret@docs.example.com/guide' },
  ]) {
    assert.throws(
      () => simple.navigation.open(invalid),
      error => error instanceof SpaceProtocolError && error.code === 'invalid_request',
      `expected ${JSON.stringify(invalid)} to be refused`,
    )
  }

  assert.equal(port.sent.length, 0)
})

test('navigation is unavailable when the connected host origin is not HTTPS', async () => {
  const { port, simple } = await connectWithHost('http://acme.simple.lcl')

  assert.throws(
    () => simple.navigation.open({ kind: 'record', recordId: 'rec-2', tableName: 'contacts' }),
    error => error instanceof SpaceProtocolError && error.code === 'unavailable',
  )
  assert.equal(port.sent.length, 0)
})

test('navigation.params initializes from INIT_RPC, updates URL params, and notifies subscribers on host popstate changes', async () => {
  const { port, simple } = await connectWithHost(
    'https://acme.simple.lcl',
    { applicationId: 'app-a', kind: 'standalone' },
    { params: 1 },
    { job: 'J-1', tab: 'ignored-reserved' },
  )

  assert.deepEqual(simple.navigation.params.get(), { job: 'J-1' })

  const seen = []
  const unsubscribe = simple.navigation.params.subscribe(next => seen.push(next))

  simple.navigation.params.set({ filter: 'open' })
  simple.navigation.params.set({ job: null }, { replace: true })

  assert.deepEqual(simple.navigation.params.get(), { filter: 'open' })
  assert.deepEqual(port.sent, [
    { params: { filter: 'open', job: 'J-1' }, replace: false, type: 'SPACE_NAVIGATION_PARAMS_SET' },
    { params: { filter: 'open' }, replace: true, type: 'SPACE_NAVIGATION_PARAMS_SET' },
  ])

  // Host notifies after browser Back / native swipe-back without remounting iframe
  port.emit({ params: { job: 'J-1' }, type: 'SPACE_NAVIGATION_PARAMS_CHANGED' })
  assert.deepEqual(simple.navigation.params.get(), { job: 'J-1' })
  assert.deepEqual(seen, [
    { filter: 'open', job: 'J-1' },
    { filter: 'open' },
    { job: 'J-1' },
  ])

  unsubscribe()
  port.emit({ params: { filter: 'closed' }, type: 'SPACE_NAVIGATION_PARAMS_CHANGED' })
  assert.equal(seen.length, 3)
})

test('navigation.params rejects reserved keys and fails cleanly when host did not negotiate params protocol', async () => {
  const { simple } = await connectWithHost('https://acme.simple.lcl', { applicationId: 'app-a', kind: 'standalone' }, { params: 1 })

  for (const patch of [{ tab: 'overview' }, { view: 'default' }, { 'bad key': 'x' }]) {
    assert.throws(
      () => simple.navigation.params.set(patch),
      error => error instanceof SpaceProtocolError && error.code === 'invalid_request',
    )
  }

  const { simple: legacyHost } = await connectWithHost('https://acme.simple.lcl', { applicationId: 'app-a', kind: 'standalone' }, {})
  assert.throws(
    () => legacyHost.navigation.params.set({ filter: 'open' }),
    error => error instanceof SpaceProtocolError && error.code === 'unavailable',
  )
})

test('navigation opens typed task list and task detail destinations', async () => {
  const { port, simple } = await connectWithHost('https://acme.simple.lcl', { applicationId: 'app-a', kind: 'standalone' })

  simple.navigation.open({ kind: 'task' })
  simple.navigation.open({ kind: 'task', target: 'new-tab', taskId: 'TSK-42' })

  assert.deepEqual(port.sent.map(m => m.payload), [
    {
      destination: { kind: 'task' },
      target: 'same-tab',
      url: 'https://acme.simple.lcl/tasks',
    },
    {
      destination: { kind: 'task', taskId: 'TSK-42' },
      target: 'new-tab',
      url: 'https://acme.simple.lcl/tasks/TSK-42',
    },
  ])

  assert.throws(
    () => simple.navigation.open({ kind: 'task', taskId: '../bad' }),
    err => err instanceof SpaceProtocolError && err.code === 'invalid_request',
  )
})
