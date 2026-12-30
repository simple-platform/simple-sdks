import type { Tenant, User } from '../types.js'
import type { SimpleActionsClient } from './actions.js'
import type { SimpleDocumentsClient } from './documents.js'
import type { SimpleConfirmClient, SimpleCreateRecordClient, SimplePanelClient } from './host-ui.js'
import type { NavigationParams, SimpleNavigationClient, SpaceNavigationTransport } from './navigation.js'
import type { SpaceTransport } from './protocol.js'
import type {
  RecordFormCapabilities,
  RecordFormModelTransport,
  UiRuntimeDescriptor,
} from './record-form.js'
import type {
  CurrentRecordRequest,
  CurrentRecordResult,
  RecordHandle,
  SimpleRecordsClient,
} from './record.js'
import type { SimpleTasksClient } from './tasks.js'
import type {
  SimpleHeaderClient,
  SimpleTabsClient,
  SimpleToastClient,
  SpaceHeaderTransport,
  SpaceTabsTransport,
  SpaceToastOptions,
  SpaceToastTransport,
} from './ui.js'
import { createActionsClient } from './actions.js'
import { createDocumentsClient } from './documents.js'
import { createHostUiClients } from './host-ui.js'
import { createNavigationClient, normalizeNavigationParams } from './navigation.js'
import { deepFreeze, invalidResponse, isNonBlankString, isObjectRecord, PROTOCOL_VERSION, readResponse, SpaceDataError, SpaceProtocolError } from './protocol.js'
import { createRecordsClient, isCurrentRecordResult, ProtocolRecordHandle } from './record.js'
import { createTasksClient } from './tasks.js'
import { createHeaderClient, createTabsClient, createToastClient, validateSpaceToastOptions } from './ui.js'

export type {
  ActionFailedDetails,
  ActionRunOptions,
  SimpleActionsClient,
} from './actions.js'
export type {
  DocumentStageInput,
  DocumentStageResult,
  SimpleDocumentsClient,
  StagedDocumentHandle,
} from './documents.js'
export { NAVIGATION_PARAMS_PROTOCOL_VERSION } from './navigation.js'
export type {
  NavigationDestination,
  NavigationKnowledgeDestination,
  NavigationParams,
  NavigationParamsSetOptions,
  NavigationRecordDestination,
  NavigationRequestPayload,
  NavigationSpaceDestination,
  NavigationTableDestination,
  NavigationTarget,
  NavigationTaskDestination,
  NavigationUrlDestination,
  ResolvedNavigationDestination,
  SimpleNavigationClient,
  SimpleNavigationParamsClient,
  SpaceNavigationTransport,
} from './navigation.js'
export { PROTOCOL_VERSION, SpaceDataError, SpaceProtocolError } from './protocol.js'
export type {
  ProtocolErrorResponse,
  ProtocolRequest,
  ProtocolResponse,
  ProtocolSuccessResponse,
  SpaceDataErrorPayload,
  SpaceProtocolErrorPayload,
  SpaceTransport,
} from './protocol.js'
export { MANAGED_RECORD_FORM_PROTOCOL_VERSION } from './record-form.js'
export type {
  ManagedRecordFormField,
  ManagedRecordFormModel,
  RecordFormCapabilities,
  RecordFormModelTransport,
  UiRuntimeDescriptor,
} from './record-form.js'
export { RECORDS_PROTOCOL_VERSION } from './record.js'
export type {
  CurrentRecordRequest,
  CurrentRecordResult,
  OpenRecordOptions,
  RecordErrorSnapshot,
  RecordFieldSnapshot,
  RecordFormError,
  RecordHandle,
  RecordOpenRequest,
  RecordOpenResult,
  RecordReference,
  RecordSnapshot,
  RecordSubmitResult,
  RecordUpdateResult,
  SimpleRecordsClient,
} from './record.js'
export type {
  JsonObject,
  JsonValue,
  SimpleTasksClient,
  TaskCreateInput,
  TaskCreateResult,
  TaskReplyInput,
  TaskReplyResult,
  TaskStatus,
} from './tasks.js'
export { DEFAULT_TABS_TIMEOUT_MS, HEADER_ACTIONS_PROTOCOL_VERSION, LUCIDE_ICON_NAME, TAB_ID, TABS_PROTOCOL_VERSION, TOAST_PROTOCOL_VERSION, validateTabs } from './ui.js'
export type {
  HeaderAction,
  HeaderActionType,
  SetTabsOptions,
  SimpleHeaderActionsClient,
  SimpleHeaderClient,
  SimpleTabsClient,
  SimpleToastClient,
  SpaceTab,
  SpaceTabsSelectionEvent,
  SpaceTabsTransport,
  SpaceToastOptions,
  SpaceToastVariant,
  TabsSelectPayload,
  TabsSelectRequest,
  TabsSelectResult,
  TabsSetPayload,
  TabsSetRequest,
  TabsSetResult,
  WireTab,
} from './ui.js'

