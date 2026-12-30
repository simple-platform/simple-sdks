/* eslint-disable antfu/no-import-dist, test/no-import-node-test */
import assert from 'node:assert/strict'
import test from 'node:test'

import { createSimpleClient, DEFAULT_TABS_TIMEOUT_MS, PROTOCOL_VERSION } from '../dist/space/core.js'
import {
  connect,
  SpaceDataError,
  SpaceProtocolError,
} from '../dist/space/index.js'
import { applyThemeSnapshot, parseThemeSnapshot } from '../dist/space/theme.js'

test('theme snapshot accepts only --simple- tokens and rejects arbitrary overrides', () => {
  const snapshot = parseThemeSnapshot({
    mode: 'light',
    tokens: {
      '--branding-custom': 'red; position:fixed',
      '--branding-primary': 'url(https://example.com)',
      '--simple-color-action-primary': '#2459a6',
    },
    version: 1,
  })
  assert.equal(snapshot.tokens['--simple-color-action-primary'], '#2459a6')
  assert.equal(snapshot.tokens['--branding-primary'], undefined)
  assert.equal(snapshot.tokens['--branding-custom'], undefined)
  const tokens = new Map()
  const applied = new Set()
  const root = { style: { removeProperty: name => tokens.delete(name), setProperty: (name, value) => tokens.set(name, value) } }
  applyThemeSnapshot(root, applied, snapshot)
  assert.equal(tokens.get('--simple-color-action-primary'), '#2459a6')
  assert.equal(tokens.get('--branding-primary'), undefined)
  applyThemeSnapshot(root, applied, parseThemeSnapshot({ mode: 'dark', tokens: { '--simple-color-action-primary': '#b9d4ff' }, version: 1 }))
  assert.equal(tokens.get('--simple-color-action-primary'), '#b9d4ff')
  assert.equal(tokens.size, 1)
})

const getRecordFormBridge = record => record[Symbol.for('@simpleplatform/sdk/space/managed-record-ui/v1')]

class FakePort {
  onmessage = null
  sent = []
  started = false
  transfers = []

  emit(data) {
    this.onmessage?.({ data })
  }

  postMessage(message, transfer) {
    this.sent.push(message)
    this.transfers.push(transfer)
  }

  start() {
    this.started = true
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

class FakeSpaceWindow {
  listeners = new Set()
  parentMessages = []
  document = (() => {
    const head = {
      appendChild(child) {
        this.children.push(child)
        return child
      },
      children: [],
      querySelector(selector) {
        if (selector === 'link[data-simple-font="google"]') {
          return this.children.find(child => child.getAttribute?.('data-simple-font') === 'google' || child['data-simple-font'] === 'google') ?? null
        }
        return null
      },
      removeChild(child) {
        const index = this.children.indexOf(child)
        if (index !== -1) {
          this.children.splice(index, 1)
        }
        return child
      },
    }

    const doc = {
      createElement(tagName) {
        if (tagName === 'link') {
          const link = {
            attributes: new Map(),
            getAttribute(name) {
              return this.attributes.get(name) ?? null
            },
            href: '',
            rel: '',
            remove() {
              const index = head.children.indexOf(link)
              if (index !== -1) {
                head.children.splice(index, 1)
              }
            },
            setAttribute(name, value) {
              this.attributes.set(name, value)
              this[name] = value
            },
          }
          return link
        }
        return {}
      },
      documentElement: {
        classList: {
          classes: new Set(),
          contains(name) {
            return this.classes.has(name)
          },
          toggle(name, force) {
            const shouldAdd = force ?? !this.classes.has(name)
            if (shouldAdd) {
              this.classes.add(name)
            }
            else {
              this.classes.delete(name)
            }
            return shouldAdd
          },
        },
        style: {
          getPropertyValue(name) {
            return this.properties.get(name) ?? ''
          },
          overscrollBehaviorX: 'auto',
          overscrollBehaviorY: 'auto',
          properties: new Map(),
          removeProperty(name) {
            const value = this.properties.get(name) ?? ''
            this.properties.delete(name)
            delete this[name]
            return value
          },
          setProperty(name, value) {
            this.properties.set(name, value)
            this[name] = value
          },
        },
      },
      head,
      querySelector(selector) {
        return head.querySelector(selector)
      },
    }
    return doc
  })()

  parent = {
    postMessage: (message, targetOrigin) => this.parentMessages.push({ message, targetOrigin }),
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

function primaryRecordResponse(requestId) {
  return {
    ok: true,
    protocol: PROTOCOL_VERSION,
    requestId,
    result: {
      sessionId: 'space-session-primary',
      snapshot: {
        errors: { fields: {}, form: [] },
        fields: {},
        revision: 0,
        values: { status: 'draft' },
      },
    },
  }
}

const recordContext = {
  applicationId: 'dev.simple.system',
  kind: 'record',
  recordId: 'USR000005',
  tableName: 'user',
}

async function connectWithHost(port, context, protocols, runtime, theme, spaceWindow = new FakeSpaceWindow()) {
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context,
        protocols,
        ...(runtime ? { runtime } : {}),
        ...(theme !== undefined ? { theme } : {}),
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    return await connection
  }
  finally {
    restoreWindow()
  }
}

test('connects a Space without exposing embedded transport configuration', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })

    assert.deepEqual(spaceWindow.parentMessages, [{
      message: { protocols: { action: [1], context: [2], document: [1], form: [3, 2], header: [1], hostUi: [1], params: [1], record: [1], records: [1], tabs: [1], task: [1], theme: [1], toast: [1] }, type: 'SPACE_READY' },
      targetOrigin: 'https://acme.simple.lcl',
    }])

    spaceWindow.dispatchMessage({
      data: { context: recordContext, protocols: { record: 1 }, type: 'INIT_RPC' },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })

    const simple = await connection
    assert.equal('record' in simple, false)
    const primaryRecord = simple.records.current()
    port.emit({
      response: primaryRecordResponse(port.sent[0].request.requestId),
      type: 'SPACE_PROTOCOL_RESPONSE',
    })

    assert.equal((await primaryRecord).id, 'space-session-primary')
  }
  finally {
    restoreWindow()
  }
})

test('opens a secondary session in a general Space only when records was negotiated', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, { kind: 'standalone' }, { records: 1 })
  const target = { appId: 'app-a', recordId: 'rec-1', tableName: 'contacts' }
  const opening = simple.records.open(target)

  assert.equal(port.sent[0].request.operation, 'records.open')
  assert.deepEqual(port.sent[0].request.payload, target)
  port.emit({
    response: {
      ok: true,
      protocol: PROTOCOL_VERSION,
      requestId: port.sent[0].request.requestId,
      result: {
        form: { fields: [], recordId: target.recordId, tableId: 'table-1' },
        sessionId: 'session-opened',
        snapshot: primaryRecordResponse('unused').result.snapshot,
      },
    },
    type: 'SPACE_PROTOCOL_RESPONSE',
  })
  assert.equal((await opening).id, 'session-opened')
  await assert.rejects(() => simple.records.current(), error =>
    error instanceof SpaceProtocolError && error.code === 'unavailable')

  const oldHost = await connectWithHost(new FakePort(), { kind: 'standalone' }, {})
  await assert.rejects(() => oldHost.records.open(target), error =>
    error instanceof SpaceProtocolError && error.code === 'unavailable')
})

test('reuses the connection promise while waiting for the host', async () => {
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const first = connect({ targetOrigin: 'https://acme.simple.lcl' })
    const second = connect({ targetOrigin: 'https://acme.simple.lcl' })

    assert.strictEqual(second, first)
    assert.equal(spaceWindow.parentMessages.length, 1)
    assert.equal(spaceWindow.listeners.size, 1)

    spaceWindow.dispatchMessage({
      data: { context: recordContext, type: 'INIT_RPC' },
      origin: 'https://acme.simple.lcl',
      ports: [new FakePort()],
    })
    assert.strictEqual(await second, await first)
  }
  finally {
    restoreWindow()
  }
})

test('reuses the resolved connection promise and client', async () => {
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const first = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: { context: recordContext, type: 'INIT_RPC' },
      origin: 'https://acme.simple.lcl',
      ports: [new FakePort()],
    })
    const simple = await first
    const second = connect({ targetOrigin: 'https://acme.simple.lcl' })

    assert.strictEqual(second, first)
    assert.strictEqual(await second, simple)
    assert.equal(spaceWindow.parentMessages.length, 1)
    assert.equal(spaceWindow.listeners.size, 0)
  }
  finally {
    restoreWindow()
  }
})

test('rejects a different connection origin without announcing or listening again', async () => {
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const first = connect({ targetOrigin: 'https://acme.simple.lcl' })
    const second = connect({ targetOrigin: 'https://other.simple.lcl' })
    const rejection = assert.rejects(second, error =>
      error instanceof SpaceProtocolError
      && error.code === 'invalid_request'
      && error.message === 'connect() already opened this Space\'s connection to a different targetOrigin.')

    spaceWindow.dispatchMessage({
      data: { context: recordContext, type: 'INIT_RPC' },
      origin: 'https://other.simple.lcl',
      ports: [],
    })
    await rejection
    assert.equal(spaceWindow.parentMessages.length, 1)
    assert.equal(spaceWindow.listeners.size, 1)

    spaceWindow.dispatchMessage({
      data: { context: recordContext, type: 'INIT_RPC' },
      origin: 'https://acme.simple.lcl',
      ports: [new FakePort()],
    })
    await first
  }
  finally {
    restoreWindow()
  }
})

