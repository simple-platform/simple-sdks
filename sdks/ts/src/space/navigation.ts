import type { SpaceProtocolErrorPayload } from './protocol.js'
import { invalidRequest, isObjectRecord, SpaceProtocolError } from './protocol.js'

export const NAVIGATION_PARAMS_PROTOCOL_VERSION = 1 as const

/**
 * Where the platform opens the destination. `same-tab` opens it in the platform
 * tab the Space is shown in; `new-tab` opens it in a new browser tab (or native
 * in-app browser for external HTTPS URLs).
 */
export type NavigationTarget = 'new-tab' | 'same-tab'

export type NavigationParams = Readonly<Record<string, string>>

export interface NavigationParamsSetOptions {
  replace?: boolean
}

export interface SimpleNavigationParamsClient {
  get: () => NavigationParams
  set: (patch: Readonly<Record<string, null | string | undefined>>, options?: NavigationParamsSetOptions) => void
  subscribe: (listener: (params: NavigationParams) => void) => () => void
}

export interface NavigationRecordDestination {
  appId?: string
  kind: 'record'
  recordId: string
  tab?: string
  tableName: string
  target?: NavigationTarget
}

export interface NavigationTableDestination {
  appId?: string
  kind: 'table'
  tableName: string
  target?: NavigationTarget
}

export interface NavigationSpaceDestination {
  appId?: string
  kind: 'space'
  params?: Readonly<Record<string, string>>
  space: string
  tab?: string
  target?: NavigationTarget
}

export interface NavigationKnowledgeDestination {
  documentId: string
  kind: 'knowledge'
  target?: NavigationTarget
}

export interface NavigationTaskDestination {
  kind: 'task'
  target?: NavigationTarget
  taskId?: string
}

export interface NavigationUrlDestination {
  kind: 'url'
  target: 'new-tab'
  url: string
}

export type NavigationDestination
  = | NavigationKnowledgeDestination
    | NavigationRecordDestination
    | NavigationSpaceDestination
    | NavigationTableDestination
    | NavigationTaskDestination
    | NavigationUrlDestination

export type ResolvedNavigationDestination
  = | { documentId: string, kind: 'knowledge' }
    | { appId: string, kind: 'record', recordId: string, tab?: string, tableName: string }
    | { appId: string, kind: 'space', params?: Record<string, string>, space: string, tab?: string }
    | { appId: string, kind: 'table', tableName: string }
    | { kind: 'task', taskId?: string }
    | { kind: 'url', url: string }

export interface NavigationRequestPayload {
  destination: ResolvedNavigationDestination
  target: NavigationTarget
  url?: string
}

export interface SimpleNavigationClient {
  open: (destination: NavigationDestination) => void
  params: SimpleNavigationParamsClient
}

export interface SpaceNavigationTransport {
  navigate: (payload: NavigationRequestPayload) => void
  setNavigationParams?: (params: Record<string, string>, replace: boolean) => void
  subscribeNavigationParams?: (listener: (params: Record<string, string>) => void) => () => void
}

const IDENTIFIER = /^[\w.-]{1,200}$/
const PARAM_KEY = /^[\w-]{1,64}$/
const RESERVED_PARAM_KEYS = new Set(['tab', 'view'])
const MAX_PARAM_VALUE_LENGTH = 500
const MAX_PARAMS = 32

function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && IDENTIFIER.test(value)
}

function validateParamEntries(value: unknown): Record<string, string> {
  if (!isObjectRecord(value))
    throw invalidRequest('Navigation params must be a plain object.')

  const entries = Object.entries(value)
  if (entries.length > MAX_PARAMS)
    throw invalidRequest(`Navigation params may contain at most ${MAX_PARAMS} keys.`)

  const result: Record<string, string> = {}
  for (const [key, val] of entries) {
    if (!PARAM_KEY.test(key) || RESERVED_PARAM_KEYS.has(key))
      throw invalidRequest(`Navigation param key "${key}" is invalid or reserved.`)
    if (typeof val !== 'string' || val.length > MAX_PARAM_VALUE_LENGTH)
      throw invalidRequest(`Navigation param "${key}" must be a string of at most ${MAX_PARAM_VALUE_LENGTH} characters.`)
    result[key] = val
  }
  return result
}