export const CONTEXT_PROTOCOL_VERSION = 2 as const

export interface SimpleCapabilities {
  readonly actions: boolean
  readonly documents: boolean
  readonly navigation: {
    readonly open: boolean
    readonly paramsWrite: boolean
  }
  readonly records: {
    readonly current: boolean
    readonly open: boolean
    readonly primaryForm: boolean
  }
  readonly tasks: boolean
  readonly toast: boolean
  readonly ui: {
    readonly confirm: boolean
    readonly createRecord: boolean
    readonly headerActions: boolean
    readonly panel: boolean
    readonly tabs: boolean
  }
}

export type SpaceContext
  = | {
    applicationId: string
    kind: 'record'
    /** Read-only mount params supplied by the host (for example from an embedded tab). Absent when empty. */
    params?: NavigationParams
    recordId: string
    tableName: string
    /** The tenant the Space runs in, named as an action's context names it. Absent on older hosts. */
    tenant?: Tenant
    /** The signed-in user, named as an action's context names it. Absent on older hosts. */
    user?: User
  }
  | {
    applicationId: string
    kind: 'app'
    /** Read-only initial mount params supplied by the host. Absent when empty. */
    params?: NavigationParams
    /** The tenant the Space runs in, named as an action's context names it. Absent on older hosts. */
    tenant?: Tenant
    /** The signed-in user, named as an action's context names it. Absent on older hosts. */
    user?: User
  }

/** Wire context accepted from current (`app`) and pre-v6 (`standalone`) hosts. */
export type WireSpaceContext
  = | SpaceContext
    | {
      applicationId?: string
      kind: 'standalone'
      params?: NavigationParams
      tenant?: Tenant
      user?: User
    }

export type GraphQLVariables = Readonly<Record<string, unknown>>

export interface SpaceDataTransport {
  execute: <TResult = unknown>(document: string, variables?: GraphQLVariables) => Promise<TResult>
}

export interface SimpleDataClient {
  mutate: <TResult = unknown>(document: string, variables?: GraphQLVariables) => Promise<TResult>
  query: <TResult = unknown>(document: string, variables?: GraphQLVariables) => Promise<TResult>
}

export interface SimpleClient {
  actions: SimpleActionsClient
  /** Frozen summary of host capabilities negotiated during the Space handshake. */
  readonly capabilities: SimpleCapabilities
  context: SpaceContext
  data: SimpleDataClient
  documents: SimpleDocumentsClient
  navigation: SimpleNavigationClient
  /** Record session capabilities for the current Space. */
  records: SimpleRecordsClient
  tasks: SimpleTasksClient
  ui: {
    confirm: SimpleConfirmClient
    createRecord: SimpleCreateRecordClient
    header: SimpleHeaderClient
    panel: SimplePanelClient
    tabs: SimpleTabsClient
    toast: SimpleToastClient
  }
}

