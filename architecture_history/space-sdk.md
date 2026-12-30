- **Status:** The Space SDK, managed React RecordForm/RecordActivity, record-space controls, signed-in viewer context, and database-backed ListView, DataGrid, and Board are implemented in the coordinated worktrees. Inbox remains platform-only. Managed view publication requires SDK `^5.0.0`, the first version with the typed `navigation.open()` destination the views use to open a record on a narrow screen. Generic framework-neutral Activity APIs, subscriptions, and public host renderer internals remain deferred.
- **Last updated:** 2026-12-29
- **Scope:** The browser-safe, framework-neutral SDK surface used by embedded Simple Spaces, its managed React UI entry point, and its future portal-compatible transport boundary.
- **Out of scope:** Public form schemas/editor registries, host record runtime internals, record-page layout, Space selection, customer-Space migration, and public-portal server implementation.

## Context

Simple has one published TypeScript SDK, `@simpleplatform/sdk`. Its package root is the Action/WASM API, while embedded Spaces need browser-safe APIs for accessing platform capabilities. Earlier Spaces copied a local MessagePort GraphQL client into each Space. That made fixes, error semantics, and migrations expensive, and it provided no behavior-aware record workflow.

The SDK must give a Space author simple, recognizable nouns without exposing host React state, auth tokens, Record Behavior source, or raw record-session internals. It also needs to remain usable by React, Vue, Svelte, and plain browser JavaScript, and be portable to a future public portal transport.

## Goals

1. Publish one TypeScript package: `@simpleplatform/sdk`.
2. Keep Action/WASM and browser APIs in explicit, safe entry points.
3. Provide a small framework-neutral Space client with clear nouns and verbs: `connect({ targetOrigin })`, `simple.records.current()`, and `simple.records.open()`.
4. Preserve the platform-owned record workflow for form records, including Record Behaviors, validation, documents, authorization enforcement, and submit state.
5. Retain flexible application data access through a single SDK contract rather than copied bridge code.
6. Use transport abstractions so an iframe MessagePort and a future portal-session transport can implement the same public contracts.
7. Version and test public contracts before broad production-Space migration.

## Non-goals

- Publishing a second package such as `@simple/sdk`.
- Making browser globals available from the Action/WASM package root.
- Providing subscriptions, live events, or public `dispose()` before there is a real event source.
- Treating GraphQL mutation as a replacement for behavior-aware record updates.
- Exposing host `RecordSession` instances, route internals, cookies, or credentials to a Space.
- Publishing multi-record session access or `OpenedRecordHandle.close()` in the original foundation release.
- Publishing form schemas, field metadata, field renderer replacement, or Record Behavior timing as a supported UI extension API.
- Removing copied bridge support or modifying customer Spaces without an approved migration plan.

## Engineering principles

### KISS

- Keep the Space surface to namespaces a concrete capability requires: `simple.records`, `simple.data`, `simple.documents`, and `simple.tasks`.
- Use obvious method names: `connect`, `records.current`, `records.open`, `data.query`, `data.mutate`, `documents.stage`, `record.update`, `record.submit`, `tasks.create`, and `tasks.reply`.
- Use a single bootstrap name, `connect({ targetOrigin })`; do not retain a `connectSpace` alias. Avoid subscriptions, lifecycle methods, or generic record abstractions until a concrete capability requires them.

### DRY

- The SDK serializes one versioned protocol rather than recreating host record logic.
- Existing GraphQL MessagePort support is reused by `simple.data`; it is not reimplemented as a second bridge.
- Browser and direct-adapter tests exercise the same public Space client.

### High cohesion and low coupling

- `src/space/core.ts` owns public types, validation, immutable snapshots, and the transport-neutral client.
- `src/space/index.ts` is the browser Space entry point and re-exports the core API.
- The platform owns authorization, Record Behaviors, persistence, and session lifecycle.
- A Space owns presentation and its own local UI state.

## Current-state findings

- `@simpleplatform/sdk` already owns the published TypeScript package and Action/WASM API.
- The package root must stay Action/WASM-only because importing browser globals from Actions is unsafe and invalid in the runtime.
- The host iframe bridge already carries `GRAPHQL_REQUEST` and `GRAPHQL_RESPONSE` over a dedicated MessagePort with parent-side authorization.
- The record protocol is negotiated through the existing `SPACE_READY` / `INIT_RPC` handshake. `record` provides the route record while the independently negotiated `records` protocol opens and closes host-managed secondary sessions.
- Each protocol has its own key in the handshake. The host negotiates record access, primary-form lifecycle, header actions, tabs, and writable navigation params independently; a record session alone does not grant control of platform chrome. An embedded record tab can use the current session and secondary-record forms while its host retains the primary form and header.
- Before `action.run`, Spaces ran their own app's actions with a `fetch` of their own to `https://triggers.<parent host>/logic`. That needs the app to name a domain in its Space network permission, which the host turns into the iframe's CSP `connect-src` (`apps/platform_web/components/space-iframe.tsx`), so a Space broke on any other domain, and each Space resolved the endpoint itself. With `action.run`, the host makes the call on behalf of the Space without direct network requests.
- Managed RecordForm uploads use private `DOCUMENT_CREATE_HANDLE_REQUEST` host capabilities. Separately, `simple.documents.stage()` supports customer-owned upload workflows and returns an unattached staged handle. The host owns upload, promotion, deletion, and authorized preview while preserving Record Behavior access to managed-form file bytes.
- The Space client deliberately receives snapshots rather than host state stores. Snapshots are immutable and replaceable after each command response.
- A managed form may receive a private command-notification from its record handle when `update()` or `submit()` replaces the snapshot. This is a one-handle UI synchronization seam, not a public live subscription API; server/live events remain deferred.
- Production customer Spaces still use copied GraphQL bridge clients, plus in some cases identity, navigation, decryption, and theme helpers. They are not yet migrated.
- `connect({ targetOrigin })` establishes the general Space transport even when the host does not negotiate record protocol v1. `simple.data` remains available in that environment, and `simple.records.open()` is available whenever `recordsTransport` was negotiated; `simple.records.current()` and unnegotiated capabilities reject with a structured `unavailable` error only when invoked.
- Space documents load from the platform assets origin and are cross-origin to the host. The host's `<iframe>` styles cannot change the embedded root viewport's overscroll behavior; `connect()` applies that browser behavior inside the Space document.
- The host explicitly supplies a `SpaceContext` during `INIT_RPC`: `app` or `record`, with optional `user` and `tenant` values in the action-context shapes. The SDK accepts legacy wire kind `standalone` and normalizes it to `app`. It rejects a missing or malformed context rather than deriving page state from browser data. Managed `ListView` is an optional table-backed component usable from either context.

## Target architecture

```text
@simpleplatform/sdk
├── package root                 Action/WASM API only
├── /space                      framework-neutral Space client
│   ├── simple.records.current() route-owned behavior-aware record
│   ├── simple.records.open()    independently authorized record session
│   ├── simple.data              flexible authorized application data
│   ├── simple.documents         standalone staged document uploads
│   ├── simple.tasks             tasks created from a task type, and replies
│   ├── simple.actions           the Space's own app's actions, run by the host
│   ├── simple.ui.header.actions.set()  Space header action delegation
│   ├── simple.ui.tabs.set/select()     Space tabs and navigation
│   └── simple.ui.toast.show()          platform-owned toast presentation
└── /space                      iframe MessagePort bootstrap, adapter, and core API

@simpleplatform/ui-kit/react
├── RecordForm / RecordActivity  host-managed record workflows
├── ListView / DataGrid          database-backed list and table presentations
└── Board                  database-backed board presentation

Embedded Space
└── BrowserSpaceTransport
    ├── SPACE_PROTOCOL_REQUEST / RESPONSE  -> host RecordSession, document, task, and action commands
    ├── GRAPHQL_REQUEST / RESPONSE          -> host-authorized GraphQL bridge
    ├── SPACE_HEADER_ACTIONS_SET / INVOKE   -> platform-owned header actions
    ├── SPACE_UI_TABS_SELECTION_CHANGED     -> host-owned record tab selection
    └── SPACE_TOAST_SHOW                    -> platform-owned toast presenter

Future public portal
└── PortalSessionTransport
    └── same /space public client, server-issued capability scope
```

The browser adapter multiplexes protocol operations, GraphQL, header actions, and platform-toast requests over one dedicated `MessagePort`. It does not make the public record API dependent on the iframe protocol; another adapter can satisfy the same transport interfaces later.

`@simpleplatform/ui-kit/react` is an optional React presentation layer. Its
managed `RecordForm` and `RecordActivity` components read a versioned symbol
property on SDK-created record handles to receive host-supplied metadata and
callbacks. This integration works for route and
opened records. The first-party platform body
consumes the same canonical form and activity implementations directly, rather
than maintaining Space-only renderers. `<RecordActivity record={record} />` reuses
the host runtime element `<simple-record-activity>` with properties `applicationId`,
`tableId`, `recordId`, `fields`, `graphql`, and the existing optional
decrypt capability resolved from the managed record adapter. The React wrapper
loads the host runtime and listens for the private
element's ready/error lifecycle events; the host defines the element in
`simple/apps/platform_web/lib/space-runtime/private-record-activity-entry.tsx`
and registers it through the `private-ui-runtime-entry.tsx` bundle entry.
Generic framework-neutral Activity SDK APIs remain deferred and no new wire
protocol was added.

### Managed database-backed record views — implemented locally

The optional React UI Kit exports `ListView`, `DataGrid`, and `Board` from
`@simpleplatform/ui-kit/react`; their source, preset, filter, and callback types
are also exported from `@simpleplatform/ui-kit/contracts` under unversioned names.
These components mount the platform's existing private renderer in the Space
iframe. They use the SDK's authenticated GraphQL bridge; there is no separate
view protocol, caller-supplied row payload, or direct database client. Inbox
presets remain in the shared contract for saved platform Custom Views, but the
Space preset picker skips them and no Inbox component is exported.

Type names omit a version suffix. The saved `views` preset-set envelope and tile layouts use `version: 1`. Preset and controlled filters require native `RecordWhere` object syntax and have no filter-specific version. The UI Kit checks shape; the platform validates fields and operators. General read-path shorthand normalization is not part of the saved preset contract.

The source is a database metadata identity:

```tsx
const source: RecordSource = {
  appId: 'demo.people',
  kind: 'table',
  tableId: 'TBL000123',
}

const preset: ListPreset = {
  config: {
    tile: {
      detailFieldNames: ['team'],
      presentation: 'standard',
      subtitleFieldNames: ['role'],
      titleFieldName: 'display_name',
      version: 1,
    },
  },
  id: 'people',
  kind: 'list',
  orderBy: [{ direction: 'asc', fieldName: 'display_name' }],
  title: 'People',
}

// <ListView client={simple} source={source} preset={preset} onItemOpen={openRecord} />
```

The renderer verifies that the table belongs to `appId` before resolving its
schema or reading rows. Presets use stable SCL field names and contain view
presentation, sort, filter, and family configuration only. The host owns
authorization, field projection and formatting, server-side filtering and
sorting, bounded paging, and the final query. `custom_view.customization.views`
stores database-authored presets for platform Custom View routes; a Space may
instead pass a typed preset directly.

Preset icons are derived from `kind`. Tile icon IDs use a provider-qualified
name from `RECORD_VIEW_ICON_IDS`, such as `lucide:star`.

List, DataGrid, and Board include platform-owned filter controls. A Space may
pass the controlled filter pair `filter` + `onFilterChange` to synchronize that
view state; standalone ConditionBuilder/ConditionSummary components are not
public Space APIs. `onItemOpen` returns record identity only. `Board` is
read-only until the Space opts in with `onMoveRequest`; its callback receives a
validated record identity, lane field, and old/new enum lane. The Space persists the write through
`simple.records.open()` and its record handle, so Record Behaviors and
validation remain in force. Custom View routes persist with the existing
authorized platform update hook.

List, DataGrid, Board, and platform Inbox presets accept preset-level `orderBy` using
readable logical field names and `asc`/`desc` directions. For Board, this sorts
cards within each lane; `laneOrder` separately controls the order of lanes.

There is no per-record React render callback or arbitrary HTML contract. Each
view preset selects a platform-controlled declarative tile composition and
binds safe fields; the host retains typography, focus, theme, media delivery,
responsive behavior, and accessibility. A list tile may differ from the same
record's compact reference or future Board card because each surface owns its
layout choice.

### Collection callbacks, refresh, and host UI — implemented in the isolated upgrade worktrees

Managed List, DataGrid, and Board accept `toolbarActions`, `rowActions`,
`onSelectionChange`, and `refreshKey`. The host renders bounded action buttons,
while callbacks remain app code and receive identity-only references for selected
loaded records. Changing `refreshKey` invalidates this collection's record/count/
summary cache without remounting the view or discarding sort/filter state.
Platform Inbox uses the validated Inbox preset. Field detail is read-only. Full-record selection renders the authenticated RecordPage inside the platform Inbox's right-hand pane and uses the existing embedded-record protocol and draft guard.