test('announces again after a handshake fails without a port or valid context', async () => {
  for (const invalidHandshake of [
    { code: 'unavailable', context: recordContext, ports: [] },
    { code: 'invalid_response', context: undefined, ports: [new FakePort()] },
  ]) {
    const spaceWindow = new FakeSpaceWindow()
    const restoreWindow = replaceGlobal('window', spaceWindow)

    try {
      const first = connect({ targetOrigin: 'https://acme.simple.lcl' })
      spaceWindow.dispatchMessage({
        data: { context: invalidHandshake.context, type: 'INIT_RPC' },
        origin: 'https://acme.simple.lcl',
        ports: invalidHandshake.ports,
      })
      await assert.rejects(first, error =>
        error instanceof SpaceProtocolError && error.code === invalidHandshake.code)

      const second = connect({ targetOrigin: 'https://acme.simple.lcl' })
      assert.notStrictEqual(second, first)
      assert.equal(spaceWindow.parentMessages.length, 2)
      assert.equal(spaceWindow.listeners.size, 1)

      spaceWindow.dispatchMessage({
        data: { context: recordContext, type: 'INIT_RPC' },
        origin: 'https://acme.simple.lcl',
        ports: [new FakePort()],
      })
      await second
    }
    finally {
      restoreWindow()
    }
  }
})

test('opens a fresh connection for a new window object', async () => {
  const firstClient = await connectWithHost(new FakePort(), recordContext)
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    assert.equal(spaceWindow.parentMessages.length, 1)
    assert.equal(spaceWindow.listeners.size, 1)

    spaceWindow.dispatchMessage({
      data: { context: recordContext, type: 'INIT_RPC' },
      origin: 'https://acme.simple.lcl',
      ports: [new FakePort()],
    })
    assert.notStrictEqual(await connection, firstClient)
  }
  finally {
    restoreWindow()
  }
})

test('disables root viewport overscroll when connecting an embedded Space', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })

    assert.equal(spaceWindow.document.documentElement.style.overscrollBehaviorY, 'none')
    assert.equal(spaceWindow.document.documentElement.style.overscrollBehaviorX, 'auto')

    spaceWindow.dispatchMessage({
      data: { context: recordContext, protocols: { record: 1 }, type: 'INIT_RPC' },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })

    assert.deepEqual((await connection).context, recordContext)
  }
  finally {
    restoreWindow()
  }
})

test('keeps managed UI integration out of package exports', async () => {
  const publicSpace = await import('../dist/space/index.js')

  assert.equal('getRecordFormBridge' in publicSpace, false)
  await assert.rejects(
    () => import('@simpleplatform/sdk/space/internal'),
    { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' },
  )
  await assert.rejects(
    () => import('@simpleplatform/sdk/space/managed-ui'),
    { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' },
  )
  assert.equal('connectSpace' in publicSpace, false)
})

test('requires an explicit HTTP or HTTPS origin', async () => {
  await assert.rejects(
    () => connect({ targetOrigin: 'https://acme.simple.lcl/record' }),
    error => error instanceof SpaceProtocolError
      && error.code === 'invalid_request'
      && error.message === 'connect() requires targetOrigin to be an HTTP or HTTPS origin.',
  )
})

test('forwards versioned requests over a dedicated MessagePort', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, recordContext, { header: 1, record: 1 })

  const response = simple.records.current()

  assert.equal(port.started, true)
  assert.deepEqual(port.sent, [{
    request: {
      operation: 'record.current',
      payload: {},
      protocol: 1,
      requestId: port.sent[0].request.requestId,
    },
    type: 'SPACE_PROTOCOL_REQUEST',
  }])

  port.emit({
    response: primaryRecordResponse(port.sent[0].request.requestId),
    type: 'SPACE_PROTOCOL_RESPONSE',
  })

  assert.equal((await response).id, 'space-session-primary')
})

test('multiplexes GraphQL data requests over the record protocol MessagePort', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, { kind: 'standalone' })
  const request = simple.data.query('query ListUsers { dev_simple_system__users { id } }', { limit: 1 })
  const payload = port.sent[0].payload

  assert.equal(port.sent[0].type, 'GRAPHQL_REQUEST')
  assert.equal(payload.query, 'query ListUsers { dev_simple_system__users { id } }')
  assert.deepEqual(payload.variables, { limit: 1 })

  port.emit({
    data: { users: [{ id: 'USR000001' }] },
    id: payload.id,
    type: 'GRAPHQL_RESPONSE',
  })

  assert.deepEqual(await request, { users: [{ id: 'USR000001' }] })
})

test('maps GraphQL bridge failures to a structured Space data error', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, { kind: 'standalone' })
  const request = simple.data.query('query RestrictedUsers { dev_simple_system__users { id } }')
  const payload = port.sent[0].payload

  port.emit({
    error: 'You cannot query users.',
    errors: [{ message: 'You cannot query users.' }],
    id: payload.id,
    type: 'GRAPHQL_RESPONSE',
  })

  await assert.rejects(
    () => request,
    error => error instanceof SpaceDataError
      && error.code === 'request_failed'
      && error.message === 'You cannot query users.',
  )
})

for (const { message, name, response } of [
  {
    message: 'Clock-out must be after clock-in',
    name: 'prefers GraphQL issue messages over the host error',
    response: {
      error: 'Validation failed',
      errors: [{ extensions: { issues: [{ message: 'Clock-out must be after clock-in' }] }, message: 'Validation failed' }],
    },
  },
  {
    message: 'A payroll for this week already exists',
    name: 'prefers GraphQL constraint details over the host error',
    response: {
      error: 'Constraint failed',
      errors: [{ extensions: { details: { message: 'A payroll for this week already exists' } }, message: 'Constraint failed' }],
    },
  },
  {
    message: 'Clock-out must be after clock-in',
    name: 'prefers GraphQL issue messages over constraint details',
    response: {
      errors: [{
        extensions: {
          details: { message: 'A payroll for this week already exists' },
          issues: [{ message: 'Clock-out must be after clock-in' }],
        },
        message: 'Validation failed',
      }],
    },
  },
  {
    message: 'First\nSecond',
    name: 'preserves joined GraphQL host error messages without extensions',
    response: {
      error: 'First\nSecond',
      errors: [{ message: 'First' }, { message: 'Second' }],
    },
  },
  {
    message: 'Only here',
    name: 'uses the first GraphQL error message without a host error',
    response: { errors: [{ message: 'Only here' }] },
  },
  {
    message: 'Plain failure',
    name: 'uses a plain GraphQL host error without an errors array',
    response: { error: 'Plain failure' },
  },
]) {
  test(name, async () => {
    const port = new FakePort()
    const simple = await connectWithHost(port, { kind: 'standalone' })
    const request = simple.data.query('query RestrictedUsers { dev_simple_system__users { id } }')
    const payload = port.sent[0].payload

    port.emit({ ...response, id: payload.id, type: 'GRAPHQL_RESPONSE' })

    await assert.rejects(() => request, (error) => {
      assert.ok(error instanceof SpaceDataError)
      assert.equal(error.code, 'request_failed')
      assert.equal(error.message, message)
      assert.deepEqual(error.details, response.errors)
      return true
    })
  })
}

test('offers supported Space capabilities including document staging', async () => {
  const spaceWindow = new FakeSpaceWindow()
  const port = new FakePort()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })

    assert.deepEqual(spaceWindow.parentMessages, [{
      message: { protocols: { action: [1], context: [2], document: [1], form: [3, 2], header: [1], hostUi: [1], params: [1], record: [1], records: [1], tabs: [1], task: [1], theme: [1], toast: [1] }, type: 'SPACE_READY' },
      targetOrigin: 'https://acme.simple.lcl',
    }])

    spaceWindow.dispatchMessage({
      data: { context: recordContext, protocols: { document: 1, record: 1 }, type: 'INIT_RPC' },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    const simple = await connection
    assert.deepEqual(simple.context, recordContext)
    assert.equal('record' in simple, false)
    assert.equal(typeof simple.documents.stage, 'function')
    const primaryRecord = simple.records.current()

    port.emit({
      response: primaryRecordResponse(port.sent[0].request.requestId),
      type: 'SPACE_PROTOCOL_RESPONSE',
    })

    assert.equal((await primaryRecord).id, 'space-session-primary')
  }
  finally {
    restoreWindow()
  }
})

test('SPACE_READY advertises supported protocol versions including records: [1]', () => {
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    connect({ targetOrigin: 'https://acme.simple.lcl' })
    assert.equal(spaceWindow.parentMessages.length, 1)
    const [readyMessage] = spaceWindow.parentMessages
    assert.equal(readyMessage.targetOrigin, 'https://acme.simple.lcl')
    assert.equal(readyMessage.message.type, 'SPACE_READY')
    assert.deepEqual(readyMessage.message.protocols, {
      action: [1],
      context: [2],
      document: [1],
      form: [3, 2],
      header: [1],
      hostUi: [1],
      params: [1],
      record: [1],
      records: [1],
      tabs: [1],
      task: [1],
      theme: [1],
      toast: [1],
    })
  }
  finally {
    restoreWindow()
  }
})