export interface SimpleClientOptions {
  /** Present only when the host negotiated the action protocol. */
  actionTransport?: SpaceTransport
  capabilities?: RecordFormCapabilities
  context?: WireSpaceContext
  dataTransport?: SpaceDataTransport
  /** Present only when the host negotiated the document protocol. */
  documentTransport?: SpaceTransport
  formModelTransport?: RecordFormModelTransport
  headerTransport?: SpaceHeaderTransport
  hostOrigin?: string
  hostUiTransport?: SpaceTransport
  initialNavigationParams?: Record<string, string>
  navigationParamsEnabled?: boolean
  navigationTransport?: SpaceNavigationTransport
  nextRequestId?: () => string
  /** True when the host negotiated primary-form dirty-guard lifecycle (form protocol v3). */
  primaryFormLifecycleEnabled?: boolean
  /** Present only when the host negotiated the records protocol. */
  recordsTransport?: SpaceTransport
  runtime?: UiRuntimeDescriptor
  tabsTransport?: SpaceTabsTransport
  taskTransport?: SpaceTransport
  toastTransport?: SpaceToastTransport
  transport?: SpaceTransport
}

const MANAGED_UI_SYMBOL = Symbol.for('@simpleplatform/sdk/space/managed-ui/v1')

/** Composes Space capabilities around the host transports supplied by `connect`. */
export function createSimpleClient({
  actionTransport,
  capabilities,
  context = { applicationId: '', kind: 'app' },
  dataTransport,
  documentTransport,
  formModelTransport,
  headerTransport,
  hostOrigin,
  hostUiTransport,
  initialNavigationParams,
  navigationParamsEnabled = false,
  navigationTransport,
  nextRequestId = createRequestId,
  primaryFormLifecycleEnabled = false,
  recordsTransport,
  runtime,
  tabsTransport,
  taskTransport,
  toastTransport,
  transport,
}: SimpleClientOptions): SimpleClient {
  const immutableContext = deepFreeze(normalizeSpaceContext(context, initialNavigationParams))
  const defaultAppId = isNonBlankString(immutableContext.applicationId) ? immutableContext.applicationId : undefined
  const clientCapabilities: SimpleCapabilities = deepFreeze({
    actions: Boolean(actionTransport),
    documents: Boolean(documentTransport),
    navigation: {
      open: Boolean(navigationTransport && isHttpsOrigin(hostOrigin)),
      paramsWrite: Boolean(navigationParamsEnabled && navigationTransport?.setNavigationParams),
    },
    records: {
      current: immutableContext.kind === 'record' && Boolean(transport),
      open: Boolean(recordsTransport),
      primaryForm: immutableContext.kind === 'record' && Boolean(transport) && Boolean(primaryFormLifecycleEnabled),
    },
    tasks: Boolean(taskTransport),
    toast: Boolean(toastTransport),
    ui: {
      confirm: Boolean(hostUiTransport),
      createRecord: Boolean(hostUiTransport),
      headerActions: Boolean(headerTransport),
      panel: Boolean(hostUiTransport),
      tabs: Boolean(tabsTransport),
    },
  })

  const recordFormCapabilities = capabilities && toastTransport
    ? {
        ...capabilities,
        showToast: (options: SpaceToastOptions) => toastTransport.showToast(validateSpaceToastOptions(options)),
      }
    : capabilities

  const record = async (): Promise<RecordHandle> => {
    if (immutableContext.kind !== 'record') {
      throw new SpaceProtocolError({
        code: 'unavailable',
        message: 'The current record is available only when this Space is configured as a record view.',
      })
    }

    if (!transport) {
      throw new SpaceProtocolError({
        code: 'unavailable',
        message: 'The record protocol is unavailable for this record Space.',
      })
    }

    const request: CurrentRecordRequest = {
      operation: 'record.current',
      payload: {},
      protocol: PROTOCOL_VERSION,
      requestId: nextRequestId(),
    }
    const response = await transport.request<CurrentRecordResult>(request)
    const result = readResponse(response, request)
    if (!isCurrentRecordResult(result))
      throw invalidResponse('The primary-record response is malformed.')

    return new ProtocolRecordHandle(
      result,
      nextRequestId,
      transport,
      runtime,
      (document, variables) => executeData(dataTransport, document, variables),
      recordFormCapabilities,
      formModelTransport,
      immutableContext.applicationId,
    )
  }

  const records = createRecordsClient({
    capabilities: recordFormCapabilities,
    currentRecord: record,
    defaultAppId,
    graphql: (document, variables) => executeData(dataTransport, document, variables),
    nextRequestId,
    recordsTransport,
    runtime,
  })

  const client: SimpleClient = {
    actions: createActionsClient(actionTransport, nextRequestId),
    capabilities: clientCapabilities,
    context: immutableContext,
    data: {
      mutate: (document, variables) => executeData(dataTransport, document, variables),
      query: (document, variables) => executeData(dataTransport, document, variables),
    },
    documents: createDocumentsClient(documentTransport, nextRequestId),
    navigation: createNavigationClient(hostOrigin, navigationTransport, {
      defaultAppId,
      initialParams: immutableContext.params ?? {},
      paramsEnabled: navigationParamsEnabled,
    }),
    records,
    tasks: createTasksClient(taskTransport, nextRequestId),
    ui: {
      ...createHostUiClients(hostUiTransport, nextRequestId, defaultAppId),
      header: createHeaderClient(headerTransport),
      tabs: createTabsClient(tabsTransport, nextRequestId),
      toast: createToastClient(toastTransport),
    },
  }

  const uiBridge = Object.freeze({
    graphql: (document: string, variables?: GraphQLVariables) => executeData(dataTransport, document, variables),
    hostUiAvailable: Boolean(hostUiTransport),
    navigationAvailable: Boolean(navigationTransport && isHttpsOrigin(hostOrigin)),
    runtime: runtime ? Object.freeze({ url: runtime.url, version: runtime.version }) : undefined,
  })

  Object.defineProperty(client, MANAGED_UI_SYMBOL, {
    configurable: false,
    enumerable: false,
    value: uiBridge,
    writable: false,
  })

  return client
}