`simple.ui.createRecord.open({ appId, tableName, defaults? })` opens the standard
platform form and resolves to the saved record reference or `null` on cancellation.
This is the only public API spelling for opening the standard creation dialog.
`simple.ui.panel.open({ kind: 'record', appId, tableName, recordId })` opens a
standard record (including its configured Record Space), while
`simple.ui.panel.open({ kind: 'space', space })` opens an app-owned Space, by name, for
custom workflows. Awaiting `panel.open()` settles when the panel closes (matching modal lifecycle),
resolving to `{ closed: true, id }`. `panel.close(id?)` closes a panel owned by that connection.
The drawer panel renders without overlapping header close buttons, allowing dismissal via backdrop
or Escape. These APIs require negotiated host UI transport and return `unavailable` only
when invoked without it. The host owns the visible source label, modal/panel
chrome, permission checks, mobile drawer, and session cleanup; arbitrary HTML,
remote URLs, or parent DOM access are not accepted by this contract.

Managed Space views reuse the host creation dialog through the private
managed-view bridge. List, DataGrid, and Board show New by default and refresh
after a record is saved. `showNewRecord` and `showHeader` control those actions
and headers on every component. Hiding the view header also hides its toolbar
controls; DataGrid column headings remain. Space headers and
pagination use edge-to-edge horizontal padding. This adds no duplicate form
API; record creation remains platform-owned.

The October 27 checkout exposed a base cross-repository mismatch: UI Fixture and
the platform used `standard`/`media`/`message`, `subtitleFieldNames`, avatar visuals,
`badgeStyle`, and native filters, while SDK source still validated seven older
presentations, a scalar subtitle, and `FilterExpression`. This coordinated change
aligns managed SDK props with the platform and copies the shared contract corpus.
Older FilterExpression decisions below are historical; the current UI Kit does not
export a second filter type, validator, or translator. Shipping requires the
platform and SDK/UI Kit to be released together.

An embedded Space does not need a record route to use the SDK. Record protocol negotiation is an optional capability of the general browser transport.

The connection also exposes the host-supplied context:

```ts
type SpaceContext
  = | { kind: 'app', applicationId: string, params?: NavigationParams, tenant?: Tenant, user?: User }
    | {
      kind: 'record'
      applicationId: string
      tableName: string
      recordId: string
      params?: NavigationParams
      tenant?: Tenant
      user?: User
    }
```

There is intentionally no inferred or `unknown` context variant. Context is descriptive information; `simple.capabilities` is the frozen snapshot of the host's negotiated features. `records.current()` exposes the shared primary record session where negotiated, independently of permission to own its form lifecycle, header, or tabs. Launch params are readable even without the URL-write protocol.

`user` and `tenant` name the signed-in viewer and the tenant in both context kinds, in the shapes an action's context uses (`User`, `Tenant` in `sdks/ts/src/types.ts`), starting with the host version that supplies them in `INIT_RPC`. Older hosts omit them and send no `applicationId` to a standalone Space; Spaces must handle absence explicitly, and the SDK supplies no fallback. Supplied text must be non-blank or initialization rejects with `SpaceProtocolError` code `invalid_response`. Identity enables viewer-specific queries such as assigned-task filtering; it is not a permission grant and does not alter host/server authorization.

## Ownership and security boundaries

| Owner         | Responsibility                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SDK           | Public types, request construction, response validation, snapshot immutability, structured client errors, and browser MessagePort adaptation.                      |
| UI Kit        | Supported managed presentation and header-action declarations; no form schema, editor registry, or workflow extension contract.                                    |
| Platform host | Handshake/origin checks, capability negotiation, record-session lookup, permission enforcement, Record Behavior execution, persistence, and GraphQL authorization. |
| Server        | Tenant, record, field, action, and data authorization; authoritative data validation and mutation enforcement.                                                     |
| Space author  | Rendering snapshots and errors, choosing permitted application-data operations, and calling record commands for record workflow writes.                            |

No presentation capability is an authorization boundary. The host and server validate every command and GraphQL operation.

## Public primitives and contracts

### Imports

```ts
import type { RecordHandle, RecordSnapshot } from '@simpleplatform/sdk/space'
import { connect } from '@simpleplatform/sdk/space'
```

### Connection and primary record

```ts
const simple = await connect({ targetOrigin })
const record = await simple.records.current()

await record.update({ first_name: 'Ada' })
const result = await record.submit()
const snapshot = record.snapshot()
```

`record.update()` stages completed field values and returns the host's new snapshot. `record.submit()` runs the canonical platform workflow and returns `{ ok, snapshot }`; expected validation failures are results rather than bypassable client state.

`simple.records.current()` is the sole route-current-record API (`simple.record()` is removed completely).
Use `simple.records` for both the route-owned record and independently opened
sessions.

### Open another record session

```ts
const related = await simple.records.open({
  appId: 'com.example.crm',
  recordId: 'CON000123',
  tableName: 'contacts',
})

await related.update({ status: 'active' })
const result = await related.submit()
```

`appId`, `tableName`, and `recordId` are required. `appId` distinguishes
same-named tables across applications; it does not grant access. The host
resolves the exact target using the current user's existing authorization and
returns the same generic `target_unavailable` error for missing and
inaccessible records.

The host creates the managed form and `RecordSession` through its existing
record loading path. Each session owns its field state, behavior execution,
errors, pending documents, and submit lifecycle. The SDK deduplicates
concurrent and repeated opens of the same target within one connection and
returns the same live `RecordHandle`. The host keeps opened sessions for the
Space connection and disposes all of them when that connection ends. There is
no per-record close method; unmounting UI does not end the session.

Opening the exact route target rejects with `SpaceProtocolError` code
`already_current`; use `simple.records.current()` for that record. The
host aborts pending opens when the Space connection ends.

Each handle's `submit()` persists one record independently. The SDK provides
no atomic multi-record submission or implicit save ordering.

In the embedded Space document, `connect()` sets the root element's
`overscroll-behavior-y` to `none`. This suppresses vertical edge bounce at the
document boundary while leaving normal page and nested-element scrolling
available. No host protocol or public option is needed because only code inside
the cross-origin Space document can control its root viewport.

### Open a platform page

`simple.navigation.open()` takes a typed destination, in both record and
standalone Spaces and without protocol negotiation. The forms are in
`sdks/ts/README.md` under "Typed platform navigation and URL-synced params".
The SDK checks the destination, then posts `NAVIGATE_REQUEST` with
`{ destination, target, url }` on the Space MessagePort. A `space` destination
has no `url`, because the host resolves the Space's name. The call returns
`void` after posting and the host sends no reply. The SDK rejects non-HTTPS
connected origins with `unavailable`, because the host accepts only HTTPS
navigation targets.

`target` defaults to `'same-tab'`. The host checks every address again:
`'same-tab'` stays on the host's own origin, and an outside address opens only
in a new tab, with `noopener,noreferrer`, when the Space lists it under
`permissions.links`.

### Managed React record form — implemented locally

```tsx
import { RecordForm } from '@simpleplatform/ui-kit/react'

<RecordForm record={record} />
```

`RecordForm` renders the complete Simple form as-is. It is the supported path
for reusing complex form UI in a Record Space. It intentionally does not expose
form schemas, field metadata, editor replacement, document/reference/secret
workflows, or Record Behavior scheduling. Developers who need custom controls
continue to use the record commands above.

The first-party platform uses the same private form shell through an internal
adapter. Its rich field editors remain platform-owned and are projected into
the shell; this does not add a public renderer or editor-registry API.

### Managed React record activity — implemented locally, pre-release

```tsx
import { RecordActivity } from '@simpleplatform/ui-kit/react'

<RecordActivity record={record} />
```

`RecordActivity` accepts a route-owned or opened `RecordHandle` and
loads the host private UI runtime element. Audit and note operations stay inside
that runtime and use the existing GraphQL and decrypt bridges; the UI Kit adds
no public Activity data API, capability, or wire operation. The component is
covered by the local fixture `0.0.2-local.36` and is not a general release.

### Space header actions — implemented, pending reviewed release

```ts
simple.ui.header.actions.set([
  {
    icon: 'phone',
    id: 'start-call',
    label: 'Start call',
    onClick: async () => startCall(),
    type: 'primary',
  },
])
```

`actions.set()` replaces active System View Actions for the mounted Record
Space. It accepts actions in display order; callback promises automatically
drive platform-rendered button loading. `actions.set([])` intentionally shows no
Space actions, and iframe teardown restores the persisted View Actions. The
platform retains Delete, recovery, navigation, and other overflow controls.

There is no separate header submit protocol: a callback calls `record.submit()`
when it needs to submit the route record. The SDK enables this operation only
when the host confirms `protocols.header: 1`; current app and embedded Space
hosts do not grant it.

### Platform toast notifications — implemented locally

```ts
simple.ui.toast.show({
  description: 'Your changes are ready.',
  title: 'Saved',
  variant: 'default', // optional; 'default', 'destructive' or 'success'
})
```

This capability is available to standalone and record Spaces, independently of
record access. The SDK sends only plain text and a supported variant through
the negotiated `toast` protocol; title and description are limited to 160 and
1,000 characters. The platform validates the message and invokes its existing
toast presenter. Toast rendering, theme, React content, and action callbacks
remain platform-owned.

### Space tabs — implemented

```ts
const { selectedTabId } = await simple.ui.tabs.set({
  onChange: (tabId) => {
    // iframe-local callback triggered when active tab changes
  },
  tabs: [
    { default: true, icon: 'layout-dashboard', id: 'overview', title: 'Overview' },
    { badge: 3, icon: 'message-square', id: 'messages', title: 'Messages' },
  ],
})

await simple.ui.tabs.select('messages')
```

The Space offers `protocols.tabs: [1]` in `SPACE_READY`. When the host confirms `protocols.tabs: 1` in `INIT_RPC`, the tabs bridge is enabled. Record Spaces can receive it on a page or in a panel; app and embedded Spaces do not. Otherwise `simple.ui.tabs.set` and `simple.ui.tabs.select` reject with `SpaceProtocolError` code `'unavailable'`.

Wire messages:

- Registration: versioned request `operation: 'ui.tabs.set'` carrying `payload: { tabs: WireTab[] }`. Wire tab format: `{ id: string, title: string, default?: true, icon?: string, badge?: string | number }`. The requestId acts as the registration identity (`registrationRequestId`). The host acknowledges with `SPACE_PROTOCOL_RESPONSE` containing `result: { selectedTabId: string | null }`. The `onChange` callback is required and is not invoked on the initial registration response.
- Selection: versioned request `operation: 'ui.tabs.select'` carrying `payload: { registrationRequestId: string, tabId: string }`. The host acknowledges with `SPACE_PROTOCOL_RESPONSE` containing `result: { selectedTabId: string }`. Programmatic selection reaches the `onChange` callback once after host acknowledgement/event, deduplicating the response and event. Calling `select()` with the already-active tab resolves immediately without sending a wire message.
- Host selection event: canonical type `SPACE_UI_TABS_SELECTION_CHANGED` carrying `{ registrationRequestId: string, selectedTabId: string }` delivered over the MessagePort. When received, the SDK routes the event to `onChange(tabId)` if `registrationRequestId` matches the active registration.
- Validation bounds: up to 32 tabs; an empty declaration clears the tab strip and returns `selectedTabId: null`. IDs match `^[a-z0-9][a-z0-9_-]{0,63}$`; titles are non-blank and at most 80 characters; text badges are non-blank and at most 20 characters; numeric badges are finite non-negative integers; icons are kebab-case Lucide icon names. Multiple defaults and duplicate IDs are rejected. If no tab specifies `default: true`, the first tab defaults to active.
- Bound and timeouts: Requests are bounded by `DEFAULT_TABS_TIMEOUT_MS = 10_000` (10 seconds), after which they reject with `timeout`.
- Superseded registrations: When `set()` begins, the pending registration identity and callback are installed immediately and events from older registrations are dropped. Only the latest acknowledged registration commits its selected state. Late responses from older sets are ignored. Callback errors are caught so transport delivery is never interrupted.

### Flexible application data

```ts
const users = await simple.data.query<{ users: Array<{ id: string }> }>(
  `query Users { users: dev_simple_system__users(limit: 10) { id } }`,
)

await simple.data.mutate(
  `mutation CreateNote($body: String!) { insert_demo__note(object: { body: $body }) { id } }`,
  { body: 'Follow up.' },
)
```

`simple.data` is a supported, first-class capability for separately authorized application data. A write to the record managed by a form must use `record.update()` and `record.submit()` so behavior, validation, documents, and shared header state remain intact.

### Tasks

```ts
const { task } = await simple.tasks.create({
  assignedToId: 'USR000005', // optional; defaults to the creator
  input: { packet: 'DOC000001' }, // JSON object typed by the task type
  taskTypeId: 'TTY000003',
  title: 'Review the contract packet',
})

const { messageId, taskRevision } = await simple.tasks.reply({
  content: 'Approved.',
  inReplyToMessageId: 'MSG000006', // optional
  taskId: task.id,
})
```

The wire operations are `task.create` (payload `{ title, taskTypeId, input, assignedToId? }`, result `{ task: { id, status, revision } }`) and `task.reply` (payload `{ taskId, content, inReplyToMessageId? }`, result `{ messageId, taskRevision }`). `status` is the platform task status: `queued`, `in_progress`, `waiting`, `completed`, `cancelled`, or `failed`.

The task contract agreed with the host and server:

- `input` is a JSON object (`JsonObject`), never `null`, an array, or a scalar. The SDK refuses anything else before sending, with `invalid_request`.
- `assignedToId` is optional. The host passes it to the task service as `assigned_to_id`, which assigns the task to that user; it must be an existing user in the tenant, or the create is refused with `TASK_ASSIGNEE_INVALID` (see _Task refusals_ below). Left out, the task is assigned to its creator.
- Typed input is limited to 32,768 encoded bytes and depth 64 (data-model §4.1, TASK-D27) for every input other than the Ally `{ request }` shape, which keeps its existing limit. A task type with no input schema (`null`, absent, `{}`, or `true`) skips schema validation, but the limits still apply. The server enforces these limits; the SDK does not duplicate them.
- A refusal from the task service reaches the Space as `SpaceProtocolError` code `task_rejected`, with the service's error unchanged in `details` (see _Task refusals_ below).
- A `task.reply` retry reuses the pending message the host retained for the same task and intent instead of posting twice.

#### Task refusals

When the task channel refuses a `task.create` or a `task.reply`, the host answers a `SPACE_PROTOCOL_RESPONSE` whose `error` is `{ code: 'task_rejected', message, details }`. `message` is the channel's message and `details` is the channel error exactly as the channel sent it: `{ code, category, message, pointers, details }`. The host adds, drops, and renames nothing, and neither does the SDK: `readResponse()` in `sdks/ts/src/space/core.ts` constructs `SpaceProtocolError` from the response's `error` as received, so `error.code` is `task_rejected` and the channel's reason is `error.details.code`. The host side is `respondTaskError()` in `apps/platform_web/lib/space-runtime/service-protocol-handler.ts` of the platform repository; the platform documents the same payload in `architecture_history/record-space.md` §6.5 there, and the channel contract in `apps/simple_ai/docs/contracts/task-channel-api.md` section 10 (decision D-304, amending D-131).

Every channel refusal arrives this way, whatever its code, and `details.category` says whether the Space may send the request again. A `validation` refusal is final: `createTask()` in `apps/platform_web/lib/tasks/task-client.ts` drops the create it had retained for a retry when `isDefinitive()` in `channel-commands.ts` classifies the code as definitive, so the Space must correct the request before sending it again. A `runtime` refusal (`TASK_RUNTIME_UNAVAILABLE`, `TASK_RUNTIME_TIMEOUT`, `TASK_RUNTIME_BUSY`, `TASK_RUNTIME_REMOTE_FAILURE`) says the task service did not answer, not that the request was wrong. The host keeps the pending create, so a `task.create` with the same arguments resends it under the same task id instead of creating a second task. A create's title, input, and assignee are refused with these `validation` codes:

| `details.code`          | When                                                                                  | `details.pointers`                                 | `details.details`                   |
| ----------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------- |
| `TASK_INPUT_INVALID`    | The input fails its task type's input schema                                          | Each issue's instance pointer under `/input`, once | `{ errors, truncated }`             |
| `TASK_INPUT_INVALID`    | The title is longer than 255 characters, or the input is nested deeper than 64 levels | `/title` or `/input`                               | `{}`                                |
| `TASK_INPUT_TOO_LARGE`  | The input encodes to more than 32,768 bytes                                           | `/input`                                           | `{ measured_bytes, allowed_bytes }` |
| `TASK_ASSIGNEE_INVALID` | `assignedToId` is not an existing user in the tenant                                  | `/assigned_to_id`                                  | `{}`                                |

- `errors` holds at most 50 issues sorted by instance pointer, and `truncated` is `true` when more existed. Each issue is exactly `{ code, instance_pointer, schema_pointer }` and never carries the value.
- `instance_pointer` is relative to the input; `pointers` carries the `/input` prefix. `schema_pointer` locates the schema object that holds the failed keyword, so a `required` issue sits at the object that lacks the member and does not name the member.
- Pointers name the members of the channel command, so the assignee is `/assigned_to_id`, not the SDK's `assignedToId`.

A task type whose input schema is `{ type: 'object', properties: { amount: { type: 'integer' } }, required: ['job_id'], additionalProperties: false }`, given the input `{ amount: 'seven hundred', note: 'a private note' }`, answers:

```json
{
  "type": "SPACE_PROTOCOL_RESPONSE",
  "response": {
    "ok": false,
    "protocol": 1,
    "requestId": "request-1",
    "error": {
      "code": "task_rejected",
      "message": "The task input is invalid.",
      "details": {
        "code": "TASK_INPUT_INVALID",
        "category": "validation",
        "message": "The task input is invalid.",
        "pointers": ["/input", "/input/amount", "/input/note"],
        "details": {
          "errors": [
            { "code": "required", "instance_pointer": "", "schema_pointer": "" },
            { "code": "type", "instance_pointer": "/amount", "schema_pointer": "/properties/amount" },
            { "code": "boolean_schema", "instance_pointer": "/note", "schema_pointer": "/additionalProperties" }
          ],
          "truncated": false
        }
      }
    }
  }
}
```

The input `{ notes }` holding 32,769 characters, which encodes to 32,781 bytes, answers `details` of `{ "code": "TASK_INPUT_TOO_LARGE", "category": "validation", "message": "The task input is too large. Shorten the request or split the work into more than one task.", "pointers": ["/input"], "details": { "measured_bytes": 32781, "allowed_bytes": 32768 } }`. An assignee who is not a user answers `details` of `{ "code": "TASK_ASSIGNEE_INVALID", "category": "validation", "message": "The task assignee is invalid.", "pointers": ["/assigned_to_id"], "details": {} }`.

`test/space-task.test.mjs` checks that each of these refusals, and a 50-issue refusal with `truncated: true`, reaches `SpaceProtocolError.details` deep-equal to what the host sent. `test/space-browser.test.mjs` sends the response above verbatim over a real `MessageChannel`.

### Actions

```ts
const result = await simple.actions.run<AttachResult>(
  'document-attach', // the name alone; the host adds the Space's own app
  { document_id: 'DOC000001' }, // any JSON value
  { timeoutMs: 120_000 }, // optional
)
```

The wire operation is `action.run`, with payload `{ action, input, timeoutMs? }` and result the action's JSON result, as returned. It is negotiated by its own `protocols.action` key.

The action contract agreed with the host:

- `action` is the action's name within the Space's own app, matching `/^[a-z0-9][a-z0-9-]*$/`, so it holds no `/`. The host binds the app id of the iframe's own app and runs `{ logic: "<app id>/<action>", payload: input }` through the platform's server-logic path with the user's session. The Space never names an app, so it can run only its own app's actions. The SDK refuses a name outside the pattern before sending, with `invalid_request`.
- `input` is any JSON value. The SDK refuses anything else, `undefined` included, with `invalid_request`.
- `timeoutMs` is optional. The host uses 60,000 when it is absent, accepts 1,000 to 1,200,000, refuses anything else with `invalid_request`, and aborts the server call at the timeout. The SDK checks only that it is a finite number, and sends it only when the caller gives one. It waits for the host's answer until 5,000 ms after the timeout (the default when none is given), then rejects with `timeout` and aborts the transport's wait, so a run whose answer never comes still ends and is not kept pending.
- The host answers `invalid_request`, `unsupported_protocol`, `unavailable` (it cannot run actions), `timeout` (it aborted at `timeoutMs`), `action_failed` (the server answered with a status other than 2xx or with an error result), or `network` (the request could not be made). For `action_failed`, `details` is `{ status, body }`: the HTTP status and the response body as parsed JSON, or `null` when it was not JSON. The exported `ActionFailedDetails` types it.

`test/space-action.test.mjs` checks the envelope, the name, input, and option checks, that each host answer reaches `SpaceProtocolError` with its code, message, and details unchanged, and when the SDK's own wait ends. `test/space-browser.test.mjs` sends an `action_failed` response verbatim over a real `MessageChannel`, and ends a run with `timeout` after the host closes its port.

### Errors and lifecycle

- `SpaceProtocolError` represents malformed, invalid, unsupported, unavailable, denied, or closed record, task, and action protocol operations.
- `SpaceProtocolError.details` is whatever the host sent, unchanged. For `task_rejected` it is the task channel's error, `{ code, category, message, pointers, details }` (see _Task refusals_). For `action_failed` it is `{ status, body }` (see _Actions_).
- `SpaceDataError` represents unavailable/closed data transport or a host GraphQL failure.
- Opened record sessions belong to the Space connection; internal MessagePort teardown cancels pending opens and disposes all secondary sessions.

## Code and package layout

```text
simple-sdks/
├── architecture_history/
│   └── space-sdk.md
├── sdks/space-ui/
│   ├── src/contracts/views.ts   versioned sources, filters, layouts, presets, and callbacks
│   ├── src/react/record-view.tsx React adapters over the private host renderer
│   ├── src/react/record-bridge.ts SDK-created client bridge access
│   └── test/record-views.test.mjs public contract and adapter tests
└── sdks/ts/
    ├── src/space/core.ts        public transport-neutral client and contracts
    ├── src/space/index.ts       browser MessagePort adapter and public entry
    ├── test/space-record.test.mjs
    ├── test/space-task.test.mjs
    ├── test/space-action.test.mjs
    ├── test/space-browser.test.mjs
    ├── package.json             explicit ./space export
    └── README.md                public usage guidance
```

## Delivery plan and stopping points

1. **Primary record read bridge — complete.** Negotiate protocol v1, open the current record, validate opaque handles, and expose immutable snapshots.
2. **Primary record update and submit — complete.** Use host-owned behavior and persistence sequencing; validate field/form feedback and header parity.
3. **Unify package and flexible data access — complete.** Publish the `@simpleplatform/sdk/space` subpaths, provide `simple.data`, and prove the deployed fixture can make a safe read without regressing the record API.
4. **Tasks — implemented locally.** Negotiate `protocols.task`, send `task.create` / `task.reply`, and contract-test envelopes, input checks, and result validation. Managed RecordForm document operations remain private to the UI Kit/platform integration.
5. **Actions run by the host — SDK side complete.** Negotiate `protocols.action`, send `action.run` with the action's name alone, and contract-test the envelope, the name, input, and timeout checks, and the pass-through of every host answer. The host side is a separate platform change.
6. **Secondary record sessions — implemented locally.** `simple.records.open({ appId, tableName, recordId })` returns a `RecordHandle` using a host-owned loader, authorization path, opaque session registry, and managed form. Sessions are disposed with the Space connection. SDK, host protocol, document binding, concurrent-open, cancellation, and fixture coverage are present; release checks remain.
7. **Managed RecordForm — renderer boundary complete locally; capability parity in progress.** Extracted the shared private React renderer and layout, kept SDK renderer and transport details private, exposed only `<RecordForm record={record} />`, and made the platform form and iframe runtime use the same renderer artifact. Document, secret, and reference side-effect adapters still require end-to-end verification before this step is release-complete.
8. **Record-Space header actions — complete locally.** Implemented `simple.ui.header.actions.set(actions)` with opaque iframe callbacks, platform-rendered loading, controlled `loading` / `disabled`, persisted View-Action override semantics, and teardown restoration.
9. **Platform toast notifications — implemented locally.** Negotiate the `toast` capability independently of record context and expose `simple.ui.toast.show()` as a plain-text request to the platform-owned toast presenter.
10. **Production bridge migration — inventory complete; capability work required.** The copied-bridge inventory below identifies the supported migration groups and the intentionally deferred capabilities that currently block end-to-end rewrites. Do not retire copied bridge code before its needed replacement ships and a per-Space rollback plan is approved.
11. **Public portal transport — not started.** Add a server-issued portal session adapter that exposes the same contracts under portal-specific capability grants.
12. **Record-Space tabs — complete in the SDK workspace.** Implemented `simple.ui.tabs.set({ tabs, onChange })` and `simple.ui.tabs.select(tabId)` with `protocols.tabs: [1]`, bounded acknowledgement, input/response validation, canonical event routing via `SPACE_UI_TABS_SELECTION_CHANGED`, and registrationRequestId correlation for superseded registrations. SDK contract and MessageChannel tests pass; the host implementation and integrated fixture are maintained in their respective repositories.
13. **Managed RecordActivity — implemented locally, pre-release.** Exposed `<RecordActivity record={record} />` from `@simpleplatform/ui-kit/react`; it mounts the private `<simple-record-activity>` element, uses the existing host GraphQL/decrypt bridges without adding protocol operations, and is integrated into the local fixture. Chrome validation of Activity reads/note posting, tab-scoped mounting, and standard platform form/Activity behavior is recorded below.
14. **Managed record views — implemented in the coordinated worktrees; publication remains gated.** Typed database-backed List, DataGrid, and Board with built-in filters are available through the React UI Kit entry point. Platform Inbox remains available through platform Custom Views; Inbox is not a Space component. Standalone ConditionBuilder/ConditionSummary remain private. The host validates table ownership and preset fields, and Board persistence uses the explicit app callback and managed record sessions. Current contract, validation evidence, and release gates are maintained in simple/architecture_history/space-views.md.

15. **Signed-in viewer identity — SDK side implemented locally.** Expose the host-supplied optional `user` and `tenant` on both `SpaceContext` kinds, in the shapes an action's context uses, through the existing initialization validation path. Cover record and standalone identity, older-host absence, and malformed values.

Every step ends with focused automated contract tests and a browser checkpoint before the next public capability is added.

## Production copied-bridge migration inventory

**Inventory date:** September 20, 2026

The repository contains 13 copied `src/lib/simple.ts` iframe bridges. Twelve
are byte-for-byte identical and are imported only by their application's entry
point to load tenant CSS from `simple.branding.theme`. The remaining
`blinkin-administration` bridge additionally provides arbitrary GraphQL,
secret decryption, and parent-frame navigation.