test('keeps the host-selected UI Runtime descriptor private to the managed form bridge', async () => {
  const port = new FakePort()
  const runtime = {
    url: 'https://acme.simple.lcl/ui-runtime/ui-runtime-abc123.js',
    version: '0.1.0',
  }
  const simple = await connectWithHost(port, recordContext, { form: 2, record: 1 }, runtime)
  assert.equal(Object.hasOwn(simple.ui, 'runtime'), false)

  const opening = simple.records.current()
  const response = primaryRecordResponse(port.sent.at(-1).request.requestId)
  response.result.form = { fields: [] }
  port.emit({ response, type: 'SPACE_PROTOCOL_RESPONSE' })

  const record = await opening
  const bridge = getRecordFormBridge(record)
  assert.deepEqual(bridge.runtime, runtime)
  assert.equal(Object.isFrozen(bridge.runtime), true)
})

test('keeps header callbacks inside the Space while sending only button state to the host', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, recordContext, { header: 1, record: 1 })
  assert.equal('setActions' in simple.ui.header, false)
  let completeAction
  const actionCompletion = new Promise((resolve) => {
    completeAction = resolve
  })

  simple.ui.header.actions.set([{
    disabled: false,
    icon: 'phone',
    id: 'start-call',
    label: 'Start call',
    onClick: () => actionCompletion,
    type: 'primary',
  }])

  assert.deepEqual(port.sent.at(-1), {
    actions: [{
      disabled: false,
      icon: 'phone',
      id: 'start-call',
      label: 'Start call',
      loading: undefined,
      type: 'primary',
    }],
    type: 'SPACE_HEADER_ACTIONS_SET',
  })

  port.emit({
    actionId: 'start-call',
    invocationId: 'invoke-1',
    type: 'SPACE_HEADER_ACTION_INVOKE',
  })
  completeAction()
  await new Promise(resolve => setImmediate(resolve))

  assert.deepEqual(port.sent.at(-1), {
    actionId: 'start-call',
    invocationId: 'invoke-1',
    ok: true,
    type: 'SPACE_HEADER_ACTION_RESULT',
  })
})

test('actions.set works in standalone Spaces when negotiated and rejects when host capability is absent', async () => {
  const standalonePort = new FakePort()
  const standalone = await connectWithHost(standalonePort, { applicationId: 'app-a', kind: 'standalone' }, { header: 1 })
  standalone.ui.header.actions.set([{ id: 'new', label: 'New', onClick: () => {} }])
  assert.equal(standalonePort.sent.at(-1).type, 'SPACE_HEADER_ACTIONS_SET')

  const unsupportedPort = new FakePort()
  const unsupported = await connectWithHost(unsupportedPort, recordContext, { record: 1 })
  assert.equal('setActions' in unsupported.ui.header, false)
  assert.throws(
    () => unsupported.ui.header.actions.set([]),
    error => error instanceof SpaceProtocolError
      && error.code === 'unavailable'
      && error.message === 'The header-action bridge is unavailable for this Space.',
  )
})

test('actions.set retains loading state and handles callback failures', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, recordContext, { header: 1, record: 1 })

  simple.ui.header.actions.set([{
    disabled: true,
    id: 'refresh',
    label: 'Refreshing…',
    loading: true,
    onClick: () => {
      throw new Error('Action failed to execute.')
    },
  }])

  assert.deepEqual(port.sent.at(-1), {
    actions: [{
      disabled: true,
      icon: undefined,
      id: 'refresh',
      label: 'Refreshing…',
      loading: true,
      type: undefined,
    }],
    type: 'SPACE_HEADER_ACTIONS_SET',
  })

  port.emit({
    actionId: 'refresh',
    invocationId: 'invoke-fail',
    type: 'SPACE_HEADER_ACTION_INVOKE',
  })
  await new Promise(resolve => setImmediate(resolve))

  assert.deepEqual(port.sent.at(-1), {
    actionId: 'refresh',
    error: 'Action failed to execute.',
    invocationId: 'invoke-fail',
    ok: false,
    type: 'SPACE_HEADER_ACTION_RESULT',
  })
})

test('sends plain-text toast requests only when the host negotiates toast support', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, { kind: 'standalone' }, { toast: 1 })

  simple.ui.toast.show({ description: 'Saved.', variant: 'default' })

  assert.deepEqual(port.sent, [{
    options: { description: 'Saved.', variant: 'default' },
    type: 'SPACE_TOAST_SHOW',
  }])

  const unsupportedPort = new FakePort()
  const unsupported = await connectWithHost(unsupportedPort, { kind: 'standalone' }, {})
  assert.throws(
    () => unsupported.ui.toast.show({ description: 'Saved.' }),
    error => error instanceof SpaceProtocolError && error.code === 'unavailable',
  )
  assert.deepEqual(unsupportedPort.sent, [])
})

test('does not advertise the rejected legacy managed-form transport', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, recordContext, { form: 2, record: 1 })
  assert.equal(simple.context.kind, 'record')
})

test('exposes only private form metadata for the iframe-owned form protocol', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, recordContext, { form: 2, record: 1 })
  const opening = simple.records.current()
  const requestId = port.sent.at(-1).request.requestId
  const response = primaryRecordResponse(requestId)
  response.result.form = {
    fields: [{
      displayName: 'First name',
      id: 'field-first-name',
      isRequired: true,
      name: 'first_name',
      position: 0,
      readOnly: false,
      type: 'string',
    }],
  }
  port.emit({ response, type: 'SPACE_PROTOCOL_RESPONSE' })

  const record = await opening
  const bridge = getRecordFormBridge(record)

  assert.deepEqual(bridge?.form, response.result.form)
  assert.equal('mount' in bridge, false)
})

test('renders a managed form when its first metadata arrives after record.current', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, recordContext, { form: 2, record: 1 })
  const initialFormUpdate = {
    fields: [{ id: 'field-name', isRequired: true, name: 'name', readOnly: false, type: 'string' }],
  }

  // Form configuration can finish loading before or after the Space asks for
  // its record. Keep the newest host model until RecordForm subscribes.
  port.emit({ form: initialFormUpdate, type: 'SPACE_RECORD_FORM_UPDATE' })
  const recordRequest = simple.records.current()
  const requestId = port.sent[0].request.requestId
  port.emit({ response: primaryRecordResponse(requestId), type: 'SPACE_PROTOCOL_RESPONSE' })
  const record = await recordRequest
  const bridge = getRecordFormBridge(record)
  assert.ok(bridge)

  let receivedForm
  const unsubscribe = bridge.subscribeFormModel((form) => {
    receivedForm = form
  })
  assert.deepEqual(receivedForm, initialFormUpdate)

  const nextFormUpdate = {
    fields: [{ id: 'field-email', isRequired: false, name: 'email', readOnly: false, type: 'string' }],
  }
  port.emit({ form: nextFormUpdate, type: 'SPACE_RECORD_FORM_UPDATE' })
  assert.deepEqual(bridge.form, nextFormUpdate)
  assert.deepEqual(receivedForm, nextFormUpdate)
  unsubscribe()
})

test('includes private submit-preparation values in the host-owned record submit', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, recordContext, { form: 2, record: 1 })
  const opening = simple.records.current()
  const response = primaryRecordResponse(port.sent.at(-1).request.requestId)
  response.result.form = { fields: [] }
  port.emit({ response, type: 'SPACE_PROTOCOL_RESPONSE' })

  const record = await opening
  const bridge = getRecordFormBridge(record)
  assert.ok(bridge)
  bridge.registerSubmitPreparation(async () => ({
    document: [{ file_hash: 'uploaded-file' }],
  }))

  const submitting = record.submit()
  for (let turn = 0; turn < 20 && !port.sent.some(message => message.request?.operation === 'record.submit'); turn++)
    await new Promise(resolve => setImmediate(resolve))

  const request = port.sent.find(message => message.request?.operation === 'record.submit')?.request
  assert.ok(request)
  assert.equal(request.operation, 'record.submit')
  assert.deepEqual(request.payload, {
    sessionId: 'space-session-primary',
    values: { document: [{ file_hash: 'uploaded-file' }] },
  })

  port.emit({
    response: {
      ok: true,
      protocol: PROTOCOL_VERSION,
      requestId: request.requestId,
      result: { ok: true, snapshot: { ...response.result.snapshot, revision: 1 } },
    },
    type: 'SPACE_PROTOCOL_RESPONSE',
  })
  assert.equal((await submitting).ok, true)
})

test('routes private RecordForm capabilities through the existing Space port', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, recordContext, { form: 2, record: 1 })
  const opening = simple.records.current()
  const response = primaryRecordResponse(port.sent.at(-1).request.requestId)
  response.result.form = {
    fields: [{
      id: 'field-document',
      isRequired: false,
      name: 'document',
      readOnly: false,
      type: 'document',
    }],
  }
  port.emit({ response, type: 'SPACE_PROTOCOL_RESPONSE' })

  const record = await opening
  const capabilities = getRecordFormBridge(record)?.capabilities
  const decrypt = capabilities.decrypt({ appId: 'app', fieldName: 'secret', recordId: 'record', tableName: 'users' })
  const decryptRequest = port.sent.at(-1)
  assert.equal(decryptRequest.type, 'DECRYPT_REQUEST')
  port.emit({ id: decryptRequest.id, type: 'DECRYPT_RESPONSE', value: 'plain-text' })
  assert.equal(await decrypt, 'plain-text')

  const create = capabilities.createDocumentHandle({
    bytes: new ArrayBuffer(2),
    lifecycle: 'staged',
    mime: 'text/plain',
    name: 'note.txt',
  })
  const createRequest = port.sent.at(-1)
  assert.equal(createRequest.type, 'DOCUMENT_CREATE_HANDLE_REQUEST')
  port.emit({ handle: { file_hash: 'hash' }, id: createRequest.id, type: 'DOCUMENT_CREATE_HANDLE_RESPONSE' })
  assert.deepEqual(await create, { file_hash: 'hash' })

  const navigate = capabilities.navigate('/om/app/users/record')
  assert.deepEqual(port.sent.at(-1), {
    payload: {
      target: 'same-tab',
      url: 'https://acme.simple.lcl/om/app/users/record',
    },
    type: 'NAVIGATE_REQUEST',
  })
  await navigate
})