function isContextUser(value: unknown): value is User {
  return isObjectRecord(value) && (value.id === undefined || isNonBlankString(value.id))
}

function isContextTenant(value: unknown): value is Tenant {
  return isObjectRecord(value)
    && isNonBlankString(value.name)
    && (value.id === undefined || isNonBlankString(value.id))
    && (value.host === undefined || isNonBlankString(value.host))
}

export function normalizeSpaceContext(
  value: WireSpaceContext,
  initialNavigationParams?: Record<string, string>,
): SpaceContext {
  const { params, ...cloned } = structuredClone(value)
  const normalizedParams = normalizeNavigationParams(params ?? initialNavigationParams)
  const hasParams = Object.keys(normalizedParams).length > 0

  if (cloned.kind === 'record') {
    return {
      ...cloned,
      ...(hasParams ? { params: normalizedParams } : {}),
    }
  }

  return {
    ...cloned,
    ...(cloned.applicationId === undefined ? {} : { applicationId: cloned.applicationId }),
    kind: 'app',
    ...(hasParams ? { params: normalizedParams } : {}),
  } as SpaceContext
}

export function isSpaceContext(value: unknown): value is WireSpaceContext {
  if (!isObjectRecord(value))
    return false

  if (value.user !== undefined && !isContextUser(value.user))
    return false

  if (value.tenant !== undefined && !isContextTenant(value.tenant))
    return false

  if (value.params !== undefined && !isObjectRecord(value.params))
    return false

  if (value.kind === 'app' || value.kind === 'standalone') {
    return value.applicationId === undefined || isNonBlankString(value.applicationId)
  }

  return value.kind === 'record'
    && typeof value.applicationId === 'string'
    && value.applicationId.length > 0
    && typeof value.tableName === 'string'
    && value.tableName.length > 0
    && typeof value.recordId === 'string'
    && value.recordId.length > 0
}

function executeData<TResult>(
  dataTransport: SpaceDataTransport | undefined,
  document: string,
  variables?: GraphQLVariables,
): Promise<TResult> {
  if (!dataTransport) {
    return Promise.reject(new SpaceDataError({
      code: 'unavailable',
      message: 'The Space data transport is unavailable.',
    }))
  }

  return dataTransport.execute<TResult>(document, variables)
}

function isHttpsOrigin(value: string | undefined): boolean {
  if (!value)
    return false
  try {
    return new URL(value).protocol === 'https:'
  }
  catch {
    return false
  }
}

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    return crypto.randomUUID()

  return `space-request-${Math.random().toString(36).slice(2)}`
}
