import type { SpaceTransport } from './protocol.js'
import type { RecordReference } from './record.js'
import type { JsonObject } from './tasks.js'
import { invalidRequest, invalidResponse, isNonBlankString, isObjectRecord, PROTOCOL_VERSION, readResponse, SpaceProtocolError } from './protocol.js'
import { isJsonValue } from './tasks.js'

export const HOST_UI_PROTOCOL_VERSION = 1 as const

export interface ConfirmOptions {
  cancelLabel?: string
  confirmLabel?: string
  description?: string
  title: string
  variant?: 'default' | 'destructive'
}

export interface CreateRecordOptions {
  appId?: string
  defaults?: JsonObject
  tableName: string
}

export type PanelContent
  = | {
    appId?: string
    kind: 'record'
    recordId: string
    tableName: string
  }
  | {
    kind: 'space'
    space: string
  }

export interface SimpleConfirmClient {
  /** Opens a host-rendered confirmation dialog (AlertDialog on desktop, bottom sheet on mobile). */
  open: (options: ConfirmOptions) => Promise<boolean>
}

export interface SimpleCreateRecordClient {
  /** Opens the platform form without navigating. Null means the user cancelled. */
  open: (options: CreateRecordOptions) => Promise<RecordReference | null>
}

export interface SimplePanelClient {
  /** The host owns the panel chrome; arbitrary workflows use a Space of this app. Awaits until the panel closes. */
  open: (content: PanelContent) => Promise<{ closed: true, id: string }>
  close: (id?: string) => Promise<boolean>
}

const identifier = (value: unknown): value is string => typeof value === 'string' && /^[\w.-]{1,200}$/.test(value)
const MAX_CONFIRM_TITLE = 160
const MAX_CONFIRM_DESCRIPTION = 1000
const MAX_CONFIRM_LABEL = 60

export function validateConfirmOptions(value: unknown): ConfirmOptions {
  if (!isObjectRecord(value))
    throw invalidRequest('Confirm options must be an object.')

  if (!isNonBlankString(value.title) || value.title.length > MAX_CONFIRM_TITLE)
    throw invalidRequest(`Confirm title must be a non-empty string of at most ${MAX_CONFIRM_TITLE} characters.`)

  if (value.description !== undefined && (!isNonBlankString(value.description) || value.description.length > MAX_CONFIRM_DESCRIPTION))
    throw invalidRequest(`Confirm description must be a non-empty string of at most ${MAX_CONFIRM_DESCRIPTION} characters.`)

  if (value.confirmLabel !== undefined && (!isNonBlankString(value.confirmLabel) || value.confirmLabel.length > MAX_CONFIRM_LABEL))
    throw invalidRequest(`Confirm confirmLabel must be a non-empty string of at most ${MAX_CONFIRM_LABEL} characters.`)

  if (value.cancelLabel !== undefined && (!isNonBlankString(value.cancelLabel) || value.cancelLabel.length > MAX_CONFIRM_LABEL))
    throw invalidRequest(`Confirm cancelLabel must be a non-empty string of at most ${MAX_CONFIRM_LABEL} characters.`)

  if (value.variant !== undefined && value.variant !== 'default' && value.variant !== 'destructive')
    throw invalidRequest(`Unsupported confirm variant: ${String(value.variant)}`)

  return {
    ...(value.cancelLabel === undefined ? {} : { cancelLabel: value.cancelLabel }),
    ...(value.confirmLabel === undefined ? {} : { confirmLabel: value.confirmLabel }),
    ...(value.description === undefined ? {} : { description: value.description }),
    title: value.title,
    ...(value.variant === undefined ? {} : { variant: value.variant }),
  }
}

export function validateCreateRecordOptions(
  value: unknown,
  defaultAppId?: string,
): { appId: string, defaults?: JsonObject, tableName: string } {
  if (!isObjectRecord(value))
    throw invalidRequest('A new record requires tableName, appId (or context.applicationId), and optional JSON defaults (up to 64 KB).')

  const resolvedAppId = value.appId === undefined ? defaultAppId : value.appId
  if (!identifier(resolvedAppId) || !identifier(value.tableName)
    || (value.defaults !== undefined && (!isObjectRecord(value.defaults) || !isJsonValue(value.defaults) || JSON.stringify(value.defaults).length > 65536))) {
    throw invalidRequest('A new record requires tableName, appId (or context.applicationId), and optional JSON defaults (up to 64 KB).')
  }
  return {
    appId: resolvedAppId,
    tableName: value.tableName,
    ...(value.defaults === undefined ? {} : { defaults: value.defaults as JsonObject }),
  }
}

export function validatePanelContent(
  value: unknown,
  defaultAppId?: string,
): ({ appId: string, kind: 'record', recordId: string, tableName: string }) | { kind: 'space', space: string } {
  if (!isObjectRecord(value))
    throw invalidRequest('Panel content must name a record or an app-owned Space.')
  if (value.kind === 'record') {
    const resolvedAppId = value.appId === undefined ? defaultAppId : value.appId
    if (identifier(resolvedAppId) && identifier(value.tableName) && identifier(value.recordId)) {
      return {
        appId: resolvedAppId,
        kind: 'record',
        recordId: value.recordId,
        tableName: value.tableName,
      }
    }
  }
  if (value.kind === 'space' && identifier(value.space))
    return { kind: 'space', space: value.space }
  throw invalidRequest('Panel content must name a record or an app-owned Space (by space name).')
}

export function createHostUiClients(
  transport: SpaceTransport | undefined,
  nextRequestId: () => string,
  defaultAppId?: string,
): {
  confirm: SimpleConfirmClient
  createRecord: SimpleCreateRecordClient
  panel: SimplePanelClient
} {
  const request = async <T>(operation: string, payload: unknown): Promise<T> => {
    if (!transport)
      throw new SpaceProtocolError({ code: 'unavailable', message: 'Host dialogs and panels are unavailable in this host.' })
    const envelope = { operation, payload, protocol: PROTOCOL_VERSION, requestId: nextRequestId() }
    return readResponse(await transport.request<T>(envelope), envelope)
  }

  return {
    confirm: {
      open: async (options) => {
        const result = await request<boolean>('ui.confirm.open', validateConfirmOptions(options))
        if (typeof result !== 'boolean')
          throw invalidResponse('The confirm dialog result is malformed.')
        return result
      },
    },
    createRecord: {
      open: async (options) => {
        const result = await request<RecordReference | null>('ui.createRecord.open', validateCreateRecordOptions(options, defaultAppId))
        if (result !== null && (!isObjectRecord(result) || !identifier(result.appId) || !identifier(result.tableName) || !identifier(result.recordId)))
          throw invalidResponse('The create-record result is malformed.')
        return result
      },
    },
    panel: {
      close: async (id?: string) => {
        if (id !== undefined && !identifier(id))
          throw invalidRequest('Panel id must be a non-empty identifier.')
        const result = await request<boolean>('ui.panel.close', id ? { id } : {})
        if (typeof result !== 'boolean')
          throw invalidResponse('The panel close result is malformed.')
        return result
      },
      open: async (content) => {
        const result = await request<{ closed: true, id: string }>('ui.panel.open', validatePanelContent(content, defaultAppId))
        if (!isObjectRecord(result) || result.closed !== true || !identifier(result.id))
          throw invalidResponse('The panel result is malformed.')
        return result
      },
    },
  }
}