test('connects a standalone Space for data access when the host does not negotiate record protocol v1', async () => {
  const spaceWindow = new FakeSpaceWindow()
  const port = new FakePort()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: { context: { kind: 'standalone' }, type: 'INIT_RPC' },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })

    const simple = await connection
    assert.deepEqual(simple.context, { kind: 'app' })
    const query = simple.data.query('query Users { users { id } }')

    assert.equal(port.sent[0].type, 'GRAPHQL_REQUEST')
    port.emit({
      data: { users: [] },
      id: port.sent[0].payload.id,
      type: 'GRAPHQL_RESPONSE',
    })

    assert.deepEqual(await query, { users: [] })

    await assert.rejects(
      () => simple.records.current(),
      error => error instanceof SpaceProtocolError
        && error.code === 'unavailable'
        && error.message === 'The current record is available only when this Space is configured as a record view.',
    )
  }
  finally {
    restoreWindow()
  }
})

for (const context of [recordContext, { kind: 'app' }, { kind: 'standalone' }]) {
  const expectedContext = context.kind === 'standalone' ? { ...context, kind: 'app' } : context
  test(`exposes the signed-in user and tenant from ${context.kind} initialization context`, async () => {
    const hostContext = { ...context, tenant: { host: 'acme.example.com', id: 'TEN000001', name: 'Acme' }, user: { id: 'USR000042' } }
    const simple = await connectWithHost(new FakePort(), hostContext)

    assert.deepEqual(simple.context, { ...expectedContext, tenant: hostContext.tenant, user: hostContext.user })
    assert.equal(simple.context.user?.id, 'USR000042')
    assert.equal(simple.context.tenant?.name, 'Acme')
  })

  test(`leaves the user and tenant absent from older ${context.kind} initialization context`, async () => {
    const simple = await connectWithHost(new FakePort(), context)

    assert.deepEqual(simple.context, expectedContext)
    assert.equal(Object.hasOwn(simple.context, 'user'), false)
    assert.equal(Object.hasOwn(simple.context, 'tenant'), false)
  })

  test(`rejects a malformed user or tenant in ${context.kind} initialization context`, async () => {
    const malformed = [
      ...[null, true, 42, 'USR000042', [], { id: '' }, { id: ' \t\n' }, { id: 42 }].map(user => ({ ...context, user })),
      ...[null, 'Acme', [], {}, { name: '' }, { id: 42, name: 'Acme' }, { host: ' ', name: 'Acme' }].map(tenant => ({ ...context, tenant })),
    ]
    for (const hostContext of malformed) {
      await assert.rejects(
        () => connectWithHost(new FakePort(), hostContext),
        error => error instanceof SpaceProtocolError
          && error.code === 'invalid_response'
          && error.message === 'The Space host did not provide valid context.',
      )
    }
  })
}

test('rejects a host handshake that does not explicitly provide Space context', async () => {
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: { protocols: { record: 1 }, type: 'INIT_RPC' },
      origin: 'https://acme.simple.lcl',
      ports: [new FakePort()],
    })

    await assert.rejects(
      () => connection,
      error => error instanceof SpaceProtocolError
        && error.code === 'invalid_response'
        && error.message === 'The Space host did not provide valid context.',
    )
  }
  finally {
    restoreWindow()
  }
})

test('sends task operations over the MessagePort when the host negotiates the task protocol', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, { kind: 'standalone' }, { task: 1 })

  const created = simple.tasks.create({ input: { packet: 'DOC000001' }, taskTypeId: 'TTY000003', title: 'Review' })

  assert.deepEqual(port.sent, [{
    request: {
      operation: 'task.create',
      payload: { input: { packet: 'DOC000001' }, taskTypeId: 'TTY000003', title: 'Review' },
      protocol: 1,
      requestId: port.sent[0].request.requestId,
    },
    type: 'SPACE_PROTOCOL_REQUEST',
  }])

  port.emit({
    response: {
      ok: true,
      protocol: PROTOCOL_VERSION,
      requestId: port.sent[0].request.requestId,
      result: { task: { id: 'TASK000042', revision: 0, status: 'queued' } },
    },
    type: 'SPACE_PROTOCOL_RESPONSE',
  })

  assert.deepEqual(await created, { task: { id: 'TASK000042', revision: 0, status: 'queued' } })
  await assert.rejects(() => simple.records.current(), error => error instanceof SpaceProtocolError && error.code === 'unavailable')
})

// A refused create exactly as the host posts it, from the platform's
// end-to-end channel test; only its requestId is replaced below.
const refusedCreateResponse = '{"type":"SPACE_PROTOCOL_RESPONSE","response":{"ok":false,"protocol":1,"requestId":"request-1","error":{"code":"task_rejected","message":"The task input is invalid.","details":{"code":"TASK_INPUT_INVALID","category":"validation","message":"The task input is invalid.","pointers":["/input","/input/amount","/input/note"],"details":{"errors":[{"code":"required","instance_pointer":"","schema_pointer":""},{"code":"type","instance_pointer":"/amount","schema_pointer":"/properties/amount"},{"code":"boolean_schema","instance_pointer":"/note","schema_pointer":"/additionalProperties"}],"truncated":false}}}}}'

test('delivers a refused task create over a real MessagePort with its details unchanged', { timeout: 5000 }, async () => {
  const { port1: spacePort, port2: hostPort } = new MessageChannel()
  hostPort.onmessage = ({ data }) => {
    const message = JSON.parse(refusedCreateResponse)
    message.response.requestId = data.request.requestId
    hostPort.postMessage(message)
  }

  try {
    const simple = await connectWithHost(spacePort, { kind: 'standalone' }, { task: 1 })
    const error = await simple.tasks.create({
      input: { amount: 'seven hundred', note: 'a synthetic note' },
      taskTypeId: 'TTY000003',
      title: 'Open the job',
    }).catch(caught => caught)

    const { error: sent } = JSON.parse(refusedCreateResponse).response
    assert.ok(error instanceof SpaceProtocolError)
    assert.equal(error.code, 'task_rejected')
    assert.equal(error.message, 'The task input is invalid.')
    assert.deepEqual(error.details, sent.details)
  }
  finally {
    spacePort.close()
    hostPort.close()
  }
})

test('keeps tasks and actions unavailable, and sends nothing, when the host negotiates only the record protocol', { timeout: 5000 }, async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, recordContext, { record: 1 })

  await assert.rejects(
    () => simple.tasks.reply({ content: 'Done.', taskId: 'TASK000042' }),
    error => error instanceof SpaceProtocolError && error.code === 'unavailable',
  )
  await assert.rejects(
    () => simple.actions.run('document-attach', {}),
    error => error instanceof SpaceProtocolError && error.code === 'unavailable',
  )
  assert.deepEqual(port.sent, [])
})

test('runs an action over the MessagePort when the host negotiates the action protocol', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, { kind: 'standalone' }, { action: 1 })

  const ran = simple.actions.run('document-attach', { document_id: 'DOC000001' }, { timeoutMs: 120_000 })

  assert.deepEqual(port.sent, [{
    request: {
      operation: 'action.run',
      payload: { action: 'document-attach', input: { document_id: 'DOC000001' }, timeoutMs: 120_000 },
      protocol: 1,
      requestId: port.sent[0].request.requestId,
    },
    type: 'SPACE_PROTOCOL_REQUEST',
  }])
  assert.deepEqual(port.transfers[0], [])

  port.emit({
    response: {
      ok: true,
      protocol: PROTOCOL_VERSION,
      requestId: port.sent[0].request.requestId,
      result: { data: { document_id: 'DOC000001', status: 'attached' } },
    },
    type: 'SPACE_PROTOCOL_RESPONSE',
  })

  assert.deepEqual(await ran, { data: { document_id: 'DOC000001', status: 'attached' } })
  await assert.rejects(() => simple.tasks.reply({ content: 'Done.', taskId: 'TASK000042' }), error => error instanceof SpaceProtocolError && error.code === 'unavailable')
})

// A failed action as the host posts it: the logic endpoint's status and its
// parsed body, carrying the action's error envelope. Only the requestId is
// replaced below.
const failedActionResponse = '{"type":"SPACE_PROTOCOL_RESPONSE","response":{"ok":false,"protocol":1,"requestId":"request-1","error":{"code":"action_failed","message":"The action failed.","details":{"status":422,"body":{"error":{"version":1,"code":"DOCUMENT_NOT_FOUND","category":"validation","message":"The document does not exist.","retryable":false,"pointers":["/document_id"],"details":null,"hint":"Choose a document that is still in the job.","repair":null,"execution_id":"EXE000001"}}}}}}'

test('ends an action with timeout when the host has closed its port', { timeout: 5000 }, async (t) => {
  const { port1: spacePort, port2: hostPort } = new MessageChannel()

  try {
    const simple = await connectWithHost(spacePort, { kind: 'standalone' }, { action: 1 })
    // The host tore its end down, as it does when its Space view rebuilds the
    // connection, so the request below is posted into a port nobody reads.
    hostPort.close()
    t.mock.timers.enable({ apis: ['setTimeout'] })

    const ran = simple.actions.run('document-attach', { document_id: 'DOC000001' }, { timeoutMs: 1000 })
    t.mock.timers.tick(6000)

    await assert.rejects(ran, error => error instanceof SpaceProtocolError && error.code === 'timeout')
  }
  finally {
    spacePort.close()
    hostPort.close()
  }
})