| Group                | Spaces | Current copied capabilities                                   | Public replacement today                              | Migration decision                                                                                                                                                                                       |
| -------------------- | -----: | ------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme-only templates |     12 | `loadTheme()` reads and injects arbitrary tenant CSS          | None                                                  | Blocked intentionally by the standard-variable/theme project. Do not remove these bridges: doing so would silently drop tenant branding.                                                                 |
| Blink administration |      1 | `query`, `mutate`, `decrypt`, `navigateInParent`, `loadTheme` | `simple.data.query()` and `simple.data.mutate()` only | Blocked as an end-to-end migration. A partial replacement would leave two competing owners of the iframe handshake/MessagePort and retains the same copied bridge for decryption, navigation, and theme. |

### Affected Spaces

- `com.hiranigroup.workspace`: `executive-dashboard`, `land-surveying`
- `com.newera.workspace`: `field-ops`, `field-ops-worker`, `onboarding`,
  `onboarding-employee`, `payroll-hub`, `vendor-ap`, `workforce-matrix`
- `com.unitedfacade.workspace`: `construction-leads-management`,
  `construction-project-management`, `executive-pulse`
- `dev.simple.blinkin`: `blinkin-administration`

### Required migration order

1. **Theme transport first.** Deliver the already-planned standard
   `--simple-*` variable snapshot from the host. Migrate the twelve
   theme-only Spaces as one bounded, no-data-contract wave. Keep their
   existing CSS consuming variables; remove only the raw-settings query and
   copied bridge after deployed visual parity and rollback checks pass.
2. **Navigation and vault-decryption capability decisions.** Decide whether
   each should become a narrow public SDK namespace. They must not be
   reintroduced as generic raw MessagePort access. The Blink Space requires
   both before its copied bridge can be removed.
3. **Blink administration migration.** Once all of its capabilities have
   supported replacements, replace its local bridge with one `connect({ targetOrigin })`
   client, migrate GraphQL uses to `simple.data`, then browser-validate
   queries, mutations, secret access, navigation, tenant theme, error paths,
   and rollback before deleting `src/lib/simple.ts`.

### Guardrails

- Do not change a production Space merely because its GraphQL calls can map to
  `simple.data`; the legacy bridge owns one shared handshake and cannot safely
  coexist with a second client for unsupported operations.
- Do not make arbitrary CSS injection, generic MessagePort access, or broad
  parent navigation public merely to speed migration.
- Each migration wave needs a pinned SDK/UI package version, a pre-deploy
  browser checklist, and a rollback by restoring the prior Space asset
  version. No copied bridge is removed until the affected Space passes its
  own tests and a deployed tenant check.

## Validation and rollout

- Build and typecheck `@simpleplatform/sdk` before consuming it from a Space fixture.
- Contract-test request envelopes, response validation, immutable snapshots, record results, data-request multiplexing, and structured bridge failures.
- Build and test the internal `record-protocol` fixture against the current local SDK package.
- Deploy the fixture to the internal local tenant and verify the platform header/body boundary, `simple.data.query()` success, staged record update, default-view recovery, and browser console/network health.
- Verify managed `RecordActivity` in the deployed fixture, including feed reads, note posting, Activity-tab unmounting, and the default platform form/Activity path.
- For managed views, run UI Kit contract/adapter tests, Space app tests/build, platform route/data/table/filter tests, and CLI scaffold tests. In the browser verify the table source resolves, Space List/Table/Board presets load while Inbox presets are skipped, platform Inbox presets render on platform routes, filter state is preserved correctly, narrow DataGrid avoids horizontal page overflow, and an opted-in Board move survives reload.
- Keep GraphQL mutation browser checks out of the fixture when a contract test proves serialization; browser validation should not create fixture data unnecessarily.
- Migrate production Spaces only after a written capability-by-capability migration plan and rollback path.

## Risks and open questions

### Risks

- **Record workflow bypass:** Documentation and SDK examples must keep record writes on handles from `simple.records`; host enforcement remains authoritative.
- **Transport drift:** New transports must satisfy existing contract tests rather than change the public client shape.
- **Copied bridge migration:** Production Spaces use more capabilities than data access. Removing bridge handlers before a migration inventory would cause customer regressions.
- **Versioned asset mismatch:** Deployment manifests must be built after their app version is written; otherwise the host can resolve a Space asset path that was never uploaded.

### Open questions

1. Which data operations will a future portal session permit, and how are those scopes declared per Space?
2. When a reliable event source exists, what ordering and replay contract should a subscription API provide?
3. Which remaining non-record bridge capabilities—navigation, decryption, documents, AI, and theme—need first-class SDK namespaces before production Space migration begins? Signed-in viewer identity is exposed through `SpaceContext.userId` as of 2026-10-21; no identity namespace is required for this step.
4. ~~What release lanes and compatibility policy will govern published `@simpleplatform/sdk/space` versions?~~ Answered 2026-10-08: see "Release the Space SDK in the TypeScript SDK's lane" below.
5. Should a `required` schema issue name the member that is missing? Today it sits at the object that lacks the member (`instance_pointer: ""`, pointer `/input`), so a Space cannot tell which member to ask for. Naming it would change the issue format in `apps/simple_ai/lib/simple_ai/tasks/json_schema.ex` in the platform repository.

## Decision history

### 2026-10-08 — One naming for commit scopes, and a check that holds it

- **Decision:** A commit's scope names its package the way the other SDKs already did: `sdk-ts`, `sdk-rust`, and now `sdk-space` for the Space SDK and `sdk-ui` for the UI Kit, beside `repo`, `deps` and `deps-dev`. A scope is required and a commit carries one. `commitlint.config.cjs` holds the lists; the `commit-msg` hook refuses a message before the commit exists, and the "Commit convention" check refuses a pull request title, which a squash merge writes to `main`.
- **Reason:** The release lanes choose a version and write a changelog from the subject. The Space SDK and the UI Kit were committed under `space-sdk` and `space-ui`, names the lanes did not read, and nothing stopped it.
- **Boundary:** The lanes read the two old names until SDK 3.0.0 and the kit's 0.1.0 were tagged, because those releases were computed from commits that carry them. Both were then removed from `release.yml`; the rules refuse them for any new commit.

### 2026-10-08 — Give the UI Kit its own release lane

- **Decision:** `@simpleplatform/ui-kit` (`sdks/space-ui`) is versioned and published by a third lane in `release.yml`, built like the other two: versions from `v<version>-kit` tags over `sdks/space-ui`, commits under the scope `sdk-ui` (written `space-ui` before the `sdk-` names were agreed; the lane read both until the first release was tagged), a build-and-test job, a changelog, and a publish that waits for a deployment review. It is below 1.0 and follows the crate's rule: a `feat` or a `!` raises the minor, and 1.0.0 needs the subject `(sdk-ui) declares the API stable`.
- **Reason:** Until now nothing published the kit, so every Space took it by folder path beside a built checkout of this repository, and could not build anywhere else.
- **Boundary:** The kit is a second package on npm and is published with npm's token, so its publish job shares the `npmjs.org` environment and queue with the SDK's: on a run where both changed, one approval releases both. Its peer range names the SDK it needs (`^3.0.0`) and also `0.0.0`, the unversioned SDK of this workspace, so a folder link still installs cleanly.

### 2026-10-08 — Release the Space SDK in the TypeScript SDK's lane

- **Decision:** `@simpleplatform/sdk/space` has no lane of its own. It ships in `@simpleplatform/sdk` and is versioned by that package's lane in `release.yml`, which now reads the scope `space-sdk` beside `sdk-ts`: a `feat` under either is a minor, and the changelog lists both. A major is still cut only by a commit subject that says `(sdk-ts)!: release the next major`. Version 3.0.0 is that release; its upgrade note is in `sdks/ts/README.md`.
- **Reason:** One package has one version. Read as `sdk-ts` alone, every Space SDK feature after 2.5.0 counted as a patch and was missing from the changelog, and one of those changes renamed how a Space connects (`connectSpace` to `connect`). A patch carrying that rename would have reached every app on `^2.5.0` at its next install.
- **Compatibility:** each Space call that needs host support says what it does on a host without it (`unavailable`, or ignored for `navigation.open`). The UI Kit (`sdks/space-ui`) is a separate package and is not released by this lane.

### 2026-10-07 — Keep the platform's navigation target names

- **Decision:** `NavigationTarget = 'same-tab' | 'new-tab'`, optional, default `'same-tab'`. The SDK sends the value to the host unchanged and refuses any other value, the browser's `_self` and `_blank` included.
- **Reason:** The host's `NAVIGATE_REQUEST` message has carried `same-tab` and `new-tab` since May 2026. Using the same names in the public API leaves that contract untouched and gives one set of names from a Space to the platform page, with no mapping in between. The names say where a platform page opens, not which browsing context a link uses, so a later target a browser has no name for (a popup, the developer studio) fits beside them.
- **Considered and not taken:** the browser's `_self` and `_blank` as the public names, mapped to the host's names inside the SDK. That put two sets of names on one message and tied the public API to link targets, which cannot name a platform-only target. Renaming the host's values instead would have broken a message that already exists.

### 2026-10-07 — Add standalone host-page navigation

- **Decision:** Expose `simple.navigation.open({ path, target? })` from the Space client and post the host's existing `NAVIGATE_REQUEST` envelope over the connected MessagePort. Default `target` to `same-tab`; support `new-tab` without protocol negotiation.
- **Reason:** A sandboxed Space cannot navigate reliably through ordinary links, while applications should not copy the SDK's private MessagePort bridge to reach another platform page.
- **Boundary:** The SDK accepts only a single-slash host-relative path, builds the URL from the explicit connected host origin, and refuses non-HTTPS origins as `unavailable`. This is a one-way request that returns `void`; the SDK cannot confirm host handling or the resulting navigation. Existing hosts without the handler may ignore it.

### 2026-08-09 — One package with explicit environment subpaths

- **Decision:** Consolidate the embedded Space APIs into `@simpleplatform/sdk/space` and `@simpleplatform/sdk/space/browser`; keep the package root Action/WASM-only.
- **Reason:** Developers install one SDK while explicit imports prevent accidental browser/Action runtime mixing.
- **Supersedes:** The staging `@simple/sdk` package and the public `simple.page.primaryRecord()` naming.

### 2026-08-09 — Small noun-led Space API

- **Decision:** Use `simple.records` for behavior-aware form records and `simple.data` for flexible authorized application data. The primary-record entry point is `simple.records.current()`.
- **Reason:** The names tell a developer which contract to choose without a deep hierarchy or duplicate aliases.

### 2026-08-09 — Record lifecycle remains host-owned

- **Decision:** Expose immutable snapshots plus `update()` and `submit()` for the current record; do not expose subscriptions, public `dispose()`, or `close()` for it.
- **Reason:** The host owns the route session and Simple does not yet have a reliable live-event source. Secondary lifecycle starts only with secondary records.

### 2026-08-09 — Preserve flexible data access in the unified SDK

- **Decision:** Provide `simple.data.query()` and `simple.data.mutate()` through the existing secured GraphQL MessagePort bridge, mapping failures to `SpaceDataError`.
- **Reason:** It is a useful first-class capability and gives existing Spaces a migration path away from copied bridge clients without adding a parallel transport.
- **Boundary:** This does not authorize bypassing the form record workflow; record-form writes remain `record.update()` and `record.submit()`.

### 2026-08-09 — Portal compatibility is transport-level, not API-level

- **Decision:** A future public portal uses a server-issued, capability-scoped transport that implements the same Space client contracts.
- **Reason:** The public API remains portable while portal authentication, routing, and authorization stay server controlled.

### 2026-08-09 — Secondary records start with host ownership, not a speculative SDK method

- **Decision:** Do not add `simple.records.open()` until the platform has an internal per-Space session registry plus a real host loader that creates fully configured, independently submit-capable record sessions. The registry is an internal platform concern; it does not widen the public SDK yet.
- **Reason:** An opaque handle is only meaningful when the host owns its authorization, behavior, persistence, and cleanup lifecycle. Publishing `open()` earlier would either create an incomplete contract or duplicate React form orchestration in the browser API.
- **Implementation and validation:** The internal registry now accepts loader-owned session options, creates only secondary handles, keeps each session and submit adapter isolated, refuses to close the primary route handle, and disposes all owned sessions on iframe teardown. Focused host/runtime tests pass. It remains entirely internal: no SDK method or browser GraphQL loader was added.

### 2026-08-09 — Freeze the foundation SDK at the primary-record contract

- **Decision:** Ship only `simple.records.current()`, `record.update()`, `record.submit()`, and `simple.data.query()` / `simple.data.mutate()` in the foundation release. Defer `simple.records.open()` and `record.close()`.
- **Reason:** The primary-record contract is browser-validated and useful on its own. Secondary records require a separate authorization, document, Activity, and lifecycle rollout that should not delay or complicate the foundation.
- **Boundary:** Retain internal registry/loader work as unpublished preparation. Do not add protocol messages, browser SDK methods, examples, or migration guidance for secondary records until the work is explicitly resumed.

### 2026-08-09 — Report embedded Space height without widening the public API

- **Decision:** After the existing v1 handshake succeeds, `connectSpace()` automatically reports the iframe document height to its parent and observes later size changes when `ResizeObserver` is available.
- **Reason:** On record pages the host can let the iframe grow to its contents and keep a single platform-owned page scrollbar. Authors do not need a new API call, and standalone iframe hosts can ignore the report.
- **Boundary:** The report is a small postMessage layout signal, not a record protocol operation or public SDK capability. It is sent only to the already configured parent origin, deduplicates unchanged sizes, and does not change `simple.records` or `simple.data`.
- **Validation:** The browser bridge contract test covers the initial report, and package build/tests pass.