export function normalizeNavigationParams(value: unknown): NavigationParams {
  if (!isObjectRecord(value))
    return Object.freeze({})

  const result: Record<string, string> = {}
  for (const [key, val] of Object.entries(value)) {
    if (PARAM_KEY.test(key) && !RESERVED_PARAM_KEYS.has(key) && typeof val === 'string' && val.length <= MAX_PARAM_VALUE_LENGTH)
      result[key] = val
  }
  return Object.freeze(result)
}

export function createNavigationClient(
  hostOrigin: string | undefined,
  transport: SpaceNavigationTransport | undefined,
  options: {
    defaultAppId?: string
    initialParams?: Record<string, string>
    paramsEnabled?: boolean
  } = {},
): SimpleNavigationClient {
  const { defaultAppId, initialParams, paramsEnabled = false } = options
  let currentParams: NavigationParams = normalizeNavigationParams(initialParams)
  const paramListeners = new Set<(params: NavigationParams) => void>()

  const notifyParams = (next: NavigationParams) => {
    currentParams = next
    for (const listener of paramListeners) {
      try {
        listener(currentParams)
      }
      catch (error) {
        console.error('The Space navigation.params subscriber failed.', error)
      }
    }
  }

  if (paramsEnabled && transport?.subscribeNavigationParams) {
    transport.subscribeNavigationParams((incoming) => {
      const next = normalizeNavigationParams(incoming)
      if (!shallowEqualParams(currentParams, next))
        notifyParams(next)
    })
  }

  return {
    open(destination) {
      if (!isObjectRecord(destination))
        throw invalidRequest('Navigation destination must be an object.')

      const kind = destination.kind
      if (kind !== 'record' && kind !== 'table' && kind !== 'space' && kind !== 'knowledge' && kind !== 'task' && kind !== 'url')
        throw invalidRequest('Navigation destination kind must be "record", "table", "space", "knowledge", "task", or "url".')

      const target = destination.target === undefined ? 'same-tab' : destination.target
      if (target !== 'same-tab' && target !== 'new-tab')
        throw invalidRequest('Navigation target must be "same-tab" or "new-tab".')

      if (kind === 'url' && target !== 'new-tab')
        throw invalidRequest('A navigation url opens only in a new tab: set target to "new-tab".')

      if (!hostOrigin || new URL(hostOrigin).protocol !== 'https:') {
        throw new SpaceProtocolError({
          code: 'unavailable',
          message: 'Platform navigation is available only when connected to an HTTPS host.',
        } satisfies SpaceProtocolErrorPayload)
      }

      if (!transport) {
        throw new SpaceProtocolError({
          code: 'unavailable',
          message: 'The platform-navigation bridge is unavailable for this Space.',
        })
      }

      if (kind === 'url') {
        const href = outsideAddress(destination.url)
        transport.navigate({
          destination: { kind: 'url', url: href },
          target: 'new-tab',
          url: href,
        })
        return
      }

      if (kind === 'knowledge') {
        if (!isIdentifier(destination.documentId))
          throw invalidRequest('Knowledge navigation requires a valid documentId.')
        const url = new URL(`/knowledge/${encodeURIComponent(destination.documentId)}`, hostOrigin).href
        transport.navigate({
          destination: { documentId: destination.documentId, kind: 'knowledge' },
          target,
          url,
        })
        return
      }

      if (kind === 'task') {
        if (destination.taskId !== undefined && !isIdentifier(destination.taskId))
          throw invalidRequest('Task navigation taskId must be a valid identifier.')
        const pathname = destination.taskId ? `/tasks/${encodeURIComponent(destination.taskId)}` : '/tasks'
        const url = new URL(pathname, hostOrigin).href
        transport.navigate({
          destination: { kind: 'task', ...(destination.taskId === undefined ? {} : { taskId: destination.taskId }) },
          target,
          url,
        })
        return
      }

      const resolvedAppId = destination.appId === undefined ? defaultAppId : destination.appId
      if (!isIdentifier(resolvedAppId))
        throw invalidRequest('Navigation requires appId (or context.applicationId).')

      if (kind === 'table') {
        if (!isIdentifier(destination.tableName))
          throw invalidRequest('Table navigation requires a valid tableName.')
        const url = new URL(`/om/${encodeURIComponent(resolvedAppId)}/${encodeURIComponent(destination.tableName)}`, hostOrigin).href
        transport.navigate({
          destination: { appId: resolvedAppId, kind: 'table', tableName: destination.tableName },
          target,
          url,
        })
        return
      }

      if (kind === 'record') {
        if (!isIdentifier(destination.tableName) || !isIdentifier(destination.recordId))
          throw invalidRequest('Record navigation requires valid tableName and recordId.')
        if (destination.tab !== undefined && !isIdentifier(destination.tab))
          throw invalidRequest('Record navigation tab must be a valid identifier.')

        const parsed = new URL(
          `/om/${encodeURIComponent(resolvedAppId)}/${encodeURIComponent(destination.tableName)}/${encodeURIComponent(destination.recordId)}`,
          hostOrigin,
        )
        if (destination.tab !== undefined)
          parsed.searchParams.set('tab', destination.tab)

        transport.navigate({
          destination: {
            appId: resolvedAppId,
            kind: 'record',
            recordId: destination.recordId,
            ...(destination.tab === undefined ? {} : { tab: destination.tab }),
            tableName: destination.tableName,
          },
          target,
          url: parsed.href,
        })
        return
      }

      // kind === 'space'
      if (!isIdentifier(destination.space))
        throw invalidRequest('Space navigation requires a valid space name.')
      if (destination.tab !== undefined && !isIdentifier(destination.tab))
        throw invalidRequest('Space navigation tab must be a valid identifier.')
      const validatedParams = destination.params === undefined ? undefined : validateParamEntries(destination.params)

      transport.navigate({
        destination: {
          appId: resolvedAppId,
          kind: 'space',
          ...(validatedParams === undefined ? {} : { params: validatedParams }),
          space: destination.space,
          ...(destination.tab === undefined ? {} : { tab: destination.tab }),
        },
        target,
      })
    },

    params: {
      get() {
        return currentParams
      },

      set(patch, setOptions) {
        if (!paramsEnabled || !transport?.setNavigationParams) {
          throw new SpaceProtocolError({
            code: 'unavailable',
            message: 'URL navigation params are unavailable in this host.',
          })
        }
        if (!isObjectRecord(patch))
          throw invalidRequest('Navigation params patch must be an object.')
        if (setOptions !== undefined && (!isObjectRecord(setOptions) || (setOptions.replace !== undefined && typeof setOptions.replace !== 'boolean')))
          throw invalidRequest('Navigation params options must be an object with an optional boolean replace.')

        const next: Record<string, string> = { ...currentParams }
        for (const [key, value] of Object.entries(patch)) {
          if (!PARAM_KEY.test(key) || RESERVED_PARAM_KEYS.has(key))
            throw invalidRequest(`Navigation param key "${key}" is invalid or reserved.`)
          if (value === null || value === undefined) {
            delete next[key]
          }
          else if (typeof value === 'string' && value.length <= MAX_PARAM_VALUE_LENGTH) {
            next[key] = value
          }
          else {
            throw invalidRequest(`Navigation param "${key}" must be a string (max ${MAX_PARAM_VALUE_LENGTH} chars), null, or undefined.`)
          }
        }

        if (Object.keys(next).length > MAX_PARAMS)
          throw invalidRequest(`Navigation params may contain at most ${MAX_PARAMS} keys.`)

        const frozen = Object.freeze({ ...next })
        const replace = Boolean(setOptions?.replace)
        transport.setNavigationParams(next, replace)
        if (!shallowEqualParams(currentParams, frozen))
          notifyParams(frozen)
      },

      subscribe(listener) {
        if (typeof listener !== 'function')
          throw invalidRequest('Navigation params subscriber must be a function.')
        paramListeners.add(listener)
        return () => {
          paramListeners.delete(listener)
        }
      },
    },
  }
}

function shallowEqualParams(a: NavigationParams, b: NavigationParams): boolean {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length)
    return false
  return keysA.every(key => a[key] === b[key])
}

function outsideAddress(address: unknown): string {
  let url: URL | undefined
  try {
    url = typeof address === 'string' ? new URL(address) : undefined
  }
  catch {
    url = undefined
  }

  if (url?.protocol !== 'https:')
    throw invalidRequest('Navigation url must be an absolute HTTPS address.')

  if (url.username !== '' || url.password !== '')
    throw invalidRequest('Navigation url must not carry a username or a password.')

  return url.href
}