test('delivers a failed action over a real MessagePort with its status and body unchanged', { timeout: 5000 }, async () => {
  const { port1: spacePort, port2: hostPort } = new MessageChannel()
  hostPort.onmessage = ({ data }) => {
    const message = JSON.parse(failedActionResponse)
    message.response.requestId = data.request.requestId
    hostPort.postMessage(message)
  }

  try {
    const simple = await connectWithHost(spacePort, { kind: 'standalone' }, { action: 1 })
    const error = await simple.actions.run('document-attach', { document_id: 'DOC000009' }).catch(caught => caught)

    const { error: sent } = JSON.parse(failedActionResponse).response
    assert.ok(error instanceof SpaceProtocolError)
    assert.equal(error.code, 'action_failed')
    assert.equal(error.message, 'The action failed.')
    assert.deepEqual(error.details, sent.details)
  }
  finally {
    spacePort.close()
    hostPort.close()
  }
})

test('routes tab registration, selection, and selected events over a real MessageChannel', { timeout: 5000 }, async () => {
  const { port1: spacePort, port2: hostPort } = new MessageChannel()
  const events = []
  const hostReceived = []

  hostPort.onmessage = ({ data }) => {
    hostReceived.push(data)
    if (data.type === 'SPACE_PROTOCOL_REQUEST') {
      if (data.request.operation === 'ui.tabs.set') {
        hostPort.postMessage({
          response: {
            ok: true,
            protocol: PROTOCOL_VERSION,
            requestId: data.request.requestId,
            result: { selectedTabId: 'tab-1' },
          },
          type: 'SPACE_PROTOCOL_RESPONSE',
        })
      }
      else if (data.request.operation === 'ui.tabs.select') {
        hostPort.postMessage({
          response: {
            ok: true,
            protocol: PROTOCOL_VERSION,
            requestId: data.request.requestId,
            result: { selectedTabId: data.request.payload.tabId },
          },
          type: 'SPACE_PROTOCOL_RESPONSE',
        })
      }
    }
  }

  try {
    const simple = await connectWithHost(spacePort, recordContext, { record: 1, tabs: 1 })

    const { selectedTabId } = await simple.ui.tabs.set({
      onChange: tabId => events.push(tabId),
      tabs: [
        { id: 'tab-1', title: 'Tab 1' },
        { id: 'tab-2', title: 'Tab 2' },
      ],
    })

    const registrationRequestId = hostReceived[0].request.requestId
    assert.equal(selectedTabId, 'tab-1')
    assert.deepEqual(hostReceived[0], {
      request: {
        operation: 'ui.tabs.set',
        payload: {
          tabs: [
            { default: true, id: 'tab-1', title: 'Tab 1' },
            { id: 'tab-2', title: 'Tab 2' },
          ],
        },
        protocol: 1,
        requestId: registrationRequestId,
      },
      type: 'SPACE_PROTOCOL_REQUEST',
    })

    // Host emits canonical tab selected event correlated to registrationRequestId
    hostPort.postMessage({
      registrationRequestId,
      selectedTabId: 'tab-2',
      type: 'SPACE_UI_TABS_SELECTION_CHANGED',
    })
    await new Promise(resolve => setImmediate(resolve))

    assert.deepEqual(events, ['tab-2'])

    // Programmatic select over MessagePort includes registrationRequestId and updates onChange
    await simple.ui.tabs.select('tab-1')
    assert.equal(hostReceived.length, 2)
    assert.deepEqual(hostReceived[1], {
      request: {
        operation: 'ui.tabs.select',
        payload: {
          registrationRequestId,
          tabId: 'tab-1',
        },
        protocol: 1,
        requestId: hostReceived[1].request.requestId,
      },
      type: 'SPACE_PROTOCOL_REQUEST',
    })
    assert.deepEqual(events, ['tab-2', 'tab-1'])

    // Subsequent host event for the same tab does not duplicate callback
    hostPort.postMessage({
      registrationRequestId,
      selectedTabId: 'tab-1',
      type: 'SPACE_UI_TABS_SELECTION_CHANGED',
    })
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(events, ['tab-2', 'tab-1'])
  }
  finally {
    spacePort.close()
    hostPort.close()
  }
})

test('ends a tab request with timeout when the host has closed its port', { timeout: 5000 }, async (t) => {
  const { port1: spacePort, port2: hostPort } = new MessageChannel()

  try {
    const simple = await connectWithHost(spacePort, recordContext, { record: 1, tabs: 1 })
    hostPort.close()
    t.mock.timers.enable({ apis: ['setTimeout'] })

    const setPromise = simple.ui.tabs.set({
      onChange: () => {},
      tabs: [{ id: 'tab-1', title: 'Tab 1' }],
    })
    t.mock.timers.tick(DEFAULT_TABS_TIMEOUT_MS)

    await assert.rejects(setPromise, error => error instanceof SpaceProtocolError && error.code === 'timeout')
  }
  finally {
    spacePort.close()
    hostPort.close()
  }
})

test('applies initial theme snapshot to document CSS custom properties when theme protocol is negotiated', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { theme: 1 },
        theme: {
          mode: 'light',
          tokens: {
            '--simple-color-canvas': '#ffffff',
            '--simple-color-text-primary': '#0f172a',
          },
          version: 1,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    const simple = await connection
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '#ffffff')
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-text-primary'), '#0f172a')
    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), false)
    assert.equal('theme' in simple, false)
    assert.equal('ui' in simple && 'theme' in simple.ui, false)
  }
  finally {
    restoreWindow()
  }
})

test('fully replaces applied theme tokens when THEME_CHANGED arrives over MessagePort', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { theme: 1 },
        theme: {
          mode: 'light',
          tokens: {
            '--simple-color-canvas': '#ffffff',
            '--simple-color-surface': '#f8fafc',
          },
          version: 1,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    await connection

    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '#ffffff')
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-surface'), '#f8fafc')

    port.emit({
      theme: {
        mode: 'light',
        tokens: {
          '--simple-color-canvas': '#f1f5f9',
        },
        version: 1,
      },
      type: 'THEME_CHANGED',
    })

    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '#f1f5f9')
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-surface'), '')
    assert.equal('--simple-color-surface' in spaceWindow.document.documentElement.style, false)
  }
  finally {
    restoreWindow()
  }
})

test('toggles dark class on documentElement based on theme snapshot mode and live updates', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { theme: 1 },
        theme: {
          mode: 'dark',
          tokens: {
            '--simple-color-canvas': '#111827',
          },
          version: 1,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    await connection

    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), true)

    port.emit({
      theme: {
        mode: 'light',
        tokens: {
          '--simple-color-canvas': '#ffffff',
        },
        version: 1,
      },
      type: 'THEME_CHANGED',
    })

    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), false)

    port.emit({
      theme: {
        mode: 'dark',
        tokens: {
          '--simple-color-canvas': '#000000',
        },
        version: 1,
      },
      type: 'THEME_CHANGED',
    })

    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), true)
  }
  finally {
    restoreWindow()
  }
})

test('isolates malformed or unknown theme data so connect succeeds and invalid updates are ignored', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { theme: 1 },
        theme: {
          mode: 'dark',
          tokens: {
            '--not-simple': '#ff0000',
            '--simple-invalid-val': 12345,
            '--simple-valid': '#00ff00',
            'color': 'blue',
          },
          version: 1,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    const simple = await connection
    assert.ok(simple)
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-valid'), '#00ff00')
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--not-simple'), '')
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('color'), '')
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-invalid-val'), '')
    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), true)

    // Malformed live THEME_CHANGED with unsupported version is ignored
    port.emit({
      theme: {
        mode: 'light',
        tokens: { '--simple-valid': '#ffffff' },
        version: 2,
      },
      type: 'THEME_CHANGED',
    })
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-valid'), '#00ff00')
    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), true)

    // Malformed live THEME_CHANGED with null theme is ignored
    port.emit({
      theme: null,
      type: 'THEME_CHANGED',
    })
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-valid'), '#00ff00')
    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), true)

    // Malformed live THEME_CHANGED with invalid mode is ignored
    port.emit({
      theme: {
        mode: 'sepia',
        tokens: { '--simple-valid': '#ffffff' },
        version: 1,
      },
      type: 'THEME_CHANGED',
    })
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-valid'), '#00ff00')
    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), true)
  }
  finally {
    restoreWindow()
  }
})

test('connect succeeds without applying theme when initial theme has unknown version or non-object shape', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { theme: 1 },
        theme: {
          mode: 'dark',
          tokens: { '--simple-color': '#000000' },
          version: 999,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    const simple = await connection
    assert.ok(simple)
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color'), '')
    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), false)
  }
  finally {
    restoreWindow()
  }
})

test('does not apply theme or process live updates when theme capability was not negotiated', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { record: 1 },
        theme: {
          mode: 'dark',
          tokens: {
            '--simple-color-canvas': '#000000',
          },
          version: 1,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    const simple = await connection
    assert.ok(simple)
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '')
    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), false)

    port.emit({
      theme: {
        mode: 'dark',
        tokens: {
          '--simple-color-canvas': '#111827',
        },
        version: 1,
      },
      type: 'THEME_CHANGED',
    })
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '')
    assert.equal(spaceWindow.document.documentElement.classList.contains('dark'), false)
  }
  finally {
    restoreWindow()
  }
})