### 2026-08-10 — Keep iframe sizing outside the Space SDK

- **Decision:** Remove automatic content-height reporting from `connectSpace()`.
- **Reason:** The record host now gives its iframe a flex-sized remaining viewport below the platform header, so browser CSS—not a cross-origin postMessage signal—controls the iframe size. This removes an SDK responsibility that is neither a Space capability nor needed by the handshake.
- **Boundary:** A Space still controls its own document scrolling within the iframe. No public API or record/data transport behavior changes.
- **Supersedes:** The 2026-08-09 content-height reporting decision.

### 2026-08-10 — Make standalone Space transport the SDK baseline

- **Decision:** `connectSpace()` succeeds for every embedded Space with a valid MessagePort. Record protocol negotiation is optional: `simple.data` works with the general bridge, and `simple.records.current()` throws `SpaceProtocolError` code `unavailable` only when the host did not provide a route-owned record session.
- **Reason:** Data-only dashboards, tools, and future portal surfaces should use the same published SDK rather than retain copied bridge clients. An optional record capability must not make otherwise supported SDK functions unavailable.
- **Boundary:** Browser bootstrapping still requires an embedded browser and a valid host MessagePort. The SDK does not invent a record session for standalone Spaces, and record writes remain behavior-aware record commands whenever a record session exists.

### 2026-08-10 — Return explicit host context from every Space connection

- **Decision:** `connectSpace()` returns `simple.context`, a discriminated `SpaceContext` supplied by the host in the `INIT_RPC` handshake. Its only allowed variants are `standalone`, `list`, and `record`; list provides `applicationId` and `tableName`, while record also provides `recordId`. Missing or malformed context rejects the connection with `SpaceProtocolError` code `invalid_response`.
- **Reason:** Future list Spaces and public-portal transports need unambiguous page facts without URL guessing. Returning that information from the connection keeps the Space client simple and makes a host's declared capability boundary observable to an author.
- **Boundary:** Context does not create or locate a record session. `simple.records.current()` remains necessary because it refers to the host-owned current record session, including behavior sequencing, validation feedback, dirty state, and the platform header's shared lifecycle. `simple.records.open()` remains deferred.

### 2026-08-10 — One documented browser connection entry point

- **Decision:** Use `connectSpace()` as the only documented browser bootstrap, imported from `@simpleplatform/sdk/space/browser`. New scaffolds call it directly rather than generating a copied bridge or adding a second bootstrap name.
- **Reason:** A single explicit name keeps examples, migrations, and support guidance aligned with the published package contract.
- **Boundary:** This does not change the SDK's capability surface or force a bulk rewrite of existing Spaces. Their copied bridge remains only as staged migration compatibility until each unsupported capability has a public replacement.

### 2026-08-10 — Defer list context until list Spaces exist

- **Decision:** The current documented `SpaceContext` has only `standalone` and `record` variants. Do not document or rely on a `list` variant until Simple supports a custom list body and the host provides that context.
- **Reason:** Listing unsupported variants makes the public contract look more complete than the deployed host implementation and encourages code paths no current Space can exercise.
- **Supersedes:** The earlier planning decision that included a list context variant in the foundation contract.

### 2026-08-10 — Make `/space` the complete browser entry point

- **Decision:** Space authors import `connectSpace()` and all Space types from `@simpleplatform/sdk/space`. Internally, `src/space/core.ts` remains transport-neutral and `src/space/index.ts` owns the browser handshake. Do not publish a second `/space/browser` alias.
- **Reason:** One import path is easier to learn and removes an artificial distinction for the only currently implemented Space environment, while the internal core/browser boundary remains cohesive and portal-ready.
- **Protocol cleanup:** The private operation is `record.current`, matching the public `simple.records.current()` name. The current context union contains only `standalone` and `record`.
- **Scope cleanup:** Remove the unused delete capability and unpublished secondary-record preparation from the foundation. Deferred features should add their infrastructure when their actual host, authorization, and lifecycle contracts are approved.
- **Supersedes:** The documented `/space/browser` bootstrap, the staging `page.primaryRecord` wire name, and decisions to retain preparatory secondary-record runtime code.

### 2026-08-10 — Keep the public Space export smaller than its transport internals

- **Decision:** Export `connectSpace()`, the supported client/record/context types, and structured errors from `@simpleplatform/sdk/space`. Keep protocol envelopes, transports, request factories, and protocol version constants internal to the package.
- **Reason:** Space authors need the capability API, not the MessagePort implementation. Publishing transport plumbing would create compatibility obligations without a supported use case.

### 2026-08-10 — Remove the fabricated update capability

- **Decision:** Remove `RecordSnapshot.capabilities.canUpdate` from the foundation SDK.
- **Reason:** The host route does not yet supply authoritative permission state, so the field always reported `true`. Omitting it is more accurate than exposing guessed security metadata.
- **Boundary:** Host and server authorization continue to reject unauthorized writes. A future capability field requires a real shared permission source and contract tests for both allowed and denied states.

### 2026-09-20 — Render the managed RecordForm inside the Space iframe

- **Decision:** `<RecordForm record={record} />` is rendered by the private UI Runtime inside the Space iframe. Protocol v2 sends only serialized field metadata and the public record snapshot/commands needed by that runtime element. Protocol v1 remains available for legacy Spaces and continues to use the host overlay bridge.
- **Reason:** Space-owned headers, summaries, and related UI must remain visible around the managed form. Rendering the private implementation in the host frame would cover the Space and couple custom layout to platform DOM.
- **Boundary:** The public SDK exposes only `RecordHandle`, the React bridge, and the versioned runtime loader. Form stores, editor registries, Record Behaviors, document/reference/secret workflows, and persistence remain private. Live record subscriptions are intentionally deferred.

### 2026-09-20 — Let a Record Space override persisted View Actions declaratively

- **Decision:** Add `simple.ui.header.setActions(actions)`. While a Record Space is mounted, this replaces its persisted System View Actions. `setActions([])` intentionally renders none; persisted actions return when the iframe unloads. There is no `clearActions()` method.
- **Reason:** The platform must continue to own header rendering, accessibility, loading affordances, teardown, and platform-only controls. A concise declaration gives a Space custom actions without exposing System Trigger or Logic configuration or accepting arbitrary header React nodes.
- **Loading and submit:** The host renders each action and automatically marks it loading while its iframe callback's promise is pending. `loading` and `disabled` allow controlled state. A callback submits the route record through the existing `record.submit()` command; there is no separate header submit operation.
- **Boundary:** This override affects persisted View Actions only. Platform-owned Delete, recovery, navigation, and overflow controls remain outside it. The primary-record foundation does not infer multi-record save order; secondary records and explicit submit orchestration remain a separate capability.

### 2026-09-20 — Use one Space vocabulary across embedded and future public hosts

- **Decision:** Document `connect()` and `simple.record()` as the primary Space bootstrap and route-record APIs. Keep `connectSpace(options)` and `simple.records.current()` as temporary deprecated compatibility aliases for existing embedded deployments.
- **Reason:** An iframe-hosted Space and a future publicly hosted Space are both Spaces. Their authentication and transport differ, but authors should not learn different connection or record APIs merely because the host changes.
- **Boundary:** `connect()` does not make portal transport available today. It uses the existing embedded MessagePort bridge and derives the already-required host origin internally. A future direct transport must satisfy the same client contract. The host remains authoritative for record sessions, authorization, behavior execution, validation, and persistence.
- **Supersedes:** The earlier decision to make `connectSpace()` and `simple.records.current()` the sole documented browser vocabulary.

### 2026-09-23 — Negotiate tasks as their own Space capability

- **Decision:** Add `simple.tasks.create()` and `simple.tasks.reply()` as the `task.create` and `task.reply` operations of the existing `SPACE_PROTOCOL_REQUEST` envelope at protocol version 1. The Space offers `protocols.task: [1]` in `SPACE_READY` beside `record`. The SDK sends task operations only when the host answers `protocols.task: 1` in `INIT_RPC`; otherwise both methods reject with `SpaceProtocolError` code `unavailable` and post nothing.
- **Reason:** A task is not the page's record, so tasks must work in standalone Spaces, where the host negotiates no record protocol. A key of its own lets a host, or a future portal transport, grant tasks independently of records. Gating on the negotiated key also keeps a call from waiting forever on a host that has no handler for the request.
- **Boundary:** The change is additive: the envelope version stays 1 and record behavior is unchanged, and a host that reads only `protocols.record` ignores the new key. Task `input` is held to JSON values so it means the same on the MessagePort and on a JSON portal transport. The SDK refuses an incomplete request before sending it (`invalid_request`) and validates results (`invalid_response`); the host stays authoritative for task-type input validation, assignment, and authorization.

### 2026-09-23 — Stage documents through the Space protocol and transfer their bytes

- **Decision:** Add `simple.documents.stage()` as the `document.stage` operation at protocol version 1, negotiated by its own `protocols.document` key. The payload is `{ bytes, name, mimeType }`: `bytes` is an `ArrayBuffer` read once from the caller's `File` or `Blob` and named in the MessagePort transfer list, so the bytes move to the host instead of being copied. The result is `{ handle }`, the staged `DocumentHandle` with its optional `scope`.
- **Reason:** Spaces uploaded through the ad hoc `DOCUMENT_CREATE_HANDLE_REQUEST` message, answered outside the protocol and re-implemented by each Space. As a protocol operation it gains request correlation, structured errors, and validated results, while large files stay out of action request bodies.
- **Boundary:** Only the staged lifecycle is covered. Attaching to a record, pending AI handles, promotion, and deletion stay on their existing paths until each has a concrete consumer. `SpaceTransport.request()` gains an optional transfer list; a transport that cannot transfer sends the buffer by value. This change does not remove the legacy host message; retiring it belongs to the bridge-migration step.

### 2026-09-24 — Hold task input to a JSON object

- **Decision:** `TaskCreateInput.input` is typed `JsonObject`, exported from `@simpleplatform/sdk/space`, and `simple.tasks.create()` refuses `null`, an array, or a scalar input before sending, with `SpaceProtocolError` code `invalid_request`. `assignedToId` stays in the payload: the host forwards it as `assigned_to_id`, and the task is assigned to its creator when it is left out. `document.stage` keeps its `bytes` field, and `SPACE_READY` keeps offering `document`, `record`, and `task` at version 1.
- **Reason:** The agreed wire contract with the host and server takes an object for task input. A `JsonValue` type let a caller compile a call the server refuses, so the type and the client-side check now match the contract, and the caller learns it without a round trip. The assignee is kept because callers need to name one: the first consumer assigns its task to the user who created the record the task concerns.
- **Boundary:** The typed-input limits (32,768 encoded bytes, depth 64) and the 50-issue cap are enforced by the server alone; the SDK documents them and passes the refusal's `details` through, rather than keeping a second copy of the limits that could drift. No authorization check is added; Aegis owns that later.
- **Supersedes:** The 2026-09-23 boundary that held task `input` to any JSON value.

### 2026-09-24 — Keep a task refusal's channel error intact

- **Decision:** A task refusal reaches the Space as `SpaceProtocolError` code `task_rejected`, the host's code, with the channel's message as `message` and the channel error `{ code, category, message, pointers, details }` as `details`, unchanged. The SDK does not lift `details.code` into `error.code`, rename pointers to the SDK's argument names, or type the details. The README and _Task refusals_ above say that every channel refusal arrives this way and that `details.category` decides whether the Space may send the request again: a `validation` refusal is final, and a `runtime` refusal (`TASK_RUNTIME_*`) can be retried with the same arguments because the host keeps the pending create. They document the create's `validation` codes (`TASK_INPUT_INVALID`, `TASK_INPUT_TOO_LARGE`, `TASK_ASSIGNEE_INVALID`) with the payloads the platform's channel tests produce.
- **Reason:** The platform now keeps these three codes on the channel instead of folding them into `TASK_COMMAND_INVALID` (platform decision D-304) and sends the schema issues with them, so a Space can tell its user what to correct. The payload is already the channel's published contract; passing it through leaves one definition of it, in the platform, rather than an SDK copy that could drift. `error.code` stays the transport-level answer, so `task_rejected`, `timeout`, and `runtime_error` remain distinguishable without reading `details`.
- **Boundary:** No SDK code changes; `readResponse()` already passes the host's `error` through. Tests now pin the exact payloads, over the core client and over a real `MessageChannel`. The SDK still checks no input limits of its own and adds no authorization check. The `required` issue's missing member is an open platform question, not an SDK one.
- **Supersedes:** The earlier contract lines, which placed `truncated` at `details.truncated` and did not say where a channel code arrives. `truncated` is at `details.details.truncated`, and the channel code is at `details.code` under `task_rejected`.

### 2026-09-26 — Let Spaces request platform-owned toasts

- **Decision:** Expose `simple.ui.toast.show({ title?, description?, variant? })` for every Space. Negotiate `protocols.toast: [1]` independently of record access and send only plain text plus the `default` / `destructive` variant through `SPACE_TOAST_SHOW`.
- **Reason:** Space feedback should use the same platform-owned toast presenter and theme without copying its implementation or allowing an iframe to inject host React nodes.
- **Boundary:** The platform validates the payload and remains responsible for rendering. Title and description are limited to 160 and 1,000 characters; React nodes, callbacks, and toast actions are not part of this API. This does not alter header-action failure reporting.

