# TypeScript SDK

> **Official TypeScript SDK for the Simple Platform** — Build powerful, type-safe logic modules with AI, GraphQL, HTTP, and security capabilities

## Installation

Install the SDK using [pnpm](https://pnpm.io):

```bash
pnpm add @simpleplatform/sdk
```

## Upgrading from 4.x to 5

Version 5 changes how a Space opens platform pages and Space panels. Only
`@simpleplatform/sdk/space` changed, so an Action needs no code change.

**Take the UI Kit in the same step.** A Space that uses `@simpleplatform/ui-kit`
moves to 0.6.0 or later together with SDK 5. From that version its `ListView`,
`DataGrid` and `Board` use the new `navigation.open()` to open a record on a
narrow screen. Update both in one command:

```bash
pnpm add "@simpleplatform/sdk@^5" "@simpleplatform/ui-kit@^0.6"
```

**A Space changes these calls:**

| 4.x                                                           | 5                                                                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `navigation.open({ path: '/om/<app>/<table>/<record>' })`     | `navigation.open({ kind: 'record', appId, tableName, recordId })`                                 |
| the same path ending in `?tab=<tab>`                          | the same call with `tab`                                                                          |
| `navigation.open({ path: '/om/<app>/<table>' })`              | `navigation.open({ kind: 'table', appId, tableName })`                                            |
| `navigation.open({ path: '/tasks' })` or `'/tasks/<task>'`    | `navigation.open({ kind: 'task' })`, with `taskId` for one task                                   |
| `navigation.open({ path: '/knowledge/<document>' })`          | `navigation.open({ kind: 'knowledge', documentId })`                                              |
| `navigation.open({ path: '/space/<id>' })`                    | `navigation.open({ kind: 'space', appId, space })`, where `space` is the Space's name, not its ID |
| `navigation.open({ url, target: 'new-tab' })`                 | `navigation.open({ kind: 'url', url, target: 'new-tab' })`                                        |
| `ui.panel.open({ kind: 'space', spaceId })`                   | `ui.panel.open({ kind: 'space', space })`, where `space` is the Space's name, not its ID          |
| the types `NavigationOpenOptions`, `NavigationOpenUrlOptions` | the type `NavigationDestination`                                                                  |

`target` works as before. A call left in the 4.x shape is refused with a
`SpaceProtocolError` whose code is `'invalid_request'`.

**A Space that opens another Space in a panel moves together with its platform.**
A platform that supports SDK 5 opens a Space panel by name only, and an older one
by ID only. A Space that opens another Space's page moves to SDK 5 only once its
platform supports it. The 4.x call works on both.

**Check these as you change them:**

- An app, table, record, tab, task, document or Space value must be 1 to 200
  letters, digits, `_`, `-` or `.`. An empty ID is refused, so hide or disable a control
  whose ID can be missing. A `taskId` left out opens the task list.
- No other platform page has a `kind`. A record call carries no query value but
  `tab`, and a table call carries no filter or saved view.
- `appId` defaults to `simple.context.applicationId`, which on a record page is
  the app that owns the record. An older platform does not send that value to a
  standalone Space, so keep passing `appId` there.
- A test that builds the client by hand adds `navigation.params` and
  `ui.confirm`, and one that builds a standalone context adds `applicationId`,
  or it stops type checking.
- In types, `appId` is now optional in `CreateRecordOptions`,
  `OpenRecordOptions` and a record `PanelContent`, `SpaceToastVariant` gains
  `success`, and `SpaceNavigationTransport.navigate` takes one object.
- Tell a record page by `context.kind`, not by whether `applicationId` is
  present: a standalone Space now has one too.

**New in 5:** a `space` destination, `simple.ui.confirm.open()`, the `success`
toast, and, for a standalone Space opened on its own page,
`simple.navigation.params`, header actions and tabs. Each needs a platform that supports it. On an older platform a
`space` destination and a `success` toast are ignored, `ui.confirm.open()`
rejects, and `navigation.params.set()` and a standalone Space's header actions
and tabs fail as `'unavailable'`. Every other destination opens wherever its 4.x
form did.

**A platform that embeds Spaces** receives a `destination` beside the `url` in
each `NAVIGATE_REQUEST`, and a `space` destination has no `url`. A panel request
for a Space carries `space` in place of `spaceId`, and Spaces still on 4.x keep
sending `spaceId`. A standalone context may leave out `applicationId`, but one
that is sent must not be blank.

## Upgrading from 4.0 to 4.1

Version 4.1 removes the `temperature` and `reasoningBudget` options from
`extract`, `summarize` and `transcribe`, because they never had an effect on
the result. Where your code sets or reads either one, remove it; results stay
the same.

**A test that builds the client by hand** adds what the client gained, or it
stops type checking: `navigation`, `ui`, and `open` beside `current` under
`records` (for example `records: { current: vi.fn(), open: vi.fn() }`). Its
`navigation.open` must accept both `NavigationOpenOptions` and
`NavigationOpenUrlOptions`; one typed for only `NavigationOpenOptions` no
longer type checks.

## Upgrading from 2.x to 3

Version 3 is the first release that carries the Space calls added after 2.5.0.
One of those changes renamed how a Space connects, which is why this is a major.

**A Space changes these names:**

| 2.x                                                        | 3                                                                                                        |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `import { connectSpace } from '@simpleplatform/sdk/space'` | `import { connect } from '@simpleplatform/sdk/space'`                                                    |
| `await connectSpace({ targetOrigin })`                     | `await connect({ targetOrigin })`                                                                        |
| `connectSpace({ targetOrigin, window: fake })` in a test   | `connect({ targetOrigin })`. It reads `globalThis.window`, so a test sets a browser-like global instead. |
| `ConnectSpaceOptions`                                      | `ConnectOptions`                                                                                         |
| `SpaceWindowLike`, `SpaceMessageEvent`                     | No longer exported. A test declares its own.                                                             |

**Two behaviours change with no change in your code:**

- `connect()` sets `overscroll-behavior-y: none` on the Space's root element,
  so the page no longer bounces at its top and bottom edge. A Space that wants
  the bounce sets the style back after it connects.
- An AI call (`extract`, `summarize`, `transcribePages`) refuses a
  `transcription` option other than `'standard'` or `'precise'`. Version 2
  ignored any value. An Action is otherwise unchanged.

**A platform that embeds Spaces** must send a well-formed handshake: a
`runtime` that is not `{ url, version }` with an `http` or `https` URL is
ignored and the connection stays pending, and a malformed `form` or `formInfo`
on a record reply is refused as `invalid_response`. The Simple Platform already
sends both correctly.

**New in 3:**

- For a Space: platform tabs (`simple.ui.tabs`, with a count and its tone),
  header actions and a header status, platform toasts, `simple.records.open()`,
  `simple.navigation.open()`, and the bridge the UI Kit's managed `RecordForm`
  and `RecordActivity` use.
- For an Action: `tasks.create()` from `@simpleplatform/sdk/tasks`, and the
  `transcription` option on the AI calls.

Each new Space call needs a platform that supports it. On an older platform
tabs, the header, toasts and `records.open()` fail as `unavailable`, and
`navigation.open()` is ignored. The section for each call below says so.

## Quick Start

Create your first Simple Platform action:

```typescript
import simple from '@simpleplatform/sdk'

simple.Handle(async (request) => {
  const data = request.parse<{ name: string }>()

  return {
    message: `Hello, ${data.name}! Welcome to the Simple Platform.`,
    timestamp: new Date().toISOString()
  }
})
```

## Core Modules

The TypeScript SDK is organized into focused modules for different capabilities:

| **Core** | `@simpleplatform/sdk` | Request handling and action execution |
| **AI** | `@simpleplatform/sdk/ai` | AI operations (extract, summarize, transcribePages, searchWeb, parseWeb, askWeb) |
| **GraphQL** | `@simpleplatform/sdk/graphql` | Database queries and mutations |
| **HTTP** | `@simpleplatform/sdk/http` | External HTTP requests |
| **Security** | `@simpleplatform/sdk/security` | Security policy authoring |
| **Settings** | `@simpleplatform/sdk/settings` | Application settings retrieval |
| **Storage** | `@simpleplatform/sdk/storage` | File upload, and reading a stored file's bytes |
| **Tasks** | `@simpleplatform/sdk/tasks` | Creating tasks, and waking one with a note, from server actions |
| **Space** | `@simpleplatform/sdk/space` | Record, data, document, task, UI, and action capabilities in a Space |

## Embedded Spaces

Use the Space subpath inside a browser Space. The package root remains the
Action/WASM API, so Action code never imports browser globals by accident.

```typescript
import { connect } from '@simpleplatform/sdk/space'

const targetOrigin = import.meta.env.VITE_SIMPLE_HOST_ORIGIN
const simple = await connect({ targetOrigin })
const record = await simple.records.current()

await record.update({ first_name: 'Ada' }) // Stages values and runs update Behavior.
const result = await record.submit() // Runs submit Behavior, then persists on success.

if (!result.ok) {
  const { errors, fields } = record.snapshot()
  // Render every field's error/info plus form-level errors.
}
```

Connect once when the Space starts and reuse the returned client. One embedded iframe has one host MessagePort handshake.
`targetOrigin` is the exact HTTP(S) host origin, not a full URL. In a Vite Space,
set `VITE_SIMPLE_HOST_ORIGIN` from trusted deployment configuration; the SDK
does not infer it from `document.referrer`.

`simple.records.current()` returns the platform-owned record for the current
record page. Its handle exposes immutable snapshots, `update(values)`, and
`submit()`. The host enforces permissions and runs Record Behaviors; the Space
only renders the returned state. Snapshots may also include `formInfo` for
behavior-produced form-level guidance.

### Open another managed record

`simple.records.open()` requests an independently managed record by its
application, table, and record IDs in both Record Space and general Space. The
host resolves and authorizes the target; the supplied IDs identify a record but
do not grant access. The target uses the table's standard form.

```ts
const related = await simple.records.open({
  appId: 'com.example.crm',
  recordId: 'CON000123',
  tableName: 'contacts',
})

if (simple.context.kind === 'record') {
  const current = await simple.records.current()
  // A Space can render <RecordForm record={current} /> and
  // <RecordForm record={related} /> at the same time.
}

await related.update({ status: 'active' })
const result = await related.submit()
if (!result.ok)
  console.log(related.snapshot().errors)
```

Each handle has independent values, validation, behavior, and submit state.
Each `submit()` saves only that handle; multiple records are not an atomic
transaction. Opening the same target more than once in one Space connection
returns the same live handle and session. The host disposes opened sessions
when the Space connection ends; there is no per-record close method. Opening
the route-owned record itself rejects with `already_current`; use
`simple.records.current()` for it.
`open()` requires a host that negotiated the records capability; when that
transport is absent, `open()` returns a structured `unavailable` error. In
general Space context, `records.current()` remains unavailable while `open()`
succeeds whenever records transport was negotiated. An older host may still
support `current()` through the existing `record` capability while lacking
`open()`. Missing and inaccessible records return the same generic
`target_unavailable` error.

To work with another record, use `simple.records.open()` with its exact target:

```ts
const related = await simple.records.open({
  appId: 'dev.simple.ui_fixtures',
  recordId: 'UIF000002',
  tableName: 'ui_fixture_records',
})
await related.update({ status: 'Ready' })
const saved = await related.submit()
```

Opened handles have the same behavior-aware update and submit workflow as the
route record. The host authorizes the target, owns an independent session, and
reuses it for repeated opens of the same target during one Space connection.
It disposes opened sessions when that connection closes; there is no public
`close()` method. `records.open()` is available in Record and standalone Spaces
when the host negotiates the `records` capability. If that capability is absent,
the call rejects with `SpaceProtocolError` code `unavailable`. The route record
cannot be opened again as a secondary session (`already_current`).

### Managed record UI and header actions (pre-release)

The companion UI Kit provides pre-release managed React `RecordForm` and
`RecordActivity` components for record handles:

```tsx
<RecordForm record={record} />
```

It renders the complete Simple form without exposing field schemas, editor
registries, document/reference/secret internals, or Record Behavior timing as
public APIs. When a Space needs fully custom presentation, keep using the
record handle's `snapshot()`, `update()`, and `submit()` commands.

For collections, the UI Kit also provides database-backed `ListView`,
`DataGrid`, and `Board`. The UI Kit requires SDK `^5.0.0` for them. Inbox
remains platform-only;
standalone filter-builder components are private. See the
[UI Kit collection contracts](../space-ui/README.md#managed-database-backed-views).

Both Record Spaces and Standalone Spaces can declare main header actions while
mounted (when negotiated by the host):

```ts
simple.ui.header.actions.set([
  {
    id: 'start-call',
    label: 'Start call',
    onClick: async () => startCall(),
    type: 'primary',
  },
])
```

Promise-returning callbacks show button loading automatically. `actions.set([])`
renders no main actions. While a custom Record Space is active, this replaces
the platform `Update` button and persisted View Actions; in Standalone Spaces,
actions appear in the host top bar (and collapse secondary actions into a mobile
overflow Action Sheet on narrow screens).

A header action owns its own save feedback. `record.submit()` returns validation
state without choosing UI; call `simple.ui.toast.show()` when the Space should
also show a platform toast. `RecordForm` continues to display detailed field
and form messages inline.

### Show a platform toast

Any Space can show feedback with Simple's existing toast presenter and theme:

```ts
simple.ui.toast.show({
  description: 'Your changes are ready.',
  title: 'Saved',
  variant: 'success',
})

simple.ui.toast.show({
  description: 'The changes could not be saved.',
  variant: 'destructive',
})
```

At least one of `title` or `description` is required, and both are plain text.
Titles are limited to 160 characters and descriptions to 1,000. The supported
variants are `default`, `success`, and `destructive`. React content and toast
action callbacks are not sent across the iframe boundary.

### Host creation dialogs, confirmations, and panels

When the host negotiates the host UI capability, a Space can open a host
confirmation dialog, the standard platform record creation modal, or a slide-out
host drawer panel. `appId` is optional and defaults to `simple.context.applicationId`:

```ts
// Opens a host confirmation dialog (AlertDialog on desktop, bottom sheet on mobile).
const confirmed = await simple.ui.confirm.open({
  confirmLabel: 'Archive',
  description: 'This moves the record out of active dispatch.',
  title: 'Archive work order?',
  variant: 'destructive',
})

// Opens the platform record creation dialog; resolves to null if cancelled.
const created = await simple.ui.createRecord.open({
  defaults: { status: 'Lead' },
  tableName: 'contacts',
})

// Opens a record or app-owned Space (by stable space name) in a host drawer panel.
const result = await simple.ui.panel.open({
  kind: 'space',
  space: 'solar-walkthrough',
})

// Programmatically closes the active panel opened by this Space.
await simple.ui.panel.close()
```

Only one host dialog or panel may stay open at a time, and opening a panel
expects either `{ kind: 'record', tableName, recordId, appId? }` or `{ kind: 'space', space }`
within the same application. Calls reject with structured `SpaceProtocolError`
code `'unavailable'` when the host did not negotiate host UI support.

### Space tabs

Both Record Spaces and Standalone Spaces can declare platform-rendered tabs:

```ts
const { selectedTabId } = await simple.ui.tabs.set({
  onChange: (tabId) => {
    console.log(`Active tab changed to ${tabId}`)
  },
  tabs: [
    { icon: 'layout-dashboard', id: 'overview', title: 'Overview' },
    { badge: 3, icon: 'message-square', id: 'messages', title: 'Messages' },
    { badge: 'New', icon: 'file-text', id: 'documents', title: 'Documents' },
  ],
})

// Programmatically select a declared tab
await simple.ui.tabs.select('messages')
```

Tabs are configured with up to 32 tabs and a required `onChange` callback. An
empty list clears the current declaration and resolves with
`{ selectedTabId: null }`.
Each tab requires an `id` (1–64 characters matching `^[a-z0-9][a-z0-9_-]{0,63}$`)
and a non-blank `title` (up to 80 characters), with optional `default: true`,
optional kebab-case Lucide `icon`, and optional `badge` (non-blank text up to 20
characters or a finite non-negative integer). At most one tab may set `default: true`;
if none is specified, the first tab defaults to active.

The host negotiates `protocols.tabs: [1]` and owns selection and URL state.
Registration uses `ui.tabs.set`, which assigns a `registrationRequestId` and
acknowledges the initial `selectedTabId` without firing `onChange`. Host-to-Space
selection changes are delivered via canonical `SPACE_UI_TABS_SELECTION_CHANGED` with
`{ registrationRequestId, selectedTabId }` and routed to `onChange`. Events for
superseded registrations are dropped immediately.

Programmatic selection uses `ui.tabs.select`, sending `{ registrationRequestId, tabId }`.
Selecting the already-active tab resolves immediately without wire traffic.
Selecting an inactive declared tab resolves after host acknowledgement and reaches
the `onChange` callback once, deduplicating the response and event. Both methods fail
with structured `SpaceProtocolError` code `'unavailable'` when the tabs capability
was not negotiated by the host.

### Typed platform navigation and URL-synced params

Ask the host to navigate using typed destinations (`appId` defaults to
`simple.context.applicationId` when omitted):

```ts
simple.navigation.open({ kind: 'record', recordId: 'REC001', tableName: 'work_order' })
simple.navigation.open({ kind: 'record', recordId: 'REC001', tab: 'terms', tableName: 'contract', target: 'new-tab' })
simple.navigation.open({ kind: 'table', tableName: 'work_order' })
simple.navigation.open({ kind: 'space', params: { job: 'J-1' }, space: 'time-review', tab: 'pending' })
simple.navigation.open({ documentId: 'DOC001', kind: 'knowledge' })
simple.navigation.open({ kind: 'task', taskId: 'TSK001' })
simple.navigation.open({ kind: 'url', target: 'new-tab', url: 'https://example.com/help' })
```

`'same-tab'` opens the destination in the current platform tab; `'new-tab'`
opens it in a new browser tab (or native in-app browser for external HTTPS URLs
listed in `permissions.links`). External `url` destinations require `target: 'new-tab'`,
HTTPS, and no embedded credentials.

A standalone Space opened on its own page can also keep internal filter or
detail state synced with the host URL query string without remounting the
iframe, enabling deep links and native browser/swipe Back automatically:

```ts
const current = simple.navigation.params.get()
simple.navigation.params.set({ job: 'J-42' }) // pushes history entry
simple.navigation.params.set({ filter: 'open', job: null }, { replace: true })
const unsubscribe = simple.navigation.params.subscribe((nextParams) => {
  // Fires on browser Back/Forward or native swipe-back
})
```

Reserved host query keys (`tab`, `view`) are rejected by `navigation.params.set`.
In a panel, on a record page, or inside an embedded Space tab, `navigation.params.get()`
(and `simple.context.params`) still exposes any read-only mount params passed by the host,
while `navigation.params.set()` throws `SpaceProtocolError` with code `'unavailable'`
and `simple.capabilities.navigation.paramsWrite` is `false`.

### Space context and capabilities

`simple.context` is explicit host-provided page context. It is never inferred
from a Space URL or the iframe DOM. `simple.capabilities` is a deeply frozen
tree describing the features available after `connect()` so a
Space can synchronously inspect which host features are available (`actions`,
`documents`, `tasks`, `toast`, `ui.{confirm,createRecord,headerActions,panel,tabs}`,
`records.{current,open,primaryForm}`, and `navigation.{open,paramsWrite}`).
Protocol-backed flags reflect the negotiated versions. `navigation.open` reflects
the available navigation transport and HTTPS host; it does not have a separate
negotiated protocol. These flags describe host support, not authorization to
access a particular record or perform an action.

```ts
switch (simple.context.kind) {
  case 'app':
    break
  case 'record':
    console.log(
      simple.context.applicationId,
      simple.context.tableName,
      simple.context.recordId,
      simple.capabilities.records.primaryForm,
    )
    break
}
```

The two context forms are `{ kind: 'app', applicationId, params?, user?, tenant? }` and
`{ kind: 'record', applicationId, tableName, recordId, params?, user?, tenant? }`.
For wire compatibility with older hosts that still send `{ kind: 'standalone' }`,
the SDK accepts `'standalone'` on the wire and normalizes `simple.context.kind` to `'app'`.
There is no `unknown` context variant. A missing or malformed context rejects
`connect({ targetOrigin })` with `SpaceProtocolError` code `invalid_response`.

`simple.context.user` and `simple.context.tenant` name the signed-in user and
the tenant exactly as an action's context names them, with the SDK's own `User`
and `Tenant` types: `user.id`, and `tenant.id`, `tenant.name` and `tenant.host`.
They are present from the host version that adds them to initialization
context. Older hosts omit them, so a Space handles `undefined` explicitly before
using `user.id`, for example to filter the tasks assigned to the viewer. The
SDK never invents them or derives them from `recordId`. Supplied text must be
non-blank; otherwise the context is malformed. This is descriptive identity,
not an authorization grant: the host and server still enforce access.

`connect({ targetOrigin })` works in any embedded Space, including standalone dashboards
and tools. In a non-record Space, `simple.data` remains available and
`simple.records.open()` succeeds whenever the records capability was negotiated,
while `simple.records.current()` rejects with `SpaceProtocolError` code
`unavailable` and explains that the current record requires a record view.
In an older host, `records.current()` can remain available through the `record`
capability while `records.open()` requires the newer `records` capability.

A Space has one connection per page. The first `connect()` opens it, and every
later call returns the same client. A call with a different `targetOrigin` is rejected.

When `connect()` runs in the Space document, it disables vertical root
overscroll bounce. Normal scrolling inside the Space remains enabled.

Each capability beyond `simple.data` is negotiated with the host when the Space
connects. A capability the host did not negotiate rejects with
`SpaceProtocolError` code `unavailable` when it is called, and sends nothing.

The same `connect({ targetOrigin })` and `simple.records.current()` vocabulary is
reserved for future publicly hosted Spaces. That transport and its
authentication model are not implemented yet; authors should not add
portal-specific connection code now.

### Space data access

Use `simple.data` for application data that is not the record form currently
being edited. It uses the Space's existing, host-authorized GraphQL bridge.

```typescript
const users = await simple.data.query<{ users: Array<{ id: string, email: string }> }>(
  `query ListUsers($limit: Int!) {
    users: dev_simple_system__users(limit: $limit) {
      id
      email
    }
  }`,
  { limit: 10 },
)

const result = await simple.data.mutate<{ insert_demo__note: { id: string } }>(
  `mutation CreateNote($body: String!) {
    insert_demo__note(object: { body: $body }) {
      id
    }
  }`,
  { body: 'Follow up with the customer.' },
)
```

Use `record.update()` and `record.submit()` for writes to the current record.
Those commands preserve Record Behaviors, validation, permissions, and the
shared record state used by the platform. The managed `RecordForm` coordinates
its specialized document-field workflow through Simple's private host adapter.
For a customer-owned upload workflow, stage a file through the public document
API:

```ts
const { handle } = await simple.documents.stage({ file })
```

The returned handle describes a staged upload; staging does not attach the file
to a record. The managed `RecordForm` continues to own its specialized
document-field workflow through Simple's private host adapter.
`simple.data.mutate()` is for other authorized application data and must not
bypass the record workflow.

### Space tasks

`simple.tasks` creates a task from a task type and replies on a task. Tasks are
not the page's record, so they work in standalone and record Spaces alike.

```typescript
const { task } = await simple.tasks.create({
  assignedToId: 'USR000005', // Optional: defaults to the user creating the task.
  input: { packet: 'DOC000001' }, // The typed input the task type declares.
  taskTypeId: 'TTY000003',
  title: 'Review the contract packet',
})

const { messageId, taskRevision } = await simple.tasks.reply({
  content: 'The revised drawing is attached.',
  inReplyToMessageId: 'MSG000006', // Optional: the message this reply answers.
  taskId: task.id,
})
```

`create()` returns `{ task: { id, status, revision } }`, where `status` is one
of `queued`, `in_progress`, `waiting`, `completed`, `cancelled`, or `failed`.
`reply()` returns the new message's ID and the task's revision after the reply.

`input` is always a JSON object; pass `{}` when the task type needs no input.
Everything inside it must be a JSON value (plain objects, arrays, strings,
finite numbers, booleans, and `null`) so it means the same thing on every
transport. `null`, an array, or a single value as the input itself is refused.
The host holds a task type's typed input to 32,768 encoded bytes and 64 levels
of nesting.

`assignedToId`, when given, must name an existing user in the tenant; left out,
the task is assigned to the user creating it.

A request the SDK can tell is incomplete is refused before it is sent, with
`SpaceProtocolError` code `invalid_request`.

When the task service refuses a create or a reply, the call rejects with
`SpaceProtocolError` code `task_rejected`, whatever the reason. Its `message` is
the service's message, and its `details` is the service's error exactly as sent:
`{ code, category, message, pointers, details }`. Neither the host nor the SDK
adds, drops, or renames anything in it. The reason is `details.code`, not
`error.code`:

```typescript
import { SpaceProtocolError } from '@simpleplatform/sdk/space'

try {
  await simple.tasks.create({ input: { amount: 700 }, taskTypeId: 'TTY000003', title: 'Open the job' })
}
catch (error) {
  if (!(error instanceof SpaceProtocolError) || error.code !== 'task_rejected')
    throw error

  const refusal = error.details as { category: string, code: string, details: unknown, pointers: string[] }
  // refusal.category says whether to correct the request or send it again,
  // refusal.code says why, and refusal.pointers says where.
  console.warn(refusal.category, refusal.code, refusal.pointers)
}
```

`details.category` says whether to correct the request or send it again:

- `validation` is final. The request is wrong, and the host keeps nothing of
  the refused create, so correct the request before sending it again.
- `runtime` means the task service did not answer, not that the request is
  wrong. Its codes are `TASK_RUNTIME_UNAVAILABLE`, `TASK_RUNTIME_TIMEOUT`,
  `TASK_RUNTIME_BUSY`, and `TASK_RUNTIME_REMOTE_FAILURE`. The host keeps the
  pending create, so calling `create()` again with the same arguments resends
  that create under the same task id, and a create that did land is not made
  twice.

A create's title, input, and assignee are refused with these `validation`
codes:

| `details.code`          | When                                                                                  | `details.pointers`                                        | `details.details`                   |
| ----------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------- |
| `TASK_INPUT_INVALID`    | The input fails its task type's input schema                                          | Each issue's `instance_pointer` under `/input`, once each | `{ errors, truncated }`             |
| `TASK_INPUT_INVALID`    | The title is longer than 255 characters, or the input is nested deeper than 64 levels | `/title` or `/input`                                      | `{}`                                |
| `TASK_INPUT_TOO_LARGE`  | The input encodes to more than 32,768 bytes                                           | `/input`                                                  | `{ measured_bytes, allowed_bytes }` |
| `TASK_ASSIGNEE_INVALID` | `assignedToId` is not a user in the tenant                                            | `/assigned_to_id`                                         | `{}`                                |

For a schema failure, `errors` holds at most 50 issues sorted by
`instance_pointer`, and `truncated` is `true` when there were more. Each issue
is exactly `{ code, instance_pointer, schema_pointer }` and never carries the
value that failed. `instance_pointer` is relative to the input, while
`pointers` carries the `/input` prefix. `schema_pointer` is the location in the
task type's input schema of the object holding the keyword that failed.

For example, a task type whose input schema is
`{ type: 'object', properties: { amount: { type: 'integer' } }, required: ['job_id'], additionalProperties: false }`
refuses the input `{ amount: 'seven hundred', note: 'a private note' }` with
this `error.details`:

```json
{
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
```

A `required` issue points at the object that lacks the member, not at the
member: above it sits at `/input` and does not name `job_id`.

The input `{ notes }`, where `notes` holds 32,769 characters and the input
encodes to 32,781 bytes, is refused with:

```json
{
  "code": "TASK_INPUT_TOO_LARGE",
  "category": "validation",
  "message": "The task input is too large. Shorten the request or split the work into more than one task.",
  "pointers": ["/input"],
  "details": { "measured_bytes": 32781, "allowed_bytes": 32768 }
}
```

An assignee who is not a user in the tenant is refused with:

```json
{
  "code": "TASK_ASSIGNEE_INVALID",
  "category": "validation",
  "message": "The task assignee is invalid.",
  "pointers": ["/assigned_to_id"],
  "details": {}
}
```

Pointers name the members of the task service's command, not the SDK's
arguments, so the assignee is `/assigned_to_id` rather than `assignedToId`. A
refused `reply()` arrives the same way, with the service's own code in
`details.code` and the same categories: after a `runtime` refusal, calling
`reply()` again with the same arguments resends the kept message rather than
posting it twice.

#### Starting a task after other tasks

To make a task wait for others, create the others first, then list them under
`_metadata.start_after` in the new task's `input`:

```typescript
const terms = await simple.tasks.create({ input: { packet: 'DOC000001' }, taskTypeId: 'TTY000003', title: 'Read the terms' })
const parties = await simple.tasks.create({ input: { packet: 'DOC000001' }, taskTypeId: 'TTY000004', title: 'Read the parties' })

const { task: summary } = await simple.tasks.create({
  input: {
    _metadata: {
      start_after: [
        { task_id: terms.task.id }, // Waits until this task has completed.
        { on: ['approved', 'declined'], task_id: parties.task.id }, // Waits until it is in either state.
      ],
    },
    packet: 'DOC000001',
  },
  taskTypeId: 'TTY000009',
  title: 'Summarise the packet',
})
```

- `_metadata` is reserved. The platform owns it, its shape is fixed, and a member
  it does not know is refused. A task type's input schema must not declare it:
  the rest of `input` is checked against that schema as if `_metadata` were not
  there. It counts toward the 32,768-byte limit.
- `start_after` is a list of entries `{ task_id, on }`. `task_id` names an
  existing task, and each task may be listed once. `on` is optional and names
  states of the listed task's own task type that end it (a state that maps to
  `completed`, `cancelled`, or `failed`). Left out, it means the states that map
  to `completed`.
- The new task is created `queued`, and nothing runs for it and no model is
  called until every listed task has ended in a state its entry allows. There
  is no time limit. A listed task that has only stopped and is `waiting` keeps
  the new task waiting; reply to that task to carry it on.
- If a listed task ends in a state its entry does not allow, or no longer
  exists, the platform cancels the new task. Create another one.
- When the new task runs, its doer, the AI that does the work, is given the
  `read-task-output` tool. The tool reads a listed task's status and output,
  and only for the listed tasks. The platform adds it by itself; the task type
  does not need to declare it.
- A create the platform refuses rejects as described above, with
  `error.code` `task_rejected` and `details.code` `TASK_INPUT_INVALID`.
  `details.pointers` points at the member: `/input/_metadata/start_after/1/task_id`
  for a task that does not exist, or `/input/_metadata/start_after/1/on/0` for a
  name that is not an end state of that task's type.
- A platform release that predates this does not know the key: a task type with
  a closed input schema refuses it, and one with an open schema starts the task
  at once.

### Space actions

`simple.actions.run()` runs an action of the Space's own app where the app
declares it runs, as the signed-in user, and returns the action's JSON result:
a `server` action on the server, a `client` or `both` action in the browser, in
the platform page's own workers. The host makes the
call, so the Space makes no network request of its own: it names no domain,
needs no `network` permission to reach the platform, and handles no sign-in.
Actions work in standalone and record Spaces alike.

```typescript
interface AttachResult { data: { document_id: string, status: string } }

const result = await simple.actions.run<AttachResult>(
  'document-attach',
  { document_id: 'DOC000001', job_id: 'JOB000007' },
  { timeoutMs: 120_000 }, // Optional: how long the host waits, in milliseconds.
)
```

`action` is the action's name alone, such as `document-attach`: lowercase
letters, digits, and hyphens, starting with a letter or a digit. The host adds
the Space's own app, so a Space runs only its own app's actions and never names
an app. `input` is any JSON value and reaches the action as its payload; pass
`{}` or `null` when the action takes none. The result is the action's JSON
result as it returned it, unchecked: `TResult` is the caller's description of
it.

`timeoutMs` defaults to 60,000, and the host accepts 1,000 to 1,200,000. When it
runs out, the host stops waiting and the call rejects with `timeout`. If the
host's answer never comes, as when the host has closed its end of the
connection, the SDK stops waiting 5,000 ms after the timeout and rejects with
`timeout` itself, so a call always ends. Either way the action may still
complete, so a caller whose action writes should re-read before
offering to run it again.

A request the SDK can tell is malformed is refused before it is sent, with
`SpaceProtocolError` code `invalid_request`: a name outside that pattern, an
input that is not a JSON value, or a `timeoutMs` that is not a number. The host
checks the range of `timeoutMs`.

A call that does not return a result rejects with `SpaceProtocolError`, and its
`code` says why:

| `code`                 | When                                                                      | `details`          |
| ---------------------- | ------------------------------------------------------------------------- | ------------------ |
| `invalid_request`      | The name, input, or options are malformed, or `timeoutMs` is out of range | None               |
| `unsupported_protocol` | The host does not support the protocol version                            | None               |
| `unavailable`          | The host did not negotiate actions, or cannot run them                    | None               |
| `timeout`              | The action did not answer within `timeoutMs`, or the host did not answer  | None               |
| `action_failed`        | The server answered with a status other than 2xx, or with an error result | `{ status, body }` |
| `network`              | The host could not make the request                                       | None               |

For `action_failed`, `details` is an `ActionFailedDetails`: `status` is the
HTTP status the server answered with, and `body` is the response body as
parsed JSON, or `null` when it was not JSON. An action the host ran in the
browser carries 200 and the same `{ error: [...] }` body shape the server
gives for the same failure. Neither the host nor the SDK
changes the body, so an action's own error envelope is read from it:

```typescript
import type { ActionFailedDetails } from '@simpleplatform/sdk/space'
import { SpaceProtocolError } from '@simpleplatform/sdk/space'

try {
  await simple.actions.run('document-attach', { document_id: 'DOC000001' })
}
catch (error) {
  if (!(error instanceof SpaceProtocolError) || error.code !== 'action_failed')
    throw error

  const { body, status } = error.details as ActionFailedDetails
  // body is the action's own response, such as its error envelope.
  console.warn(status, body)
}
```

---

## API Documentation

### Describing an Action

What an action is, and when to reach for it, is written where the code is — in
the JSDoc comment above the handler, the same comment that carries its
description:

```typescript
/**
 * Close a duplicate lead and point it at the record that survives.
 *
 * The surviving lead keeps its activity; the duplicate is marked closed and
 * linked to it, so a later report still reaches both records.
 *
 * @tool
 * @shortdesc Close a duplicate lead, pointing it at the surviving record.
 * @usewhen A lead is a duplicate of one already in the system.
 * @usewhen Two leads share a contact and one should be retired.
 */
simple.Handle(async (request) => {
  // ...
})
```

| Tag          | Shape                                           | What it says                                                  |
| ------------ | ----------------------------------------------- | ------------------------------------------------------------- |
| `@tool`      | bare, no value                                  | This action can be reached as a tool                          |
| `@shortdesc` | one line, up to 300 characters, written once    | What this is, read in a listing of tools                      |
| `@usewhen`   | one line, up to 100 characters, up to ten times | One occasion for reaching for this rather than something else |

The prose above the tags is the full description, and stays exactly as
written. Each tag is declared in `tsdoc.json`, so an editor with TSDoc support
recognizes it instead of flagging it as unknown.

### AI Module

The AI module provides powerful capabilities for working with unstructured data.

The `transcription` option on `extract`, `summarize`, and `transcribePages` selects the reader for scanned pages; omission or `'standard'` preserves the default behavior.
`'precise'` costs more and is for pages where exact characters matter (codes, part numbers); text pages are unaffected.

```typescript
const read = await transcribePages(documentHandle, { transcription: 'precise' }, request.context)
```

#### Extract Structured Data

Extract structured information from documents, text, or images using AI:

```typescript
import { extract } from '@simpleplatform/sdk/ai'

const result = await extract(
  documentHandle,
  {
    prompt: 'Extract customer information from this invoice',
    schema: {
      properties: {
        customerName: { type: 'string' },
        invoiceDate: { format: 'date', type: 'string' },
        totalAmount: { type: 'number' }
      },
      required: ['customerName', 'totalAmount', 'invoiceDate'],
      type: 'object'
    }
  },
  request.context
)

console.log(result.data) // { customerName: "...", totalAmount: 1250.00, ... }
console.log(result.metadata.inputTokens) // Token usage for auditing
```

#### Summarize Content

Generate concise summaries of documents or long-form text:

```typescript
import { summarize } from '@simpleplatform/sdk/ai'

const result = await summarize(
  longDocument,
  {
    model: 'large',
    prompt: 'Provide a 3-sentence executive summary'
  },
  request.context
)

console.log(result.data) // "This document outlines..."
```

#### Transcribe PDF Pages

Read the pages of a PDF that have no usable text of their own — scans,
image-only exhibits — from their images. Each such page is transcribed once,
and it is the same transcription an `extract` or `summarize` that asks for text
is given in the page's place, so the text you hold for an image page is exactly
the text the answer was built on. Pages with a readable text layer are not
returned.

```typescript
import { transcribePages } from '@simpleplatform/sdk/ai'

const { data } = await transcribePages(
  { ...contract, first_page: 40, last_page: 52 },
  {},
  request.context
)

for (const page of data.pages) {
  if ('error' in page) {
    console.log(`page ${page.page} could not be read: ${page.error}`)
    continue
  }

  console.log(page.page, page.text)
}
```

#### Search the Web

Find pages that match a query:

```typescript
import { searchWeb } from '@simpleplatform/sdk/ai'

const result = await searchWeb('public transit plans', { limit: 5 }, request.context)
console.log(result.pages[0]?.url)
```

#### Read Web Pages

Read pages from their addresses:

```typescript
import { parseWeb } from '@simpleplatform/sdk/ai'

const result = await parseWeb(['https://example.com'], { fullText: true }, request.context)
console.log(result.pages[0]?.title)
```

#### Answer from the Web

Get an answer together with the pages it came from:

```typescript
import { askWeb } from '@simpleplatform/sdk/ai'

const result = await askWeb('When was the first public library founded?', {}, request.context)
console.log(result.answer, result.sources[0]?.url)
```

Pages are numbered in the original document. Transcriptions are kept per
version of the file and page, so a page already read for an `extract` or
`summarize` that asked for text (`deliver_as: 'text'`) is not read again.

A page is not transcribed twice to check itself: that would be the same model
reading the same image again, doubling the cost of every scanned page without
adding independence. To check an answer independently, read the pages a second
way — as the document itself (`deliver_as: 'document'`) — and compare.

#### How Files Travelled

Every AI result says how each file it carried reached the model, in
`metadata.delivery`: `deliveredAs` (`'document'`, `'text'` or `'image'`), the
range it was cut to, the pages transcribed from their images, and — when text
was asked for and the document was sent instead — a `fallback` naming the pages
that could not be read and why.

```typescript
const result = await extract({ ...contract, deliver_as: 'text' }, { prompt, schema }, request.context)

for (const file of result.metadata.delivery ?? []) {
  if (file.fallback)
    console.log(`${file.filename} was read as a PDF: ${file.fallback.message}`)
}
```

### GraphQL Module

Execute type-safe database operations with GraphQL:

```typescript
import * as graphql from '@simpleplatform/sdk/graphql'

// Query data
const users = await graphql.query<{ users: Array<{ id: string, name: string }> }>(
  `query GetUsers($status: String!) {
    users(where: { status: { _eq: $status } }) {
      id
      name
      email
    }
  }`,
  { status: 'active' },
  request.context
)

// Mutate data
const result = await graphql.mutate(
  `mutation UpdateUser($id: ID!, $name: String!) {
    updateUser(id: $id, name: $name) {
      id
      name
    }
  }`,
  { id: '123', name: 'Jane Doe' },
  request.context
)
```

### HTTP Module

Make external HTTP requests with a clean interface:

```typescript
import * as http from '@simpleplatform/sdk/http'

// GET request
const data = await http.get(
  'https://api.example.com/users',
  { Authorization: 'Bearer token123' },
  request.context
)

// POST request
const result = await http.post(
  'https://api.example.com/orders',
  { productId: '456', quantity: 2 },
  { 'Content-Type': 'application/json' },
  request.context
)

// Custom request
const response = await http.fetch(
  {
    body: { status: 'completed' },
    headers: { Authorization: 'Bearer token123' },
    method: 'PATCH',
    url: 'https://api.example.com/data'
  },
  request.context
)

// A browser request that carries the page's cookies
const session = await http.fetch(
  {
    credentials: 'include',
    url: 'https://api.example.com/session'
  },
  request.context
)
```

`credentials` is the browser's credentials mode for the request: `'omit'`,
`'same-origin'` or `'include'`. A request that names none sends none, and the
browser host then omits credentials. A cross-origin request that includes them
still needs the endpoint to allow the page's origin and credentials through
CORS. The server host has no browser credentials and ignores the option.

### Security Module

Define declarative security policies with a fluent, global-style API:

```typescript
// security.js - Security policy manifest

// Define reusable rules
const when = {
  isDraft: { filter: { status: { _eq: 'Draft' } } },
  isOwner: { filter: { creator_id: { _eq: '$user.id' } } },
  isPublished: { filter: { status: { _eq: 'Published' } } }
}

const hide = {
  sensitive: deny('ssn', 'salary', 'bank_account')
}

// Define policies for resources
policy('myapp/table/document', {
  // Auditors have read-only access with hidden sensitive fields
  auditor: {
    aggregate: {
      allow: { count: true },
      allowRawData: false
    },
    read: hide.sensitive
  },

  // Managers have full access
  manager: {
    '*': true
  },

  // Regular users can only read their own published documents
  user: {
    create: true,
    edit: [when.isOwner, when.isDraft],
    read: [when.isOwner, when.isPublished]
  }
})

// Policy for logic/action resources
policy('myapp/logic/send-notification', {
  manager: { execute: true },
  user: { execute: true }
})
```

### Settings Module

Retrieve application settings securely:

```typescript
import * as settings from '@simpleplatform/sdk/settings'

const config = await settings.get(
  'dev.simple.myapp',
  ['api_key', 'webhook_url', 'max_retries'],
  request.context
)

console.log(config.api_key) // "sk_live_..."
console.log(config.max_retries) // 3
```

### Tasks Module

Create a task from a server action. It is assigned to the user the action runs
as. The platform makes the task and first-message ids. If an action must not
start the same work twice, check its own record before creating the task.

On refusal, the task service's message begins with its code, such as
`TASK_INPUT_INVALID: /title`. The SDK surfaces the full host error message.
**What is not yet true.** Not every service refusal keeps its internal code.
Input/schema (`TASK_INPUT_INVALID`, `TASK_INPUT_TOO_LARGE`), assignee
(`TASK_ASSIGNEE_INVALID`), and other public refusals retain their codes.
Unlisted internal refusals, including an unknown task type
(`TASK_RELATION_NOT_FOUND`), arrive as `TASK_RUNTIME_REMOTE_FAILURE`, just as
on the page path. A malformed successful reply throws an ordinary `Error`.

```typescript
import * as tasks from '@simpleplatform/sdk/tasks'

const { task } = await tasks.create({
  input: { invoice_id: 'INV000017' },
  taskTypeId: 'TTY000003',
  title: 'Review the invoice'
}, request.context)
```

The result is `{ task: { id: 'TASK000042', revision: 0, status: 'queued' } }`.
A new task starts at revision 0, also returned by the page's `tasks.create`.

#### Signalling a task

`tasks.signal()` wakes one task of your own app with a short note. The task's
agent reads the note as information from outside, not as a person's
instruction. The note acts for the task's own person: the platform takes the
app and the user from the run, never from the call.

`source` names what the note is about, in your app's words, for example a
change order and its revision. The same task and source are delivered once, so
sending it again wakes nothing. A completed task is reopened by a note; a
cancelled or failed task refuses it. Only your own app's tasks can be
signalled; any other task is refused as unavailable. As with `create`, the
host's refusal message, which begins with its code, is the error message. The
call needs a platform that offers it; an older one refuses it with
`Unknown request: action:tasks/signal`.

```typescript
const { task } = await tasks.signal({
  content: 'Revision 2 was approved with a lower price',
  source: 'change-order:CO-7:rev-2',
  taskId: 'TASK000042'
}, request.context)
```

The result is `{ task: { id, revision, status } }`, as for `create`.

### Storage Module

Upload files from external sources to the platform's content-addressable storage:

```typescript
import { uploadExternal } from '@simpleplatform/sdk/storage'

const documentHandle = await uploadExternal(
  {
    auth: {
      bearer_token: 'your-token-here',
      type: 'bearer'
    },
    url: 'https://example.com/invoice.pdf'
  },
  {
    app_id: 'dev.simple.myapp',
    field_name: 'attachment',
    table_name: 'documents'
  },
  request.context
)

console.log(documentHandle.file_hash) // SHA-256 hash
console.log(documentHandle.mime_type) // "application/pdf"
console.log(documentHandle.size) // File size in bytes
```

The way back out takes the same handle and answers with the file's bytes:

```typescript
import { read, readRange, size } from '@simpleplatform/sdk/storage'

const bytes: Uint8Array = await read(documentHandle, request.context)

const length = await size(documentHandle, request.context) // without reading any of it
const head = await readRange(documentHandle, 0, 1024, request.context) // the first kilobyte
```

The bytes cross from the host as they are, with no JSON and no base64. `read`
asks for the size first and reads the file in ranges of at most
`MAX_RANGE_BYTES` (16 MiB): a file that fits one range arrives as one array, and
a larger one is read into a single buffer allocated once at exactly its size.
`readRange` asks for the size first too, so a range that runs past the end of
the file answers with exactly the bytes up to the end, and one that starts at or
past the end is refused before any of it is read.

Reading is for server actions; a browser action is refused. It needs a runtime
plugin that provides `__host.callBytes`, and an older plugin is refused with a
message saying so rather than handed bytes it would try to read as JSON.

### Type Definitions

The TypeScript SDK is **fully typed** with comprehensive TypeScript definitions. Leverage IDE autocompletion and compile-time type checking:

```typescript
import type { Context, DocumentHandle, SimpleResponse } from '@simpleplatform/sdk'
import type { AIExtractOptions, JSONSchema } from '@simpleplatform/sdk/ai'

// All types are exported for your use
const schema: JSONSchema = {
  properties: {
    age: { type: 'number' },
    name: { type: 'string' }
  },
  type: 'object'
}
```

---

## Development

See the [main repository README](../../README.md#development) for setup instructions using Devbox.

## License

Apache License 2.0 - See [LICENSE](../../LICENSE) for details.