test('inserts Google font stylesheet link before connect resolves when theme includes valid font metadata', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { theme: 1 },
        theme: {
          fonts: {
            sans: {
              family: 'Inter',
              provider: 'google',
              weights: [400, 700],
            },
          },
          mode: 'light',
          tokens: {
            '--simple-color-canvas': '#ffffff',
          },
          version: 1,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    await connection

    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '#ffffff')
    assert.equal(spaceWindow.document.head.children.length, 1)
    const link = spaceWindow.document.head.children[0]
    assert.equal(link.rel, 'stylesheet')
    assert.equal(link.href, 'https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap')
    assert.equal(link.getAttribute('data-simple-font'), 'google')
  }
  finally {
    restoreWindow()
  }
})

test('supports both sans and mono Google fonts and builds multi-family CSS2 URL', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { theme: 1 },
        theme: {
          fonts: {
            mono: {
              family: 'Roboto Mono',
              provider: 'google',
              weights: [400],
            },
            sans: {
              family: 'Open Sans',
              provider: 'google',
              weights: [300, 600],
            },
          },
          mode: 'light',
          tokens: {},
          version: 1,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    await connection

    assert.equal(spaceWindow.document.head.children.length, 1)
    const link = spaceWindow.document.head.children[0]
    assert.equal(link.rel, 'stylesheet')
    assert.equal(link.href, 'https://fonts.googleapis.com/css2?family=Open+Sans:wght@300;600&family=Roboto+Mono:wght@400&display=swap')
  }
  finally {
    restoreWindow()
  }
})

test('updates existing stable stylesheet link in place on live family and weight changes', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { theme: 1 },
        theme: {
          fonts: {
            sans: {
              family: 'Inter',
              provider: 'google',
              weights: [400],
            },
          },
          mode: 'light',
          tokens: {},
          version: 1,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    await connection

    assert.equal(spaceWindow.document.head.children.length, 1)
    const initialLink = spaceWindow.document.head.children[0]
    assert.equal(initialLink.href, 'https://fonts.googleapis.com/css2?family=Inter:wght@400&display=swap')

    port.emit({
      theme: {
        fonts: {
          sans: {
            family: 'Plus Jakarta Sans',
            provider: 'google',
            weights: [500, 700],
          },
        },
        mode: 'light',
        tokens: {},
        version: 1,
      },
      type: 'THEME_CHANGED',
    })

    assert.equal(spaceWindow.document.head.children.length, 1)
    assert.equal(spaceWindow.document.head.children[0], initialLink)
    assert.equal(initialLink.href, 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;700&display=swap')
  }
  finally {
    restoreWindow()
  }
})

test('removes stylesheet link when font metadata disappears on reset, and recreates on subsequent update', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { theme: 1 },
        theme: {
          fonts: {
            sans: {
              family: 'Inter',
              provider: 'google',
              weights: [400],
            },
          },
          mode: 'light',
          tokens: {},
          version: 1,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    await connection

    assert.equal(spaceWindow.document.head.children.length, 1)

    // Reset without fonts field removes link
    port.emit({
      theme: {
        mode: 'light',
        tokens: {},
        version: 1,
      },
      type: 'THEME_CHANGED',
    })

    assert.equal(spaceWindow.document.head.children.length, 0)

    // Re-adding font metadata inserts new link
    port.emit({
      theme: {
        fonts: {
          mono: {
            family: 'Fira Code',
            provider: 'google',
            weights: [400],
          },
        },
        mode: 'dark',
        tokens: {},
        version: 1,
      },
      type: 'THEME_CHANGED',
    })

    assert.equal(spaceWindow.document.head.children.length, 1)
    assert.equal(spaceWindow.document.head.children[0].href, 'https://fonts.googleapis.com/css2?family=Fira+Code:wght@400&display=swap')
  }
  finally {
    restoreWindow()
  }
})

test('rejects malicious provider, family, weight, and URL metadata while preserving valid colors and tokens', async () => {
  const port = new FakePort()
  const spaceWindow = new FakeSpaceWindow()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: { kind: 'standalone' },
        protocols: { theme: 1 },
        theme: {
          fonts: {
            maliciousUrl: 'https://evil.com/font.css',
            mono: {
              family: 'CustomFont',
              provider: 'evil-cdn',
              weights: [400],
            },
            sans: {
              family: 'Inter; @import url("https://evil.com/hack.css")',
              provider: 'google',
              weights: [400],
            },
          },
          mode: 'light',
          tokens: {
            '--simple-color-canvas': '#ffffff',
          },
          version: 1,
        },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })
    const client = await connection
    assert.ok(client)

    // Colors and tokens applied successfully
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '#ffffff')
    // No malicious font stylesheet link inserted
    assert.equal(spaceWindow.document.head.children.length, 0)

    // Rejection of malicious URL property on descriptor
    port.emit({
      theme: {
        fonts: {
          sans: {
            family: 'Inter',
            provider: 'google',
            url: 'https://evil.com/override.css',
            weights: [400],
          },
        },
        mode: 'light',
        tokens: { '--simple-color-canvas': '#f8fafc' },
        version: 1,
      },
      type: 'THEME_CHANGED',
    })
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '#f8fafc')
    assert.equal(spaceWindow.document.head.children.length, 0)

    // Rejection of invalid weights
    for (const badWeights of [[], [0], [1000], [450], [400, 400], ['400'], [Number.NaN], [Infinity]]) {
      port.emit({
        theme: {
          fonts: {
            sans: {
              family: 'Inter',
              provider: 'google',
              weights: badWeights,
            },
          },
          mode: 'light',
          tokens: { '--simple-color-canvas': '#111111' },
          version: 1,
        },
        type: 'THEME_CHANGED',
      })
      assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '#111111')
      assert.equal(spaceWindow.document.head.children.length, 0)
    }

    // Rejection of invalid family names
    for (const badFamily of ['', '   ', ' Inter', 'Inter ', '-Inter', 'Inter-', 'Inter--Mono', 'Inter  Mono', 'Inter<script>', 'a'.repeat(101)]) {
      port.emit({
        theme: {
          fonts: {
            sans: {
              family: badFamily,
              provider: 'google',
              weights: [400],
            },
          },
          mode: 'light',
          tokens: { '--simple-color-canvas': '#222222' },
          version: 1,
        },
        type: 'THEME_CHANGED',
      })
      assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '#222222')
      assert.equal(spaceWindow.document.head.children.length, 0)
    }

    // Rejection of fonts as string URL
    port.emit({
      theme: {
        fonts: 'https://evil.com/font.css',
        mode: 'light',
        tokens: { '--simple-color-canvas': '#333333' },
        version: 1,
      },
      type: 'THEME_CHANGED',
    })
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '#333333')
    assert.equal(spaceWindow.document.head.children.length, 0)

    // Valid sans alongside invalid mono still accepts valid sans
    port.emit({
      theme: {
        fonts: {
          mono: {
            family: 'Evil<Script>',
            provider: 'google',
            weights: [400],
          },
          sans: {
            family: 'Inter',
            provider: 'google',
            weights: [400],
          },
        },
        mode: 'light',
        tokens: { '--simple-color-canvas': '#444444' },
        version: 1,
      },
      type: 'THEME_CHANGED',
    })
    assert.equal(spaceWindow.document.documentElement.style.getPropertyValue('--simple-color-canvas'), '#444444')
    assert.equal(spaceWindow.document.head.children.length, 1)
    assert.equal(spaceWindow.document.head.children[0].href, 'https://fonts.googleapis.com/css2?family=Inter:wght@400&display=swap')
  }
  finally {
    restoreWindow()
  }
})

test('attaches a non-enumerable private UI bridge to created SimpleClient', async () => {
  const port = new FakePort()
  const runtime = { url: 'https://cdn.simple.lcl/runtime.js', version: '2.0.0' }
  const client = await connectWithHost(port, { kind: 'standalone' }, {}, runtime)

  const uiSymbol = Symbol.for('@simpleplatform/sdk/space/managed-ui/v1')
  const bridge = client[uiSymbol]

  assert.ok(bridge, 'client must have the private UI bridge attached')
  assert.equal(typeof bridge.graphql, 'function')
  assert.deepEqual(bridge.runtime, runtime)
  assert.equal(Object.isFrozen(bridge), true)
  assert.equal(Object.isFrozen(bridge.runtime), true)

  const descriptor = Object.getOwnPropertyDescriptor(client, uiSymbol)
  assert.equal(descriptor?.enumerable, false)
  assert.equal(descriptor?.configurable, false)
  assert.equal(descriptor?.writable, false)
  assert.equal(Object.keys(client).includes(uiSymbol.toString()), false)

  const publicKeys = Object.keys(client).sort()
  assert.deepEqual(publicKeys, [
    'actions',
    'capabilities',
    'context',
    'data',
    'documents',
    'navigation',
    'records',
    'tasks',
    'ui',
  ])
  assert.equal(typeof client.records.current, 'function')
  assert.equal(typeof client.records.open, 'function')
  assert.deepEqual(Object.keys(client.records).sort(), ['current', 'open'])

  const queryPromise = bridge.graphql('query { me { id } }', { flag: true })
  assert.equal(port.sent.length, 1)
  assert.equal(port.sent[0].type, 'GRAPHQL_REQUEST')
  assert.equal(port.sent[0].payload.query, 'query { me { id } }')
  assert.deepEqual(port.sent[0].payload.variables, { flag: true })

  port.emit({
    data: { me: { id: 'user-1' } },
    id: port.sent[0].payload.id,
    type: 'GRAPHQL_RESPONSE',
  })
  const queryResult = await queryPromise
  assert.deepEqual(queryResult, { me: { id: 'user-1' } })
})