### 2026-09-29 — Keep document lifecycle private to managed RecordForm

- **Decision:** Remove `simple.documents.stage()` and the public `document.stage` protocol from the pre-release Space SDK. Keep managed RecordForm uploads, promotion, deletion, and previews behind private UI Kit/platform host capabilities.
- **Reason:** No customer-owned standalone upload workflow has been approved. Exposing raw staging would make customers own storage lifecycle details while duplicating the managed form's existing private path; the platform also did not negotiate the public `document` protocol.
- **Boundary:** This removes no managed RecordForm upload or authenticated preview behavior. Record Behaviors still need access to selected file bytes, so the platform host retains those bytes in a session-scoped pending-file store until the Space session closes. The public SDK does not expose storage APIs, staged handles, or document protocol types.
- **Supersedes:** The 2026-09-23 staged-document public API decision and the document-protocol portion of the 2026-09-24 task-input decision.

### 2026-09-29 — Run the Space's own actions through the host

- **Decision:** Add `simple.actions.run(action, input, options?)` as the `action.run` operation at protocol version 1, negotiated by its own `protocols.action` key. The payload is `{ action, input, timeoutMs? }`. The host binds the Space's own app to `action` and runs it through the platform's server-logic path with the user's session; the result is the action's JSON result as returned. A failure keeps the host's code, and `action_failed` carries `{ status, body }` in `details`, typed by the exported `ActionFailedDetails`.
- **Reason:** A Space ran its app's actions with its own `fetch` to `https://triggers.<parent host>/logic`. That needs the app to name a domain in its Space network permission, which the host turns into the iframe's CSP `connect-src`, so a Space broke on any other domain (a local instance was blocked), and each Space resolved the endpoint and relied on the session cookie itself. With the host making the call, a Space makes no direct network request, names no domain, and needs no network permission to reach the platform. The host binds the app, rather than accepting one from the Space, so a Space reaches only its own app's actions. `action_failed` keeps the status and the parsed body because a Space reads an action's structured error envelope from the body, and `timeout` stays a code of its own because a timed-out action may still have completed.
- **Boundary:** The change is additive: the envelope version stays 1, and a host that reads only the other keys ignores `action`. The SDK checks the name pattern, that `input` is a JSON value, and that `timeoutMs` is a number. The timeout's range, the app binding, and authorization stay with the host and server, as the task input limits do, so the SDK keeps no second copy of them that could drift. The SDK sets no timer of its own, since the host aborts at `timeoutMs` and answers `timeout`, and it does not validate the result, since any JSON value is one. Only the TypeScript SDK has a Space client, so the Rust and Go SDKs have nothing to match. The host side is a separate platform change.

### 2026-09-29 — End an action run whose answer never comes

- **Decision:** `simple.actions.run()` waits for the host's answer until 5,000 ms after the run's timeout, `timeoutMs` or the host's default of 60,000, then rejects with `SpaceProtocolError` code `timeout` and aborts the transport's wait. `SpaceTransport.request()` gains an optional `AbortSignal`; the MessagePort transport forgets the request when it aborts, so a late answer is dropped. The wait is floored at 5,000 ms and capped at the longest delay a timer keeps, so a timeout the host refuses still gets the host's `invalid_request`.
- **Reason:** The host closes its end of the port whenever its Space view rebuilds the connection, as on a changed record session, context, or developer mode, and the Space does not handshake again, so a run posted afterwards was never answered and waited forever, leaving an upload or confirm spinner up for good. Before `action.run`, a Space's own `fetch` always ended at its timeout; an action run has to end as surely.
- **Boundary:** The host still owns the timeout: it answers `timeout` at `timeoutMs`, and the SDK's wait only ends a run whose answer never comes. The SDK keeps the host's default to arm the wait, not to check or send it; `timeoutMs` is still sent only when given, and its range is still the host's. Records, tasks, and documents keep their unbounded wait; they are not changed here.
- **Supersedes:** The 2026-09-29 boundary line that the SDK sets no timer of its own for an action run.

### 2026-10-02 — Require the host origin and restore public document staging

- **Decision:** Make `connect({ targetOrigin })` the sole Space bootstrap. The caller supplies the exact HTTP(S) origin; the SDK no longer infers it from `document.referrer` and does not export a `connectSpace` alias. Restore `simple.documents.stage({ file, name?, mimeType? })` and the v1 `document.stage` operation, negotiated independently of record access. Staging returns `{ handle }` and does not attach a file to a record.
- **Reason:** A single explicit bootstrap keeps the public API simple while making host selection visible to Space authors and leaving room for future hosting arrangements. Existing Spaces also depend on staged document uploads, so removing the API broke a shipped workflow; preserving the existing platform upload path restores compatibility without exposing managed RecordForm internals.
- **Boundary:** The SDK transfers file bytes to the host and validates the returned handle. The platform remains responsible for storage and authorization. Managed RecordForm's upload, promotion, deletion, and preview lifecycle stays on its private adapter; standalone staging is a separate opt-in capability.
- **Supersedes:** The 2026-09-20 decision to infer the host origin and temporarily keep `connectSpace(options)`, and the 2026-09-29 decision to remove public document staging.

### 2026-10-02 — Rename header actions to simple.ui.header.actions.set

- **Decision:** Rename the public Record Space header-action API from `simple.ui.header.setActions(actions)` to `simple.ui.header.actions.set(actions)` with no compatibility alias.
- **Reason:** Groups header action controls under an explicit `actions` namespace on `simple.ui.header` for Part 1 of the record Space tabs project, establishing consistent sub-capability grouping.
- **Boundary:** Private wire message types (`SPACE_HEADER_ACTIONS_SET`, `SPACE_HEADER_ACTION_INVOKE`, `SPACE_HEADER_ACTION_RESULT`) and MessagePort transport semantics remain unchanged. Button loading, status, and rendering remain host-owned while action callbacks remain iframe-local.
- **Supersedes:** The public method signature in the 2026-09-20 header-action decision (`simple.ui.header.setActions`).

### 2026-10-02 — Record Space tabs contract

- **Decision:** Expose `simple.ui.tabs.set({ tabs, onChange })` returning `Promise<{ selectedTabId: string | null }>` and `simple.ui.tabs.select(tabId)` returning `Promise<void>`. Negotiate `protocols.tabs: [1]` in Record Space context. Registration and selection use versioned `SPACE_PROTOCOL_REQUEST` operations `ui.tabs.set` and `ui.tabs.select`. The host owns selection and URL state, and selection events route to iframe-local `onChange(tabId)` via `SPACE_UI_TABS_SELECTION_CHANGED` correlated by `registrationRequestId`.
- **Reason:** Record Spaces require standard tabbed navigation rendered by the platform host without duplicating tab UI inside the iframe or coupling the platform to iframe React nodes.
- **Boundary:** Tab presentation, URL synchronisation, and selection state remain platform-owned. The SDK validates tab definitions (up to 32 tabs, with empty declarations clearing the strip; IDs matching `^[a-z0-9][a-z0-9_-]{0,63}$`, non-blank titles up to 80 chars, non-blank text badges up to 20 chars or finite non-negative numeric badges, kebab-case Lucide icons, and single default) before sending, applies a 10-second request timeout, correlates events using `registrationRequestId`, drops events from superseded registrations or closed transports, and reports callback errors without interrupting transport. The platform host implementation is maintained in `simple/architecture_history/record-space-tabs.md`.

### 2026-10-02 — Suppress vertical edge bounce in embedded Spaces

- **Decision:** `connect()` sets `document.documentElement.style.overscrollBehaviorY` to `none` in the Space document.
- **Reason:** The platform iframe is cross-origin, so host CSS cannot control the embedded root scroller. Applying the rule inside the SDK's existing browser bootstrap suppresses root-edge bounce without disabling normal scrolling or adding a new public API.
- **Boundary:** This applies to Space documents that use the current SDK bootstrap. Existing immutable Space bundles must be rebuilt to include the updated SDK. The host iframe element's overscroll style alone did not stop the child document's edge bounce in Chrome.

### 2026-10-02 — Add host-owned multi-record sessions

- **Decision:** Expose `simple.records.current()` for the route record and `simple.records.open({ appId, tableName, recordId })` for an additional record. The opened handle extends `RecordHandle` with `close()`; `simple.record()` remains a deprecated alias for the current route record.
- **Reason:** Space authors need to compose multiple records while retaining Simple's existing record behavior, validation, document, permission, and persistence workflows. A host-owned resolver and opaque session registry avoid creating a second form or trusting record coordinates after opening.
- **Boundary:** Repeated exact-target opens share a handle/session. The route target returns `already_current`. Closing waits for in-flight commands and disposes the secondary form owner; Space teardown cancels pending opens and disposes all secondary sessions. The primary session remains page-owned. Each session submits independently; no multi-record transaction or live subscription is added.
- **Validation:** SDK tests cover validation, deduplicated opens, close/reopen behavior, and operation ordering. Host tests cover target resolution, cross-app tuple identity, authorization-safe errors, document/session binding, concurrent opens, teardown cancellation, and route-target rejection. The `simple-apps` fixture demonstrates two managed forms and independent submit/close behavior.

### 2026-10-02 — Clarify multi-record Space SDK contract

- **Decision:** Remove `simple.record()` completely from the public `SimpleClient` interface and returned client (no alias). Keep `simple.records.current()` as the sole route-current-record API, preserving its structured `unavailable` error in general Space context. Allow `simple.records.open({ appId, tableName, recordId })` in both Record Space and general Space whenever `recordsTransport` was negotiated, returning structured `unavailable` only when that transport is absent. Remove `context` from `createRecordsClient` options.
- **Reason:** Aligns the Space client with the standalone capabilities design principle. Standalone multi-record access should not depend on a record route or route context when secondary records transport is negotiated by the host. Removing the deprecated `simple.record()` alias completely establishes `simple.records` as the single explicit record namespace.
- **Boundary:** `records.current()` continues to require a route-owned record view and rejects with `unavailable` in standalone context or when route record transport is absent. `records.open()` requires only negotiated `recordsTransport`.
- **Supersedes:** The `simple.record()` deprecated alias from the 2026-10-02 multi-record sessions decision, and the restriction of `records.open()` to record Space context.

### 2026-10-03 — Remove the old current-record API without an alias

- **Decision:** Expose the route-owned record only through `simple.records.current()`; do not keep `simple.record()` as a compatibility alias. `simple.records.open({ appId, tableName, recordId })` works in Record and general Spaces when negotiated, while `current()` remains unavailable without Record Space context.
- **Reason:** A single plural namespace keeps current and independently opened sessions together and makes the API consistent across Space types.

### 2026-10-03 — Keep public Space API grammar consistent

- **Decision:** Group related operations under a domain namespace and use explicit method verbs for the operation, following patterns such as `simple.data.query()`, `simple.records.current()` / `.open()`, `simple.actions.run()`, and `simple.ui.tabs.set()` / `.select()`. Use the noun that best describes the domain: plural for countable resource families such as `records`, `actions`, and `tasks`; singular for value or service namespaces such as `context` and `data`. Do not add a second root-level shortcut or compatibility alias for an operation in a domain namespace.
- **Reason:** A consistent namespace-and-verb shape makes the public API easier to discover, keeps related operations cohesive, and leaves room to add operations without accumulating unrelated root methods. Consistency applies to API structure, not to forcing every domain noun into singular or plural.
- **Boundary:** API methods may be present on the shared client while a host rejects context-specific operations with a structured `unavailable` error. For records, `current()` requires Record Space context; `open()` works in Record and general Spaces when the records capability is negotiated. Context-specific availability must not introduce a differently shaped API or an alias.
- **Supersedes:** The earlier `simple.record()` root-level route-record accessor decision. The current record API is `simple.records.current()`; there is no `simple.record()` compatibility alias.

### 2026-10-03 — Keep opened record lifetime at the Space connection boundary

- **Decision:** `simple.records.open()` returns a `RecordHandle`; do not add `close()` to the handle or a `records.close` protocol operation. The host disposes all opened sessions when the Space connection ends.
- **Reason:** Per-handle cleanup adds a second lifetime API and requires callers to coordinate shared handles. Space connection teardown already provides a clear owner and deterministic cleanup boundary.
- **Boundary:** Repeated opens of the same target reuse the same handle for the life of the Space connection. Unmounting a `RecordForm` removes its UI but does not dispose the session. Explicit per-record disposal can be reconsidered if a concrete long-lived Space use case requires it.
- **Supersedes:** The 2026-10-02 `OpenedRecordHandle.close()` design and the `records.close` operation.

### 2026-10-03 — Managed RecordActivity React bridge

- **Decision:** Expose `<RecordActivity record={record} />` from `@simpleplatform/ui-kit/react`. The component mounts the private host UI runtime element `<simple-record-activity>` inside the Space iframe, passing `applicationId`, `tableId`, `recordId`, `fields`, `graphql`, and the existing optional decrypt capability from the common private `RecordUiBridge`. `applicationId` comes from the target record's bridge; table ID comes from private record UI metadata, with field metadata as a fallback. Generic framework-neutral Activity SDK APIs remain deferred and no new Activity wire operation was added.
- **Reason:** Record Spaces require the canonical record activity stream (field change audits, collaborator notes, note composition, and "show more" pagination) without manually orchestrating GraphQL queries or duplicating platform activity presentation. The Activity hooks use the existing MessagePort GraphQL bridge, while secret reveal requests use the existing host decrypt capability. The local deployed fixture verifies browser parity for feed loading, note creation, and tab switching.
- **Boundary:** The public UI Kit React package adds the managed `RecordActivity` component; the Space SDK adds no lower-level Activity data operations or wire protocol messages. Activity stream querying, pagination, and note creation remain private to `<simple-record-activity>`. At the time of this decision, record and form metadata were exposed to the UI Kit via `@simpleplatform/sdk/space/internal`; the later symbol-boundary decision below supersedes that package path. Generic framework-neutral Activity SDK APIs remain deferred.