test('attaches a private UI bridge without runtime when host omits runtime descriptor', async () => {
  const port = new FakePort()
  const client = await connectWithHost(port, { kind: 'standalone' }, {})
  const uiSymbol = Symbol.for('@simpleplatform/sdk/space/managed-ui/v1')
  const bridge = client[uiSymbol]

  assert.ok(bridge, 'client must have the private UI bridge attached')
  assert.equal(bridge.runtime, undefined)
  assert.equal(typeof bridge.graphql, 'function')
})

async function waitForPortMessage(port, predicate) {
  for (let turn = 0; turn < 30; turn++) {
    const message = port.sent.find(predicate)
    if (message)
      return message
    await new Promise(resolve => setImmediate(resolve))
  }
  assert.fail('Expected a MessagePort response.')
}

let formRequestId = 0
function requestHostForm(port, sessionId, operation, values) {
  const id = `form-request-${++formRequestId}`
  port.emit({ id, operation, sessionId, type: 'SPACE_RECORD_FORM_REQUEST', ...(values === undefined ? {} : { values }) })
  return waitForPortMessage(port, message => message.type === 'SPACE_RECORD_FORM_RESULT' && message.id === id)
}

async function openLifecycleRecord(port) {
  const client = await connectWithHost(port, recordContext, { form: 3, record: 1 })
  const opening = client.records.current()
  const response = primaryRecordResponse(port.sent.at(-1).request.requestId)
  response.result.form = { fields: [] }
  port.emit({ response, type: 'SPACE_PROTOCOL_RESPONSE' })
  return await opening
}

test('host form lifecycle aggregates drafts, prepares file values, and discards without submitting', async () => {
  const port = new FakePort()
  const record = await openLifecycleRecord(port)
  const bridge = getRecordFormBridge(record)
  let firstDirty = true
  let secondDirty = false
  const stopFirst = bridge.registerDraftState(() => firstDirty)
  const stopSecond = bridge.registerDraftState(() => secondDirty)
  assert.deepEqual(port.sent.at(-1), { dirty: true, sessionId: record.id, type: 'SPACE_RECORD_FORM_DRAFT' })
  const before = port.sent.length
  assert.deepEqual(await requestHostForm(port, record.id, 'check'), {
    busy: false,
    dirty: true,
    id: `form-request-${formRequestId}`,
    ok: true,
    sessionId: record.id,
    type: 'SPACE_RECORD_FORM_RESULT',
  })
  assert.equal(port.sent.slice(before).some(message => message.request), false, 'Checking must not upload or update')

  firstDirty = false
  secondDirty = true
  bridge.onDraftChange()
  assert.equal(port.sent.at(-1).dirty, true)
  stopFirst()
  assert.equal(port.sent.at(-1).dirty, true, 'One unmounted form cannot clear another form draft')
  bridge.registerSubmitPreparation(async () => ({ attachment: [{ file_hash: 'prepared-file' }] }))
  const preparing = requestHostForm(port, record.id, 'prepare')
  const update = (await waitForPortMessage(port, message => message.request?.operation === 'record.update')).request
  assert.deepEqual(update.payload.values, { attachment: [{ file_hash: 'prepared-file' }] })
  assert.equal((await requestHostForm(port, record.id, 'check')).busy, true)
  assert.equal((await requestHostForm(port, record.id, 'discard', {})).ok, false)
  await assert.rejects(record.submit(), /still being prepared/)
  port.emit({
    response: { ok: true, protocol: 1, requestId: update.requestId, result: { ok: true, snapshot: { ...record.snapshot(), revision: 1 } } },
    type: 'SPACE_PROTOCOL_RESPONSE',
  })
  const prepared = await preparing
  assert.equal(prepared.ok, true)
  assert.deepEqual({ busy: prepared.busy, dirty: prepared.dirty }, { busy: false, dirty: true })
  assert.equal(port.sent.some(message => message.request?.operation === 'record.submit'), false)

  let discardedValues
  bridge.registerDiscard(async (values) => {
    discardedValues = values
    secondDirty = false
  })
  const updatesBeforeDiscard = port.sent.filter(message => message.request?.operation === 'record.update').length
  const discarded = await requestHostForm(port, record.id, 'discard', { status: 'draft' })
  assert.equal(discarded.ok, true)
  assert.deepEqual({ busy: discarded.busy, dirty: discarded.dirty }, { busy: false, dirty: false })
  assert.deepEqual(discardedValues, { status: 'draft' })
  assert.equal(port.sent.filter(message => message.request?.operation === 'record.update').length, updatesBeforeDiscard)
  assert.equal((await requestHostForm(port, record.id, 'check')).dirty, false)
  stopSecond()
})

test('host form requests fail closed for unknown sessions, bad operations, and failed preparation', async () => {
  const port = new FakePort()
  const record = await openLifecycleRecord(port)
  const bridge = getRecordFormBridge(record)
  for (const [sessionId, operation, values, error] of [
    ['unknown-session', 'check', undefined, /unavailable/],
    [record.id, 'unsupported', undefined, /unsupported/],
    [record.id, 'discard', [], /original record values/],
  ]) {
    const result = await requestHostForm(port, sessionId, operation, values)
    assert.equal(result.ok, false)
    assert.equal(result.sessionId, sessionId)
    assert.match(result.error, error)
  }
  const stopPreparation = bridge.registerSubmitPreparation(async () => {
    throw new Error('Upload failed')
  })
  const failed = await requestHostForm(port, record.id, 'prepare')
  assert.equal(failed.ok, false)
  assert.match(failed.error, /Upload failed/)
  assert.equal((await requestHostForm(port, record.id, 'check')).busy, false)
  stopPreparation()
  assert.equal((await requestHostForm(port, record.id, 'prepare')).ok, true)
})

test('SDK submit keeps host form busy during preparation and clears it after failure or completion', async () => {
  const port = new FakePort()
  const record = await openLifecycleRecord(port)
  const bridge = getRecordFormBridge(record)
  let rejectPreparation
  const stopPreparation = bridge.registerSubmitPreparation(() => new Promise((_resolve, reject) => {
    rejectPreparation = reject
  }))
  const failedSubmit = record.submit()
  const failedSubmitAssertion = assert.rejects(failedSubmit, /Upload failed/)
  assert.equal((await requestHostForm(port, record.id, 'check')).busy, true)
  assert.equal((await requestHostForm(port, record.id, 'discard', {})).ok, false)
  rejectPreparation(new Error('Upload failed'))
  await failedSubmitAssertion
  assert.equal((await requestHostForm(port, record.id, 'check')).busy, false)
  stopPreparation()

  const submitting = record.submit()
  const request = (await waitForPortMessage(port, message => message.request?.operation === 'record.submit')).request
  assert.equal((await requestHostForm(port, record.id, 'check')).busy, true)
  port.emit({
    response: { ok: true, protocol: 1, requestId: request.requestId, result: { ok: true, snapshot: record.snapshot() } },
    type: 'SPACE_PROTOCOL_RESPONSE',
  })
  assert.equal((await submitting).ok, true)
  assert.equal((await requestHostForm(port, record.id, 'check')).busy, false)
})

test('negotiates host UI for standalone Spaces without requiring a route record and defaults appId', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, { applicationId: 'acme.crm', kind: 'standalone' }, { hostUi: 1 })
  const opened = simple.ui.panel.open({ kind: 'space', space: 'solar-walkthrough' })
  assert.equal(port.sent.length, 1)
  const { request } = port.sent[0]
  assert.equal(request.operation, 'ui.panel.open')
  assert.deepEqual(request.payload, { kind: 'space', space: 'solar-walkthrough' })
  port.emit({ response: { ok: true, protocol: 1, requestId: request.requestId, result: { closed: true, id: 'panel-1' } }, type: 'SPACE_PROTOCOL_RESPONSE' })
  assert.deepEqual(await opened, { closed: true, id: 'panel-1' })

  const createdPromise = simple.ui.createRecord.open({ tableName: 'ticket' })
  assert.equal(port.sent.length, 2)
  const createRequest = port.sent[1].request
  assert.equal(createRequest.operation, 'ui.createRecord.open')
  assert.deepEqual(createRequest.payload, { appId: 'acme.crm', tableName: 'ticket' })
  const createdRecord = { appId: 'acme.crm', kind: 'record', recordId: 'REC000001', tableName: 'ticket' }
  port.emit({ response: { ok: true, protocol: 1, requestId: createRequest.requestId, result: createdRecord }, type: 'SPACE_PROTOCOL_RESPONSE' })
  assert.deepEqual(await createdPromise, createdRecord)

  const confirmPromise = simple.ui.confirm.open({ confirmLabel: 'Archive', title: 'Archive ticket?', variant: 'destructive' })
  assert.equal(port.sent.length, 3)
  const confirmRequest = port.sent[2].request
  assert.equal(confirmRequest.operation, 'ui.confirm.open')
  assert.deepEqual(confirmRequest.payload, { confirmLabel: 'Archive', title: 'Archive ticket?', variant: 'destructive' })
  port.emit({ response: { ok: true, protocol: 1, requestId: confirmRequest.requestId, result: true }, type: 'SPACE_PROTOCOL_RESPONSE' })
  assert.equal(await confirmPromise, true)
})

test('keeps host UI unavailable when the host did not negotiate it', async () => {
  const port = new FakePort()
  const simple = await connectWithHost(port, { kind: 'standalone' }, {})
  await assert.rejects(() => simple.ui.createRecord.open({ appId: 'app', tableName: 'table' }), error => error instanceof SpaceProtocolError && error.code === 'unavailable')
  assert.equal(port.sent.length, 0)
})

const isError = code => error => error instanceof SpaceProtocolError && error.code === code
const reference = { appId: 'dev.simple.ui_fixtures', recordId: 'FXT000001', tableName: 'ui_fixture_record' }

function setup(result) {
  const requests = []
  const transport = { request: async (request) => {
    requests.push(request)
    return { ok: true, protocol: PROTOCOL_VERSION, requestId: request.requestId, result: typeof result === 'function' ? result(request) : result }
  } }
  return { requests, simple: createSimpleClient({ hostUiTransport: transport, nextRequestId: () => `request-${requests.length + 1}` }) }
}

test('create-record form forwards defaults and returns the saved reference or cancellation', async () => {
  const saved = setup(reference)
  const options = { appId: reference.appId, defaults: { enabled: false, metadata: { source: 'fixture' }, name: 'New item' }, tableName: reference.tableName }
  assert.deepEqual(await saved.simple.ui.createRecord.open(options), reference)
  assert.deepEqual(saved.requests, [{ operation: 'ui.createRecord.open', payload: options, protocol: 1, requestId: 'request-1' }])
  const cancelled = setup(null)
  assert.equal(await cancelled.simple.ui.createRecord.open({ appId: reference.appId, tableName: reference.tableName }), null)
})

test('record and app-owned Space panels forward content and support closing by returned id or omitting id', async () => {
  const { requests, simple } = setup(request => request.operation === 'ui.panel.close' ? true : { closed: true, id: 'panel-1' })
  const content = { ...reference, kind: 'record' }
  assert.deepEqual(await simple.ui.panel.open(content), { closed: true, id: 'panel-1' })
  assert.deepEqual(await simple.ui.panel.open({ kind: 'space', space: 'solar-walkthrough' }), { closed: true, id: 'panel-1' })
  assert.equal(await simple.ui.panel.close('panel-1'), true)
  assert.equal(await simple.ui.panel.close(), true)
  assert.deepEqual(requests.map(request => [request.operation, request.payload]), [
    ['ui.panel.open', content],
    ['ui.panel.open', { kind: 'space', space: 'solar-walkthrough' }],
    ['ui.panel.close', { id: 'panel-1' }],
    ['ui.panel.close', {}],
  ])
  assert.equal(await setup(false).simple.ui.panel.close('panel-already-closed'), false)
})

test('rejects invalid identifiers, content, and oversized or non-JSON defaults before sending requests', async () => {
  const { requests, simple } = setup(null)
  for (const options of [
    null,
    { appId: '', tableName: 'table' },
    { appId: 'app', tableName: 'table name' },
    { appId: 'a'.repeat(201), tableName: 'table' },
    { appId: 'app', defaults: [], tableName: 'table' },
    { appId: 'app', defaults: { value: () => {} }, tableName: 'table' },
    { appId: 'app', defaults: { value: Number.NaN }, tableName: 'table' },
    { appId: 'app', defaults: { value: 'x'.repeat(65536) }, tableName: 'table' },
  ]) await assert.rejects(() => simple.ui.createRecord.open(options), isError('invalid_request'))
  for (const content of [null, { kind: 'url', url: 'https://example.com' }, { html: '<form />', kind: 'html' }, { ...reference, kind: 'record', recordId: '' }, { kind: 'space', spaceId: 'SPC/1' }])
    await assert.rejects(() => simple.ui.panel.open(content), isError('invalid_request'))
  await assert.rejects(() => simple.ui.panel.close(''), isError('invalid_request'))
  assert.equal(requests.length, 0)
})

test('rejects malformed successful results for all three host operations', async () => {
  for (const result of [undefined, false, {}, { ...reference, recordId: '' }])
    await assert.rejects(() => setup(result).simple.ui.createRecord.open({ appId: reference.appId, tableName: reference.tableName }), isError('invalid_response'))
  for (const result of [undefined, null, {}, { id: '' }, { closed: false, id: 'panel-1' }])
    await assert.rejects(() => setup(result).simple.ui.panel.open({ ...reference, kind: 'record' }), isError('invalid_response'))
  for (const result of [undefined, null, 1, 'true'])
    await assert.rejects(() => setup(result).simple.ui.panel.close('panel-1'), isError('invalid_response'))
})

test('unnegotiated transport fails explicitly, and host authorization errors remain unchanged', async () => {
  const unavailable = createSimpleClient({})
  await assert.rejects(() => unavailable.ui.confirm.open({ title: 'Proceed?' }), isError('unavailable'))
  await assert.rejects(() => unavailable.ui.createRecord.open({ appId: 'app', tableName: 'table' }), isError('unavailable'))
  await assert.rejects(() => unavailable.ui.panel.open({ kind: 'space', space: 'solar-walkthrough' }), isError('unavailable'))
  await assert.rejects(() => unavailable.ui.panel.close('panel-1'), isError('unavailable'))
  const simple = createSimpleClient({ hostUiTransport: { request: async request => ({ error: { code: 'forbidden', message: 'This Space cannot open that content.' }, ok: false, protocol: 1, requestId: request.requestId }) } })
  await assert.rejects(() => simple.ui.panel.open({ kind: 'space', space: 'solar-walkthrough' }), error => isError('forbidden')(error) && error.message === 'This Space cannot open that content.')
})

test('exposes deeply frozen simple.capabilities derived from negotiated INIT_RPC protocols', async () => {
  const full = await connectWithHost(
    new FakePort(),
    recordContext,
    { action: 1, document: 1, form: 3, header: 1, hostUi: 1, params: 1, record: 1, records: 1, tabs: 1, task: 1, toast: 1 },
  )
  assert.equal(Object.isFrozen(full.capabilities), true)
  assert.equal(Object.isFrozen(full.capabilities.ui), true)
  assert.equal(Object.isFrozen(full.capabilities.records), true)
  assert.equal(Object.isFrozen(full.capabilities.navigation), true)
  assert.deepEqual(full.capabilities, {
    actions: true,
    documents: true,
    navigation: { open: true, paramsWrite: true },
    records: { current: true, open: true, primaryForm: true },
    tasks: true,
    toast: true,
    ui: { confirm: true, createRecord: true, headerActions: true, panel: true, tabs: true },
  })

  const embedded = await connectWithHost(
    new FakePort(),
    recordContext,
    { action: 1, form: 2, hostUi: 1, record: 1, records: 1, toast: 1 },
  )
  assert.deepEqual(embedded.capabilities, {
    actions: true,
    documents: false,
    navigation: { open: true, paramsWrite: false },
    records: { current: true, open: true, primaryForm: false },
    tasks: false,
    toast: true,
    ui: { confirm: true, createRecord: true, headerActions: false, panel: true, tabs: false },
  })

  const guarded = await connectWithHost(new FakePort(), recordContext, { form: 3, primaryForm: 0, record: 1, records: 1 })
  assert.equal(guarded.capabilities.records.primaryForm, false)

  const minimal = await connectWithHost(new FakePort(), { applicationId: 'acme.ops', kind: 'app' }, {})
  assert.deepEqual(minimal.capabilities, {
    actions: false,
    documents: false,
    navigation: { open: true, paramsWrite: false },
    records: { current: false, open: false, primaryForm: false },
    tasks: false,
    toast: false,
    ui: { confirm: false, createRecord: false, headerActions: false, panel: false, tabs: false },
  })
})

test('exposes read-only mount params via navigation.params.get() and context.params even when params write is not negotiated', async () => {
  const spaceWindow = new FakeSpaceWindow()
  const port = new FakePort()
  const restoreWindow = replaceGlobal('window', spaceWindow)

  try {
    const connection = connect({ targetOrigin: 'https://acme.simple.lcl' })
    spaceWindow.dispatchMessage({
      data: {
        context: recordContext,
        params: { mode: 'inspect', section: 'billing' },
        protocols: { record: 1 },
        type: 'INIT_RPC',
      },
      origin: 'https://acme.simple.lcl',
      ports: [port],
    })

    const simple = await connection
    assert.equal(simple.capabilities.navigation.paramsWrite, false)
    assert.deepEqual(simple.navigation.params.get(), { mode: 'inspect', section: 'billing' })
    assert.deepEqual(simple.context.params, { mode: 'inspect', section: 'billing' })
    assert.equal(Object.isFrozen(simple.context.params), true)
    assert.throws(
      () => simple.navigation.params.set({ mode: 'edit' }),
      error => error instanceof SpaceProtocolError && error.code === 'unavailable',
    )
  }
  finally {
    restoreWindow()
  }
})

test('uses the same normalized launch params in context and navigation', () => {
  const simple = createSimpleClient({
    context: { applicationId: 'acme.ops', kind: 'app', params: { invalid: 3, mode: 'inspect', tab: 'reserved' } },
    initialNavigationParams: { mode: 'other' },
  })
  assert.deepEqual(simple.context.params, { mode: 'inspect' })
  assert.deepEqual(simple.navigation.params.get(), simple.context.params)

  const invalid = createSimpleClient({ context: { applicationId: 'acme.ops', kind: 'app', params: { tab: 'reserved' } }, initialNavigationParams: { mode: 'other' } })
  assert.equal(invalid.context.params, undefined)
  assert.deepEqual(invalid.navigation.params.get(), {})
})