### 2026-10-03 — Validate managed RecordActivity in the local browser

- **Decision:** Include the managed Activity tab in `dev.simple.ui_fixtures@0.0.2-local.33`, deploy and install it in `acme::local`, and exercise it through Chrome CDP.
- **Result:** The Space-loaded runtime rendered the Activity feed, completed GraphQL reads, posted a note, and cleared the composer. Switching to Record Details removed the Activity element while leaving RecordForm mounted. A separate host runtime test exercised “Show more” with 26 audit items. A standard platform record route without a Record Space still rendered its form and Activity feed, and its note composer also succeeded.
- **Boundary:** This confirms local pre-release browser behavior only; it does not publish the UI Kit package or add a framework-neutral Activity API.

### 2026-10-03 — Share private UI mount infrastructure and record metadata

- **Decision:** Use one UI Kit `waitForElementMount` helper for readiness, errors, timeout, and cancellation in both managed React components. Use one platform helper for Shadow DOM slots and React error boundaries. Split common `RecordUiBridge` metadata/transport access from the form lifecycle methods in `RecordFormBridge`; Activity consumes the common bridge and private runtime identity fields directly.
- **Reason:** The form and Activity components are independent products with a small shared runtime boundary. Centralizing those mechanics keeps behavior consistent while allowing Activity to evolve without depending on form rendering contracts.
- **Boundary:** The public component signatures remain `<RecordForm record={record} />` and `<RecordActivity record={record} />`; metadata and mount helpers remain private. Activity-specific data operations remain in the host runtime.

### 2026-10-03 — Preserve Activity state across metadata updates

- **Decision:** Keep the private Activity element mounted when record UI metadata changes. Update its table, record, and field properties in place; report missing table or record identity as an accessible error instead of leaving the component in a permanent loading state.
- **Reason:** Recreating the Activity root on a form metadata refresh discarded the note draft, scroll position, and pagination state even though the record session had not changed.
- **Boundary:** `RecordActivity` continues to expose only `record`; its metadata subscription and element updates remain private. The shared mount helper rejects pre-readiness element errors and continues to observe post-readiness failures.

### 2026-10-03 — Keep managed UI integration out of SDK package exports

- **Decision:** Remove the exported `@simpleplatform/sdk/space/internal` path while managed components are pre-release. SDK-created record handles carry their managed UI bridge on a non-enumerable property keyed by the versioned `Symbol.for('@simpleplatform/sdk/space/managed-record-ui/v1')`. The UI Kit reads that property through its own unexported helper. No managed UI adapter is added to the SDK package exports or public `RecordHandle` type.
- **Reason:** Any exported package subpath becomes a public contract, whatever its name. The symbol lets the separately bundled SDK and UI Kit share the bridge without adding a customer-facing import path or framework concepts to the Space API.
- **Boundary:** The symbol key and bridge shape remain a cross-package implementation dependency and need coordinated changes and tests. They do not provide secrecy or authorization: customer code can inspect symbols, while the host and server continue to enforce access. The versioned key lets an incompatible bridge fail as unavailable. Package-export tests reject both the former `internal` path and the briefly considered `managed-ui` path.

### 2026-10-07 — Match StatusBadge defaults to platform theme

- **Decision:** Set UI Kit `StatusBadge` dimensions and light/dark colored tones to the platform values in `apps/platform_web/src/global.css`. Resolve its neutral colors from inherited `--secondary`, `--border`, and `--secondary-foreground` tokens, each with the prior UI Kit color as a fallback.
- **Reason:** A StatusBadge should look consistent in a Space and in the platform without requiring Space authors to duplicate fifteen palette values.
- **Boundary:** `sdks/space-ui/theme.css` remains independently overridable through its `--simple-status-badge-*` variables. The element, React bridge, font defaults, and Space SDK are unchanged.

### 2026-10-11 — Expose managed database-backed views to Spaces

- **Decision:** Add `ListView`, `DataGrid`, `Board`, `InboxView`, `ConditionBuilder`, and `ConditionSummary` to `@simpleplatform/ui-kit/react`, with their source, preset, filter, and item-reference contracts in `@simpleplatform/ui-kit/contracts`.
- **Reason:** Spaces need platform-consistent table and record views without rebuilding authorization, field formatting, filtering, and paging. View authors still control typed presentation presets and own navigation and persistence decisions.
- **Boundary:** Managed view data has one source: an authorized database table named by the public `TableRecordSource` (`appId` plus `tableId`). The platform resolves the ID and verifies app ownership before using its existing query hooks. No row arrays, arbitrary GraphQL documents, render callbacks, nested iframe, or new Space wire operation are exposed. The existing SimpleClient bridge and private UI Runtime carry the view. Filters share `FilterExpression`; Board movement is an explicit request. QuickFilterBar is outside the first phase.
- **Contract:** The concise package guide is in [`sdks/space-ui/README.md`](../sdks/space-ui/README.md#managed-database-backed-views). The full platform architecture and future view roadmap are in the Simple repository at `simple/architecture_history/space-views.md` and `simple/architecture_history/space-view-roadmap.md`.

### 2026-10-11 — Require the SDK bridge before publishing managed views

- **Decision:** Set the UI Kit SDK peer range and the generated Space dependency to `@simpleplatform/sdk@^3.1.0`; retain the `0.0.0` peer exception for linked packages in this workspace. Make the release workflow publish a changed SDK before UI Kit and confirm a compatible SDK is already present on npm before staging UI Kit.
- **Historical assumption, corrected October 23 and October 25:** This decision incorrectly attributed the bridge to published SDK 3.1.0. Its artifact lacks the bridge. October 23 proposed a 3.2.0 floor, but that version was never released; SDK 4.0.0 is the first published release with the bridge. Artifact execution replaces version-presence checks.
- **Boundary:** The bridge stays private and is not added to the SDK's exports or public client type. Future UI Kit-only releases remain possible once an SDK satisfying the peer range is published.

### 2026-10-12 — Keep managed views database-backed and compose them through the existing bridge

- **Decision:** Export typed React List, DataGrid, Board, Inbox, and filter components from `@simpleplatform/ui-kit/react`. Their only managed source is `{ kind: 'table', appId, tableId }`; view presets bind schema fields and presentation, not rows.
- **Reason:** Caller-provided rows bypass platform authorization, field formatting, filtering, and paging. A second iframe or Space wire protocol would duplicate the established SDK and private UI runtime boundaries.
- **Boundary:** The Space supplies source identity and view intent. The host checks ownership and authorization, resolves schema, bounds the query, and renders through its private component runtime. View-specific filter controls may differ while sharing `FilterExpressionV1`. Board writes require the caller's explicit callback and record-session persistence.

- **October 13, 2026 — Managed views verified against the existing platform table.** Public DataGrid keeps the source/preset/item-callback contract and mounts GenericTable through the private runtime. Record and reference opens use the same callback. Local automated/browser results and release limits are recorded in [Space Record Views](../../simple/architecture_history/space-views.md); the API remains pre-release.

## 2026-10-14 standard Inbox record page (historical Space capability)

This was the Space Inbox design at implementation time. It used `recordPageBase` in the private runtime descriptor to open an authenticated standard page rather than a parallel `records.open()` managed form. The capability has since been removed from the Space SDK/runtime boundary. Platform Inbox retains its own authenticated embedded record page, configured Record Space, behavior/session, and guarded navigation; no tokens or arbitrary customer iframe URLs are passed.

The October 14 browser correction hosted the Space page in a clipped platform surface outside the restricted Space frame because Chrome propagates the Space CSP to descendants. That Space positioning and message-channel plumbing are removed by the October 21 scope decision. Platform Inbox's ordinary embedded-page boundary remains. Record documents accept same-origin frame ancestors only.

### 2026-10-21 — Keep Inbox platform-only

- **Decision:** Remove `InboxView`, its `requestLeave()` React ref, and its record-page host capability from the Space UI Kit/runtime. Spaces expose List, DataGrid, and Board. Keep `InboxPresetV1` in the serialized shared contract because platform Custom Views still configure and render Inbox.
- **Reason:** Space Inbox required a separate host-positioned page surface and lifecycle plumbing. That cross-document integration is not needed for the platform's Inbox route and is not a Space requirement.
- **Boundary:** Platform Inbox keeps its authenticated embedded record page, configured Record Space support, and dirty-record guard. Space preset selection skips Inbox; the runtime rejects attempts to mount it. Do not create a `RecordRenderer` Space adapter unless another product requirement needs full record pages inside Spaces.

### 2026-10-21 — Keep standalone filter editors platform-owned

- **Decision:** Remove `ConditionBuilder` and `ConditionSummary` from the Space React UI Kit and its private Space runtime contract. Keep each managed view's built-in filter controls, controlled view filter props, and the shared serialized `FilterExpressionV1`.
- **Reason:** A standalone filter editor is a separate public surface that needs its own API review. The view controls already cover Space filtering without exposing platform editor components.
- **Boundary:** Platform table and collection routes continue to use the internal ConditionBuilder. Space developers cannot mount a standalone filter editor through the supported UI Kit API.

### 2026-10-21 — Expose signed-in viewer identity in initialization context

- **Decision:** Add `userId?: string` to both `SpaceContext` variants in `sdks/ts/src/space/core.ts` and validate it through the existing context check. Hosts with identity context support supply the signed-in user's ID in `INIT_RPC`; older hosts leave it absent. Supplied non-string or blank values reject initialization as malformed context.
- **Reason:** A Space needs the viewer's identity to query tasks assigned to that person independently of record context. Optional typing preserves compatibility without inventing an ID and requires consumers to handle absence explicitly.
- **Supersedes:** The deferred identity capability for this bounded signed-in-user-ID use case only; no identity namespace, extra connection API, or request protocol is introduced.
- **Boundary:** Identity remains descriptive, not an authorization grant. Host and server permissions remain authoritative. Host implementation, integration, and final auditing are separate work.

### 2026-10-22 — Name the viewer and tenant as an action's context does

- **Decision:** Replace `userId?: string` with `user?: User` and `tenant?: Tenant` on both `SpaceContext` variants, reusing the SDK's own `User` and `Tenant` types from `sdks/ts/src/types.ts`, and validate them through the existing context check.
- **Reason:** A Space and an action should see the signed-in user and the tenant in one shape. An action's context already carries `user` and `tenant`; a second, Space-only name for the same identity would drift. Nothing beyond what an action receives (no email, no names) reaches a Space.
- **Supersedes:** The 2026-10-21 `userId` field, which was never released.
- **Boundary:** Unchanged: identity is descriptive, not an authorization grant.

### 2026-10-23 — Validate released bridges and coordinate Inbox drafts

- **Decision:** Require SDK `^3.2.0` for managed collection views, retain the explicit local `0.0.0` override, publish SDK before UI Kit, and execute the registry SDK artifact to verify bridge and GraphQL forwarding. Correct invalid-source recovery and remove the Space reference override so all record links follow `onItemOpen`.
- **Private lifecycle:** Prefer managed form protocol v3 while retaining v2 model rendering. Correlated host check/prepare/discard requests aggregate mounted managed forms, serialize mutations, and report dirty/busy state. Preparation applies validated updates before the host submits; discard waits for local work before the host resets its baseline. Unsupported or disconnected draft coordination blocks platform Inbox navigation with an error. No public lifecycle or standalone filter API is added.
- **Evidence:** SDK 242 tests and UI Kit 115 tests pass. Published 3.1.0 fails the built-bridge check; the local packed SDK passes. SDK 3.2.0 is planned and remains unpublished; final clean registry installation follows its release.
- **Historical assumption, corrected October 25:** SDK 3.2.0 was never released. SDK 4.0.0 carries the bridge, and the UI Kit now requires `^4.0.0` with the local `0.0.0` override retained.

### 2026-10-23 — Keep version suffixes out of public managed-view names

- **Decision:** Export managed-view contracts and validators with stable unversioned names such as `DataGridPreset` and `validateDataGridPreset`. Keep `V1` suffixes in internal SDK implementation symbols only.
- **Reason:** Public names describe the API concept; the serialized JSON already carries its format version.
- **Boundary:** At that time saved view presets and tile objects used `version: 1`. The preset-set envelope decision was superseded on 2026-10-29; tile layout version 1 remains current.

### 2026-10-25 — Require the first published SDK with the managed UI bridge

- **Decision:** Require SDK `^4.0.0` for managed views, retaining the explicit local `0.0.0` peer override.
- **Reason:** SDK 3.2.0 was never released; SDK 4.0.0 carries the bridge. The UI Kit release failed because the registry could not resolve the obsolete `^3.2.0` requirement.
- **Supersedes:** The planned 3.2.0 floor in the October 11 correction and October 23 release decision. SDK-before-UI-Kit publication and the registry artifact bridge check remain unchanged.

### 2026-10-25 — Use native RecordWhere for every managed-view filter

- **Decision:** Custom View presets, Space view props, URL state, dashboard/reference composition, and GraphQL variables use the same native GraphQL-shaped RecordWhere object. The platform owns the single shared filter editor; the UI Kit exposes managed views and controlled filter props, not a second editor implementation.
- **Reason:** A second public predicate tree and per-surface converters can change operands or lose nested conditions. The database already owns operator and operand semantics.
- **Boundary:** The SDK reuses the GraphQL `RecordWhere` type and passes filters to the host unchanged. The platform owns the single runtime structural/schema validator before a query; authorization remains server-owned. Backend-relative date evaluation is deferred; current UI date shortcuts become absolute bounds.
- **Supersedes:** The October 11/12 managed-view decisions that described filters as FilterExpression or FilterExpressionV1.
- **Current architecture:** See simple/architecture_history/filter-standardization-implementation.md, simple/architecture_history/filter-standardization.md (historical proposal), and simple/architecture_history/space-views.md.

### 2026-10-25 — Require SDK GraphQL RecordWhere type for the UI Kit

- **Decision:** Raise the UI Kit SDK peer floor to `^4.1.0`; managed views import the public `RecordWhere` type from `@simpleplatform/sdk/graphql`.
- **Reason:** Keeping a second UI Kit filter type would let the consumer package and GraphQL SDK drift independently.
- **Release order:** Publish the SDK change before the UI Kit release. The host platform remains the runtime filter validator and does not depend on the Space SDK.

### October 27, 2026 — Latest managed-view props after runtime loading

- **Fix:** `sdks/space-ui/src/react/record-view.tsx` reads and validates
  `propsRef.current` after `loadRuntime()` completes, immediately before mounting.
  Capturing it before the await could leave records using an initial filter
  while a dashboard already showed newer filtered aggregates.
- **Evidence:** A delayed-runtime test first reproduced the stale filter, source,
  and callback; the fix passes the UI Kit source build and all 121 UI Kit tests.
- **Local integration:** UI Fixtures uses an existing generated UI Kit contract
  build with `RecordWhere`; this checkout's source now incorporates the
  canonical `RecordWhere` and 3-tile presentations.

### 2026-10-27 — Add collection controls and framework-neutral host forms/panels

- **Decision:** Keep collection search, retry/empty states, and selected-record execution in the shared host renderer. Add identity-only callback actions and a refresh key to managed views. Add independently negotiated standard new-record and host-panel capabilities under `simple.ui`.
- **Reason:** Space builders can compose the existing platform workflows without copying forms, list machinery, or overlay behavior. Record/Space panel content provides extensibility without accepting arbitrary HTML or remote URLs in trusted chrome.
- **Contract correction:** Align the managed SDK contract with the platform tile/native-filter format and SDK `^4.1.0` GraphQL type. The platform remains the runtime structural/schema validator; the UI Kit does not duplicate it. Earlier managed FilterExpression/legacy tile format assumptions remain historical.
- **Validation before main reconciliation:** The native shared corpus and managed adapter suite passed 79 tests; host UI SDK input/result/transport tests passed 5 tests. Tile & View Studio passed typecheck, 7 tests, and production build, exercising create/cancel refresh, selected identities, and host panel calls. Re-run release gates against the reconciled main bases before publication.

### 2026-10-29 — Proposed a managed-view preset version bump (superseded)

- **Proposal:** The saved view-set envelope would use `version: 2`; filters use native `RecordWhere` only. The proposal was corrected on 2026-10-30; keep the envelope at version 1.
- **Retained behavior:** Reject shorthand and the former predicate-tree filter shape without a legacy reader or migration. Update platform validation, SDK validation, fixtures, public docs, and scaffold guidance together.
- **Reason:** A single persisted filter language keeps Custom Views, Space props, URLs, dashboards, references, and GraphQL variables aligned.

### 2026-10-30 — Keep the saved view-set envelope at version 1

- **Decision:** Keep saved `customization.views` at `version: 1` and require native `RecordWhere` in persisted filters. Tile layouts remain `version: 1`.
- **Compatibility:** Do not add a compatibility reader or migration for prior filter shapes. General read-path shorthand normalization remains separate from the saved preset contract.

### 2026-11-29 — Open an outside HTTPS address in a new tab through `navigation.open`

- **Decision:** `simple.navigation.open()` takes either a host-relative `path`, as before, or an absolute HTTPS `url` outside the platform, never both. `NavigationOpenOptions` stays `{ path, target? }` but gains an optional `url?: never`, so a type that extends it with its own `url` field no longer compiles, and a new `NavigationOpenUrlOptions` is `{ url, target: 'new-tab' }`; `open()` takes `NavigationOpenOptions | NavigationOpenUrlOptions`, so a `url` is typed and accepted only with `target: 'new-tab'`. Before posting, the SDK refuses with `invalid_request` a `url` with `'same-tab'` or no target, a `url` that is not HTTPS, a `url` carrying a username or a password, and options holding both a `path` and a `url` or neither. It posts the parsed address on the existing `NAVIGATE_REQUEST` `{ url, target }`; the `path` form is unchanged.
- **Reason:** A Space needs to send people to pages outside the platform, such as documentation or a partner's site, and a sandboxed frame cannot open them reliably by itself. The platform host now opens such an address for `'new-tab'` only, with `noopener,noreferrer`, and keeps `'same-tab'` on its own origin. Extending the one navigation call keeps a single capability for "open a page" instead of a second function for the same job. Adding a second options type, rather than turning `NavigationOpenOptions` into a union, keeps code that reads its `path` as a string compiling. The SDK refuses early so a Space learns of a bad address from a structured error rather than from a request the host silently drops; the host still checks every address itself, and opens one only when the Space lists its origin under `permissions.links`, empty by default like the Space's other permissions.
- **Boundary:** No protocol negotiation is added. A platform that opens only its own pages does not open an outside address and, as for a path, sends no reply. A connection whose host origin is not HTTPS, or that has no navigation bridge, still answers `unavailable` for both forms; the `url`'s own HTTPS and credential checks run after those two, as the path's host check does.
- **Supersedes:** the 2026-10-07 boundary "The SDK accepts only a single-slash host-relative path", which now holds for `path` alone.

### 2026-12-01 — Reuse host record creation in managed Space views

- **Decision:** The initial implementation wired the existing negotiated host record-creation capability into managed List and Board views, kept DataGrid New hidden by default, and omitted a public `showNewRecord` prop. After save, it invalidated the private view's record and count caches; cancellation left them intact. The later decision below supersedes the DataGrid default and adds view visibility controls.
- **Reason:** Space views should use the platform's authorized, behavior-aware form and remain consistent with existing List/Board controls. The private UI Runtime has its own QueryClient, so it refreshes that cache when the host dialog returns a created record.
- **Secret fields:** Preserve complete table field metadata for the standard creation form, while continuing to reject secret fields in filters, presets, sorting, and DataGrid columns.
- **Public creation API:** Expose `simple.ui.createRecord.open()` for the standard host form. The reviewed first-party consumers in `simple-apps` and `client-bnv` either use this capability already or have no caller to migrate.

### 2026-12-01 — Expose Inbox and view controls in Spaces

- **Decision:** Re-export `InboxView` for Space apps, supporting read-only field detail and full-record detail inside the right-hand Inbox pane. Add `showNewRecord` and `showHeader` to every Space view. Show New by default in DataGrid as well as List, Board, and Inbox. Flush horizontal padding on Space view headers and pagination.
- **Reason:** A Space should compose the same Inbox preset users already configure for platform collection routes. Reuse the authenticated embedded RecordPage, including configured Record Spaces and its leave guard, without adding a separate record session. Explicit view props let Space authors compose chrome without duplicating renderers or creation forms.
- **Boundary:** `showHeader={false}` hides the view toolbar/header; DataGrid column headings stay visible. There is no toast requirement. Secret values remain excluded from view reads and presentation; complete field metadata is supplied only to the platform creation form.
- **Supersedes:** the 2026-10-21 Space Inbox exclusion and the initial 2026-12-01 DataGrid-hidden default.

### 2026-12-01 — Keep full-record Inbox detail in the Inbox pane

- **Decision:** Full-record Space Inbox selection renders the authenticated RecordPage in the selected-record pane through the existing embedded-record protocol. Use the existing selection, paging, filter, and navigation leave guards. Do not open a separate host side panel.
- **Reason:** Inbox is a master-detail workflow. Opening a host panel takes the record out of the Inbox layout and breaks that workflow.

### 2026-12-01 — Keep Inbox platform-only and open Space records through host navigation

- **Decision:** Space UI Kit supports ListView, DataGrid, and Board only. Keep Inbox preset validation for saved platform Custom Views and skip Inbox in Space preset selection. Space item clicks open a host panel on desktop and navigate to the standard record page on narrow screens; explicit `onItemOpen` overrides that behavior.
- **Reason:** Platform Inbox already owns its selected-record pane, embedded RecordPage, and unsaved-change guard. Recreating that lifecycle inside a Space is outside the Space collection contract.
- **Boundary:** Show New by default in all three Space views, with `showNewRecord` and `showHeader` controls. Space headers, pagination, and wide List grids have no outer horizontal padding. No toast is added. This supersedes the same-day Space Inbox and embedded-detail decisions above.

### 2026-12-02 — Keep the SDK change in its normal minor release lane

- **Decision:** Remove the old create-record alias in the normal SDK minor lane; release the UI Kit with a feature commit. A `feat(sdk-ui)` release commit bumps both packages when it changes both package paths. Raise the UI Kit SDK floor to `^4.4.0` (since `4.2.0`–`4.3.0` shipped earlier) because it reads negotiated host UI (`hostUiAvailable`) and `navigationAvailable` from the private managed UI bridge before showing New or attaching default record-open handlers.
- **Reason:** The reviewed `simple-apps` and `client-bnv` consumers have no remaining old API calls. No external callers are in scope, so this removal does not need a major SDK release.

### 2026-12-22 — Space SDK vNext: uniform `applicationId`, typed `navigation`, URL-synced `params`, standalone UI chrome, and host `confirm`

- **Decision:** Introduce Space SDK vNext contracts across `@simpleplatform/sdk/space` and `@simpleplatform/ui-kit` with zero backwards-compatibility shims:
  - Include `applicationId: string` on standalone `SpaceContext` (matching record context), and make `appId?: string` optional on `records.open`, `ui.createRecord.open`, `ui.panel.open`, and `navigation.open` (defaulting to `context.applicationId`).
  - Unlock `simple.ui.header.actions` and `simple.ui.tabs` for standalone Spaces (removing the record-only gate while keeping `simple.records.current()` record-context-only).
  - Replace `simple.navigation.open({ path })` with a single typed destination union (`record`, `table`, `space`, `knowledge`, `task`, `url`) and add URL-synced `simple.navigation.params` (`get`, `set`, `subscribe`) without remounting the Space iframe.
  - Remove legacy `spaceId` from `simple.ui.panel.open`: Space panels accept `{ kind: 'space', space: string }` (resolved by app-owned Space name).
  - Add `simple.ui.confirm.open({ title, description?, confirmLabel?, cancelLabel?, variant? }) => Promise<boolean>` and `success` to `SpaceToastVariant`.
- **Reason:** Aligns Space capabilities across desktop and mobile adaptive shells so Spaces author zero mobile-specific chrome, avoid raw platform URL path coupling, and get native browser/OS back-stack and deep-link support via URL-synced params.
- **Supersedes:** the 2026-10-07 / 2026-11-29 raw `path` navigation contract and the record-only restriction on `ui.header.actions` and `ui.tabs`.

### 2026-12-29 — Separate Space context, capabilities, and launch parameters

- **Decision:** Expose `simple.capabilities` as a deeply frozen description of the features granted by the host. Keep `simple.context` descriptive, with `app` and `record` variants; normalize legacy wire kind `standalone` to `app`. The SDK advertises context protocol version 2 so a host can continue sending `standalone` to already-deployed SDK bundles. Read-only initial params are available from `navigation.params.get()` and `context.params` regardless of the URL-write grant.
- **Reason:** A record session does not imply ownership of the host's header, tabs, or form. The same Space can adapt to the negotiated capabilities without guessing its placement or the host's authorization policy.
- **Boundary:** Host/server authorization remains authoritative. Public Spaces are independent applications outside this iframe contract. Record Space page and panel presentations can own record chrome; embedded record tabs cannot. `records.primaryForm` denotes primary-form lifecycle negotiation, while independently opened records may still use managed forms.
- **Supersedes:** The 2026-12-22 assumption that app Spaces own platform header actions or tabs.

### 2026-12-23 — Release the typed Space contract as SDK 5.0.0

- **Decision:** Ship the 2026-12-22 contract as a major version of `@simpleplatform/sdk`. Set the UI Kit's SDK peer range to `^5.0.0`, keeping the local `0.0.0` exception.
- **Reason:** The contract replaces `navigation.open({ path })` and the panel `spaceId` with no compatibility shim, so a caller on `^4.x` chooses when to take it. The exception is a Space panel, which must match what the platform accepts. The UI Kit's managed views open records with the typed destination, which SDK 5 introduces, so SDK 5 is their floor.
- **Consequence:** A Space moves to SDK 5 and UI Kit 0.6.0 together. The steps are in `sdks/ts/README.md` under "Upgrading from 4.x to 5".
- **Supersedes:** the UI Kit peer floor of `^4.4.0` from 2026-12-02. That entry's minor release stands for its own change, which left no caller on the removed alias.
