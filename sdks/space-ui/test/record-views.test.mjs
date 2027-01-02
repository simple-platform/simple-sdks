/* eslint-disable test/no-import-node-test */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { after } from 'node:test'

import { Window } from 'happy-dom'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'

const window = new Window()
const previousGlobals = {
  customElements: globalThis.customElements,
  document: globalThis.document,
  HTMLElement: globalThis.HTMLElement,
  IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  window: globalThis.window,
}

Object.assign(globalThis, {
  customElements: window.customElements,
  document: window.document,
  HTMLElement: window.HTMLElement,
  IS_REACT_ACT_ENVIRONMENT: true,
  window,
})

let mountBehavior = 'ready'

class TestRecordViewElement extends HTMLElement {
  applyProperties(properties) {
    this.propertyUpdateCount = (this.propertyUpdateCount ?? 0) + 1
    Object.assign(this, properties)
  }

  connectedCallback() {
    queueMicrotask(() => {
      if (mountBehavior === 'ready') {
        this.dispatchEvent(new this.ownerDocument.defaultView.Event('simple-record-view-ready'))
      }
      else if (mountBehavior === 'error') {
        this.dispatchEvent(new this.ownerDocument.defaultView.CustomEvent('simple-record-view-error', {
          detail: { message: 'The record view failed to render.' },
        }))
      }
    })
  }
}
customElements.define('simple-record-view', TestRecordViewElement)

const contracts = await import(new URL('../dist/contracts/index.js', import.meta.url).href)
const react = await import(new URL('../dist/react/index.js', import.meta.url).href)
const { createSimpleClient } = await import(new URL('../../ts/dist/space/core.js', import.meta.url).href)
const contractCorpus = JSON.parse(readFileSync(new URL('../contracts/record-view-contract-v1.json', import.meta.url), 'utf8'))

for (const sample of contractCorpus.cases.filter(sample => sample.target === 'preset' && !sample.name.includes('filter shorthand') && !sample.name.includes('relationship path shorthand'))) {
  test(`portable managed-view contract: ${sample.name}`, () => {
    const validate = () => contracts.validateViewPresetSet({ defaultPresetId: sample.input.id, presets: [sample.input], version: 1 })
    if (sample.accepted)
      assert.doesNotThrow(validate)
    else
      assert.throws(validate)
  })
}

after(() => Object.assign(globalThis, previousGlobals))

function createConnectedContainer() {
  const container = window.document.createElement('div')
  window.document.body.appendChild(container)
  return container
}

function createMockClient({ graphql = async () => ({}), hostOrigin, hostUiTransport, navigationTransport, runtime } = {}) {
  return createSimpleClient({
    dataTransport: { execute: graphql },
    hostOrigin,
    hostUiTransport,
    navigationTransport,
    runtime,
  })
}

const sampleTile = {
  detailFieldNames: ['status'],
  presentation: 'standard',
  titleFieldName: 'title',
  version: 1,
}

const sampleListPreset = {
  config: {
    tile: sampleTile,
  },
  id: 'preset-list-1',
  kind: 'list',
  orderBy: [{ direction: 'asc', fieldName: 'title' }],
  title: 'All Tickets',
}

const sampleTablePreset = {
  config: {
    columns: [{ fieldName: 'title' }],
    tile: sampleTile,
  },
  id: 'preset-table-1',
  kind: 'table',
  title: 'Ticket Table',
}

const sampleBoardPreset = {
  config: {
    laneFieldName: 'status',
    laneOrder: ['todo', 'done'],
    lanePageSize: 10,
    summaries: [{ fieldName: 'age', operation: 'sum' }, { fieldName: 'age', operation: 'avg' }],
    tile: sampleTile,
  },
  id: 'preset-board-1',
  kind: 'board',
  orderBy: [{ direction: 'desc', fieldName: 'age' }],
  title: 'Ticket Board',
}

const sampleInboxPreset = {
  config: {
    detailFieldNames: ['description'],
    tile: sampleTile,
  },
  id: 'preset-inbox-1',
  kind: 'inbox',
  title: 'Ticket Inbox',
}

const sampleSource = {
  appId: 'acme.crm',
  kind: 'table',
  tableId: 'TBL000001',
}

test('exports unversioned managed-view names and validators from @simpleplatform/ui-kit/contracts', () => {
  assert.equal(typeof contracts.FILTER_OPERATORS, 'undefined', 'RecordWhere uses SimpleDB operators, not a second UI operator vocabulary')
  assert.ok(Array.isArray(contracts.RECORD_TILE_PRESENTATIONS))
  assert.deepEqual(contracts.RECORD_TILE_PRESENTATIONS, ['standard', 'media', 'message'])
  assert.ok(Array.isArray(contracts.RECORD_VIEW_ICON_IDS))
  assert.ok(contracts.RECORD_VIEW_ICON_IDS.includes('lucide:list'))
  assert.ok(contracts.RECORD_VIEW_ICON_IDS.includes('lucide:check'))
  assert.ok(contracts.RECORD_VIEW_ICON_IDS.includes('lucide:gantt-chart'))
  assert.ok(Array.isArray(contracts.RECORD_VIEW_KINDS))
  assert.deepEqual(contracts.RECORD_VIEW_KINDS, ['board', 'calendar', 'gallery', 'inbox', 'list', 'table', 'timeline'])
  assert.equal(typeof contracts.RECORD_VIEW_DENSITIES, 'undefined')
  assert.equal(typeof contracts.RECORD_VIEW_TIME_FORMATS, 'undefined')
  assert.throws(() => contracts.validateDataGridPreset({
    config: { columns: [{ fieldName: 'name' }], groupBy: 'department' },
    id: 'string-group',
    kind: 'table',
    title: 'String group',
  }), /between 1 and 3/)
  assert.deepEqual(
    contracts.validateCalendarPreset({
      config: { startDateFieldName: 'due_date', tile: { presentation: 'standard', titleFieldName: 'name', version: 1 } },
      id: 'cal',
      kind: 'calendar',
      title: 'Calendar',
    }).config.startDateFieldName,
    'due_date',
  )
  assert.deepEqual(
    contracts.validateDataGridPreset({
      config: { columns: [{ fieldName: 'name' }], groupBy: ['department', 'workflow_stage'] },
      id: 'multi-group',
      kind: 'table',
      title: 'Multi-level grouped',
    }).config.groupBy,
    ['department', 'workflow_stage'],
  )
  assert.throws(() => contracts.validateDataGridPreset({
    config: { columns: [{ fieldName: 'name' }], groupBy: ['a', 'b', 'c', 'd'] },
    id: 'too-many-groups',
    kind: 'table',
    title: 'Too many',
  }), /between 1 and 3/)
  assert.throws(() => contracts.validateDataGridPreset({
    config: {
      columns: [{ fieldName: 'amount' }],
      summaries: [
        { fieldName: 'amount', operation: 'sum' },
        { fieldName: 'amount', operation: 'avg' },
      ],
    },
    id: 'dup-field-summary',
    kind: 'table',
    title: 'Dup field summary',
  }), /DataGrid summaries can define at most one operation per field/)
  assert.throws(() => contracts.validateRecordViewPreset({
    config: { parentFieldName: 'parent_id', tile: { presentation: 'standard', titleFieldName: 'name', version: 1 } },
    id: 'legacy-tree',
    kind: 'tree',
    title: 'Tree',
  }), /kind/)

  assert.equal(typeof contracts.validateRecordSource, 'function')
  assert.equal(typeof contracts.validateTableRecordSource, 'function')
  assert.equal(typeof contracts.isViewItemReference, 'function')
  assert.equal(typeof contracts.validateSourceRecordWhere, 'undefined')
  assert.equal(typeof contracts.validateRecordWhere, 'undefined')
  assert.equal(typeof contracts.isRecordWhere, 'undefined')
  assert.equal(typeof contracts.isRecordSource, 'function')
  assert.equal(typeof contracts.validateRecordReference, 'function')
  assert.equal(typeof contracts.validateViewItemReference, 'function')
  assert.equal(typeof contracts.validateFilterExpression, 'undefined')
  assert.equal(typeof contracts.validateRecordTileLayout, 'function')
  assert.equal(typeof contracts.validateRecordViewPreset, 'function')
  assert.equal(typeof contracts.validateGalleryPreset, 'function')
  assert.equal(typeof contracts.validateCalendarPreset, 'function')
  assert.equal(typeof contracts.validateListPreset, 'function')
  assert.equal(typeof contracts.validateDataGridPreset, 'function')
  assert.equal(typeof contracts.validateBoardPreset, 'function')
  assert.equal(typeof contracts.validateInboxPreset, 'function')
  assert.equal(typeof contracts.validateTimelinePreset, 'function')
  assert.equal(typeof contracts.validateViewPresetSet, 'function')
  assert.equal(typeof contracts.validateControlledFilterProps, 'function')
  assert.ok(Object.keys(contracts).every(name => !name.endsWith('V1')), 'public contract exports should not expose implementation version suffixes')
})

test('validates database table record sources and references', () => {
  assert.deepEqual(contracts.validateRecordSource(sampleSource), sampleSource)
  assert.deepEqual(contracts.validateTableRecordSource(sampleSource), sampleSource)
  assert.equal(contracts.isRecordSource(sampleSource), true)
  assert.equal(contracts.isRecordSource({ appId: '', kind: 'table' }), false)
  assert.throws(() => contracts.validateRecordSource(null), /Record source must be an object/)
  assert.throws(() => contracts.validateRecordSource({ appId: '', kind: 'table', tableId: 'TBL000001' }), /appId/)
  assert.throws(() => contracts.validateRecordSource({ appId: '   ', kind: 'table', tableId: 'TBL000001' }), /appId/)
  assert.throws(() => contracts.validateRecordSource({ appId: 'foo', kind: 'table', tableId: '' }), /tableId/)
  assert.throws(() => contracts.validateRecordSource({ appId: 'foo', tableName: 'ticket' }), /Record source kind must be 'table'/)
  assert.throws(() => contracts.validateRecordSource({ items: [], kind: 'items' }), /Record source kind must be 'table'/)
  assert.throws(() => contracts.validateTableRecordSource({ appId: 'foo', tableName: 'ticket' }), /Record source kind must be 'table'/)
  assert.throws(() => contracts.validateTableRecordSource({ fields: [], items: [], kind: 'items' }), /Record source kind must be 'table'/)
  assert.throws(() => contracts.validateRecordSource({ appId: 'foo', extra: true, kind: 'table', tableId: 'TBL000001' }), /unsupported property/i)
  assert.throws(() => contracts.validateRecordSource({ appId: 'foo', kind: 'table', tableName: 'ticket' }), /tableName.*unsupported property|unsupported property.*tableName/i)
})

test('keeps native RecordWhere unchanged for host validation and validates record view references', () => {
  const filter = { _and: [{ status: { _in: ['open', 'pending'] } }, { _not: { archived: { _eq: true } } }] }
  assert.deepEqual(contracts.validateListPreset({ ...sampleListPreset, filter }).filter, filter)
  assert.throws(() => contracts.validateListPreset({ ...sampleListPreset, filter: { status: 'open' } }), /RecordWhere/i)
  assert.throws(() => contracts.validateListPreset({ ...sampleListPreset, filter: { 'account.name': { _eq: 'Acme' } } }), /dotted relationship paths/i)
  assert.deepEqual(contracts.validateViewItemReference({ appId: 'acme.crm', kind: 'record', recordId: 'REC1', tableName: 'ticket' }), {
    appId: 'acme.crm',
    kind: 'record',
    recordId: 'REC1',
    tableName: 'ticket',
  })
  assert.equal(contracts.isViewItemReference({ appId: 'acme.crm', kind: 'record', recordId: 'REC1', tableName: 'ticket' }), true)
  assert.equal(contracts.isViewItemReference({ itemId: 'item-42', kind: 'item' }), false)
  assert.throws(() => contracts.validateViewItemReference({ itemId: 'item-42', kind: 'item' }), /kind must be 'record'/)
})

test('rejects caller-owned JSON row sources at the public view boundary', () => {
  assert.equal(contracts.isRecordSource({ items: [], kind: 'items' }), false)
  assert.throws(() => contracts.validateRecordSource({ items: [], kind: 'items' }), /kind must be 'table'/)
})

test('validates RecordSort shape and fails closed on legacy fieldId', () => {
  const validSort = { direction: 'asc', fieldName: 'title' }
  assert.deepEqual(contracts.validateRecordSort(validSort), validSort)
  assert.equal(contracts.isRecordSort(validSort), true)

  // Legacy fieldId, empty string, and invalid direction fail closed
  assert.throws(() => contracts.validateRecordSort({ direction: 'asc', fieldId: 'title' }), /Record sort fieldName must be a non-empty string/)
  assert.throws(() => contracts.validateRecordSort({ direction: 'asc', fieldName: '' }), /Record sort fieldName must be a non-empty string/)
  assert.throws(() => contracts.validateRecordSort({ direction: 'asc' }), /Record sort fieldName must be a non-empty string/)
  assert.throws(() => contracts.validateRecordSort({ direction: 'invalid', fieldName: 'title' }), /Record sort direction must be 'asc' or 'desc'/)
  assert.equal(contracts.isRecordSort({ direction: 'asc', fieldId: 'title' }), false)
  assert.equal(contracts.isRecordSort({ direction: 'asc', fieldName: '' }), false)
})

test('validates RecordTileLayout shape and compositions', () => {
  assert.deepEqual(contracts.validateRecordTileLayout(sampleTile), sampleTile)
  assert.equal(contracts.isRecordTileLayout(sampleTile), true)
  const personTile = {
    badgeFieldNames: ['priority'],
    badgeStyle: 'filled',
    detailFieldNames: ['department'],
    eyebrowFieldName: 'team',
    presentation: 'standard',
    subtitleFieldNames: ['role'],
    titleFieldName: 'name',
    trailingFieldName: 'updatedAt',
    version: 1,
    visual: { altFieldName: 'name', fieldName: 'avatar', fit: 'cover', kind: 'image' },
  }
  assert.deepEqual(contracts.validateRecordTileLayout(personTile), personTile)

  const avatarTile = {
    badgeFieldNames: ['priority'],
    badgeStyle: 'outline',
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
    visual: { altFieldName: 'name', fieldName: 'avatar', kind: 'avatar' },
  }
  assert.deepEqual(contracts.validateRecordTileLayout(avatarTile), avatarTile)
  assert.throws(() => contracts.validateRecordTileLayout({ ...avatarTile, emphasis: 'prominent' }), /unsupported property: emphasis/i)
  assert.throws(() => contracts.validateRecordTileLayout({ ...avatarTile, presentation: 'media' }), /badgeStyle must be filled or outline on standard tiles/)

  const enumIconTile = {
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
    visual: { fallbackIconId: 'lucide:circle-question-mark', fieldName: 'state', kind: 'enum-icon' },
  }
  assert.deepEqual(contracts.validateRecordTileLayout(enumIconTile), enumIconTile)

  const iconTile = {
    presentation: 'standard',
    titleFieldName: 'headline',
    version: 1,
    visual: { iconId: 'lucide:star', kind: 'icon' },
  }
  assert.deepEqual(contracts.validateRecordTileLayout(iconTile), iconTile)

  const emailTile = {
    eyebrowFieldName: 'sender',
    presentation: 'message',
    subtitleFieldNames: ['preview'],
    titleFieldName: 'subject',
    trailingFieldName: 'received_at',
    version: 1,
  }
  assert.deepEqual(contracts.validateRecordTileLayout(emailTile), emailTile)
  assert.throws(() => contracts.validateRecordTileLayout({ ...emailTile, eyebrowFieldName: undefined }), /require sender, preview, and received-at fields/)
  assert.throws(() => contracts.validateRecordTileLayout({ ...emailTile, badgeFieldNames: ['state'] }), /do not support badges, details, or visuals/)

  assert.throws(() => contracts.validateRecordTileLayout({ presentation: 'unknown', titleFieldName: 'x', version: 1 }))
  assert.throws(() => contracts.validateRecordTileLayout({ presentation: 'standard', titleFieldName: '', version: 1 }))
  assert.throws(() => contracts.validateRecordTileLayout({ presentation: 'standard', titleFieldName: 'x', version: 2 }))
  assert.throws(() => contracts.validateRecordTileLayout({ presentation: 'row', titleFieldName: 'x', version: 1 }), /Invalid tile presentation/)

  // Legacy titleFieldId fails closed
  assert.throws(() => contracts.validateRecordTileLayout({ presentation: 'standard', titleFieldId: 'name', version: 1 }), /Record tile layout titleFieldName must be a non-empty string/)
  assert.equal(contracts.isRecordTileLayout({ presentation: 'standard', titleFieldId: 'name', version: 1 }), false)

  // Legacy visual image fieldId fails closed
  assert.throws(() => contracts.validateRecordTileLayout({
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
    visual: { fieldId: 'avatar', kind: 'image' },
  }), /Tile image visual requires fieldName/)
  assert.throws(() => contracts.validateRecordTileLayout({
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
    visual: { altFieldId: 'avatar', fieldId: 'avatar', kind: 'image' },
  }), /Tile image visual requires fieldName/)
  assert.throws(() => contracts.validateRecordTileLayout({
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
    visual: { altFieldName: '', fieldName: 'avatar', kind: 'image' },
  }), /Tile image visual altFieldName must be a non-empty string/)

  // Unknown visual keys fail closed instead of being silently dropped
  assert.throws(() => contracts.validateRecordTileLayout({
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
    visual: { altFieldId: 'legacy-alt', fieldName: 'avatar', kind: 'image' },
  }), /unsupported property.*altFieldId/i)

  // Legacy visual enum-icon fieldId fails closed
  assert.throws(() => contracts.validateRecordTileLayout({
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
    visual: { fallbackIconId: 'help', fieldId: 'state', kind: 'enum-icon' },
  }), /Tile enum-icon visual requires fieldName/)

  // Unsupported iconsByValue fails closed
  assert.throws(() => contracts.validateRecordTileLayout({
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
    visual: { fallbackIconId: 'lucide:box', fieldName: 'state', iconsByValue: { active: 'lucide:check' }, kind: 'enum-icon' },
  }), /unsupported property.*iconsByValue/i)

  // Empty string elements in badgeFieldNames / detailFieldNames fail closed
  assert.throws(() => contracts.validateRecordTileLayout({
    badgeFieldNames: [''],
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
  }), /badgeFieldNames must be an array of non-empty strings/)
  assert.throws(() => contracts.validateRecordTileLayout({
    detailFieldNames: [''],
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
  }), /detailFieldNames must be an array of non-empty strings/)

  // Empty string in eyebrowFieldName / subtitleFieldNames / trailingFieldName fail closed
  assert.throws(() => contracts.validateRecordTileLayout({
    eyebrowFieldName: '',
    presentation: 'standard',
    titleFieldName: 'name',
    version: 1,
  }), /eyebrowFieldName must be a non-empty string/)
  assert.throws(() => contracts.validateRecordTileLayout({
    presentation: 'standard',
    subtitleFieldNames: [''],
    titleFieldName: 'name',
    version: 1,
  }), /subtitleFieldNames must be an array of non-empty strings/)
  assert.throws(() => contracts.validateRecordTileLayout({
    presentation: 'standard',
    titleFieldName: 'name',
    trailingFieldName: '',
    version: 1,
  }), /trailingFieldName must be a non-empty string/)
})

test('validates discriminated preset kinds', () => {
  assert.deepEqual(contracts.validateListPreset(sampleListPreset), sampleListPreset)
  assert.deepEqual(contracts.validateDataGridPreset(sampleTablePreset), sampleTablePreset)
  assert.deepEqual(contracts.validateBoardPreset(sampleBoardPreset), sampleBoardPreset)
  assert.throws(() => contracts.validateBoardPreset({ ...sampleBoardPreset, kind: 'unsupported' }), /kind must be 'board'/i)
  assert.throws(() => contracts.validateBoardPreset({
    ...sampleBoardPreset,
    config: { ...sampleBoardPreset.config, loadMoreSizePerLane: 10 },
  }), /unsupported property/i)
  assert.throws(() => contracts.validateBoardPreset({
    ...sampleBoardPreset,
    config: { ...sampleBoardPreset.config, pageSizePerLane: 10 },
  }), /unsupported property/i)
  assert.deepEqual(contracts.validateBoardPreset(sampleBoardPreset).config.summaries, [
    { fieldName: 'age', operation: 'sum' },
    { fieldName: 'age', operation: 'avg' },
  ])
  assert.deepEqual(contracts.validateInboxPreset(sampleInboxPreset), sampleInboxPreset)

  // Discriminated rejection
  assert.throws(() => contracts.validateListPreset(sampleTablePreset), /kind.*list/i)
  assert.throws(() => contracts.validateDataGridPreset(sampleListPreset), /kind.*table/i)
  assert.throws(() => contracts.validateBoardPreset(sampleListPreset), /kind.*board/i)
  assert.throws(() => contracts.validateInboxPreset(sampleListPreset), /kind.*inbox/i)

  // Missing config requirement / legacy ID shapes fail closed
  assert.throws(() => contracts.validateBoardPreset({
    config: { tile: sampleTile },
    id: 'k1',
    kind: 'board',
    title: 'k',
  }), /laneFieldName/i)
  assert.throws(() => contracts.validateBoardPreset({
    config: { laneFieldId: 'status', tile: sampleTile },
    id: 'k1',
    kind: 'board',
    title: 'k',
  }), /laneFieldName/i)
  assert.equal(contracts.isBoardPreset({
    config: { laneFieldId: 'status', tile: sampleTile },
    id: 'k1',
    kind: 'board',
    title: 'k',
  }), false)

  assert.throws(() => contracts.validateInboxPreset({
    config: { tile: sampleTile },
    id: 'i1',
    kind: 'inbox',
    title: 'i',
  }), /detailFieldNames/i)
  assert.throws(() => contracts.validateInboxPreset({
    config: { detailFieldIds: ['description'], tile: sampleTile },
    id: 'i1',
    kind: 'inbox',
    title: 'i',
  }), /detailFieldNames/i)
  assert.equal(contracts.isInboxPreset({
    config: { detailFieldIds: ['description'], tile: sampleTile },
    id: 'i1',
    kind: 'inbox',
    title: 'i',
  }), false)

  assert.throws(() => contracts.validateDataGridPreset({
    config: { columns: [{ fieldId: 'title' }] },
    id: 't1',
    kind: 'table',
    title: 't',
  }), /fieldName/i)
  assert.throws(() => contracts.validateDataGridPreset({
    config: { columns: [{ fieldName: '' }] },
    id: 't1',
    kind: 'table',
    title: 't',
  }), /fieldName/i)
  assert.throws(() => contracts.validateDataGridPreset({
    config: { columns: [{ fieldName: 'title' }], narrowPresentation: 'table' },
    id: 't1',
    kind: 'table',
    title: 't',
  }), /unsupported property/i)
  assert.equal(contracts.isDataGridPreset({
    config: { columns: [{ fieldId: 'title' }] },
    id: 't1',
    kind: 'table',
    title: 't',
  }), false)

  // Preset sorting is shared at the preset level, never nested in kind config.
  assert.throws(() => contracts.validateListPreset({
    config: {
      orderBy: [{ direction: 'asc', fieldName: 'title' }],
      tile: sampleTile,
    },
    id: 'l1',
    kind: 'list',
    title: 'l',
  }), /unsupported property/i)
  assert.throws(() => contracts.validateListPreset({
    config: { tile: sampleTile },
    id: 'l2',
    kind: 'list',
    orderBy: [{ direction: 'asc', fieldId: 'title' }],
    title: 'l',
  }), /fieldName/i)
})

test('validates ViewPresetSet consistency', () => {
  const validSet = {
    defaultPresetId: 'preset-list-1',
    presets: [sampleListPreset, sampleTablePreset],
    version: 1,
  }
  assert.deepEqual(contracts.validateViewPresetSet(validSet), validSet)
  assert.throws(() => contracts.validateViewPresetSet({ ...validSet, version: 2 }), /version must be 1/i)

  assert.throws(() => contracts.validateViewPresetSet({
    defaultPresetId: sampleListPreset.id,
    presets: [{ ...sampleListPreset, iconId: 'unsafe-icon' }],
    version: 1,
  }), /unsupported property/i)

  // Default preset ID must exist in presets
  assert.throws(() => contracts.validateViewPresetSet({
    defaultPresetId: 'non-existent',
    presets: [sampleListPreset],
    version: 1,
  }), /defaultPresetId/i)

  // Duplicate preset IDs rejected
  assert.throws(() => contracts.validateViewPresetSet({
    defaultPresetId: 'preset-list-1',
    presets: [sampleListPreset, { ...sampleTablePreset, id: 'preset-list-1' }],
    version: 1,
  }), /duplicate/i)

  assert.throws(() => contracts.validateViewPresetSet({ ...validSet, extra: true }), /unsupported property/i)
  assert.throws(() => contracts.validateViewPresetSet({
    defaultPresetId: sampleListPreset.id,
    presets: [{ ...sampleListPreset, config: { ...sampleListPreset.config, extra: true } }],
    version: 1,
  }), /unsupported property/i)
  assert.throws(() => contracts.validateViewPresetSet({
    defaultPresetId: sampleListPreset.id,
    presets: [{ ...sampleListPreset, config: { tile: { ...sampleTile, className: 'unsafe' } } }],
    version: 1,
  }), /unsupported property/i)
  assert.throws(() => contracts.validateViewPresetSet({
    defaultPresetId: 'preset-0',
    presets: Array.from({ length: 21 }, (_, index) => ({
      ...sampleListPreset,
      id: `preset-${index}`,
    })),
    version: 1,
  }), /1 to 20 presets/i)
  assert.throws(() => contracts.validateDataGridPreset({
    ...sampleTablePreset,
    config: { columns: Array.from({ length: 41 }, () => ({ fieldName: 'title' })) },
  }), /1 to 40 columns/i)
  assert.throws(() => contracts.validateBoardPreset({
    ...sampleBoardPreset,
    config: { ...sampleBoardPreset.config, lanePageSize: 51 },
  }), /between 1 and 50/i)
  assert.throws(() => contracts.validateBoardPreset({
    ...sampleBoardPreset,
    config: { ...sampleBoardPreset.config, summaries: [{ fieldName: 'age', operation: 'sum' }, { fieldName: 'age', operation: 'sum' }] },
  }), /cannot contain duplicates/i)
  assert.throws(() => contracts.validateBoardPreset({
    ...sampleBoardPreset,
    config: { ...sampleBoardPreset.config, summaries: [{ fieldName: 'age', operation: 'count' }] },
  }), /operation must be avg/i)
  assert.throws(() => contracts.validateBoardPreset({
    ...sampleBoardPreset,
    config: { ...sampleBoardPreset.config, summaries: [{ fieldName: 'age', operation: 'average' }] },
  }), /operation must be avg/i)
  assert.deepEqual(contracts.validateViewPresetSet({
    presets: [sampleListPreset, sampleTablePreset],
    version: 1,
  }), {
    presets: [sampleListPreset, sampleTablePreset],
    version: 1,
  })
})

test('validates ControlledFilterProps ownership and preserves native filter data', () => {
  assert.equal(contracts.isControlledFilterProps({}), true)
  assert.equal(contracts.isControlledFilterProps({ filter: undefined, onFilterChange: () => {} }), true)
  assert.equal(contracts.isControlledFilterProps({ filter: { x: { _eq: 'sample' } }, onFilterChange: () => {} }), true)
  assert.equal(contracts.isControlledFilterProps({ filter: { x: 'sample' }, onFilterChange: () => {} }), false)
  assert.equal(contracts.isControlledFilterProps({ filter: { 'account.name': { _eq: 'Acme' } }, onFilterChange: () => {} }), false)
  const filter = { _not: { _or: [{ status: { _in: ['open', 'pending'] } }, { archived: { _eq: true } }] } }
  assert.deepEqual(contracts.validateControlledFilterProps({ filter, onFilterChange: () => {} }).filter, filter)
  assert.throws(() => contracts.validateControlledFilterProps({ filter: { x: 'sample' }, onFilterChange: () => {} }), /RecordWhere/i)
  assert.throws(() => contracts.validateControlledFilterProps({ filter: { 'account.name': { _eq: 'Acme' } }, onFilterChange: () => {} }), /dotted relationship paths/i)
  assert.deepEqual(contracts.validateControlledFilterProps({ filter: undefined }), {})
  assert.throws(() => contracts.validateControlledFilterProps({ onFilterChange: () => {} }), /filter/i)
  assert.throws(() => contracts.validateControlledFilterProps({ filter: undefined, onFilterChange: 'not-a-fn' }), /function/i)
})

test('ListView mounts <simple-record-view> adapter without RecordHandle', async () => {
  mountBehavior = 'ready'
  const requests = []
  const client = createMockClient({
    hostUiTransport: {
      request: async (request) => {
        requests.push(request)
        return { ok: true, protocol: 1, requestId: request.requestId, result: { closed: true, id: 'panel-1' } }
      },
    },
  })
  const container = createConnectedContainer()
  const root = createRoot(container)
  let openedRecord = null

  await act(async () => {
    root.render(createElement(react.ListView, {
      client,
      onItemOpen: (ref) => { openedRecord = ref },
      preset: sampleListPreset,
      source: sampleSource,
    }))
  })

  const element = container.querySelector('simple-record-view')
  assert.ok(element, '<simple-record-view> custom element must be mounted')
  assert.equal(element.style.display, 'block')
  assert.equal(element.style.width, '100%')
  assert.equal(element.style.height, '100%')
  assert.equal(container.querySelector('[data-simple-managed-record-view]').style.height, '100%')
  assert.equal(element.viewKind, 'list')
  assert.deepEqual(element.source, sampleSource)
  assert.deepEqual(element.preset, sampleListPreset)
  assert.equal(element.client, undefined, 'the runtime element receives only its private data bridge')
  assert.equal(typeof element.graphql, 'function')
  assert.equal(element.propertyUpdateCount, 1)

  element.onItemOpen?.({ appId: 'acme.crm', kind: 'record', recordId: 'rec-1', tableName: 'ticket' })
  assert.deepEqual(openedRecord, { appId: 'acme.crm', kind: 'record', recordId: 'rec-1', tableName: 'ticket' })
  assert.equal(requests.length, 0, 'an explicit onItemOpen callback replaces the default host open')

  await act(async () => root.unmount())
  container.remove()
})

test('opens records in the host panel by default on desktop', async () => {
  mountBehavior = 'ready'
  const requests = []
  const originalMatchMedia = window.matchMedia
  window.matchMedia = undefined
  const client = createMockClient({
    hostUiTransport: {
      request: async (request) => {
        requests.push(request)
        return { ok: true, protocol: 1, requestId: request.requestId, result: { closed: true, id: 'panel-1' } }
      },
    },
  })
  const container = createConnectedContainer()
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(createElement(react.ListView, { client, preset: sampleListPreset, source: sampleSource }))
    })

    container.querySelector('simple-record-view').onItemOpen({
      appId: 'acme.crm',
      kind: 'record',
      recordId: 'rec-1',
      tableName: 'ticket',
    })

    assert.equal(requests.length, 1)
    assert.equal(requests[0].operation, 'ui.panel.open')
    assert.deepEqual(requests[0].payload, {
      appId: 'acme.crm',
      kind: 'record',
      recordId: 'rec-1',
      tableName: 'ticket',
    })
  }
  finally {
    window.matchMedia = originalMatchMedia
    await act(async () => root.unmount())
    container.remove()
  }
})

test('opens records as a same-tab platform page by default on narrow screens', async () => {
  mountBehavior = 'ready'
  const originalMatchMedia = window.matchMedia
  const navigations = []
  window.matchMedia = () => ({ matches: true })
  const client = createMockClient({
    hostOrigin: 'https://acme.simple.lcl',
    navigationTransport: {
      navigate: payload => navigations.push(payload),
    },
  })
  const container = createConnectedContainer()
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(createElement(react.DataGrid, { client, preset: sampleTablePreset, source: sampleSource }))
    })

    container.querySelector('simple-record-view').onItemOpen({
      appId: 'acme.crm',
      kind: 'record',
      recordId: 'rec-1',
      tableName: 'ticket',
    })

    assert.deepEqual(navigations, [{
      destination: { appId: 'acme.crm', kind: 'record', recordId: 'rec-1', tableName: 'ticket' },
      target: 'same-tab',
      url: 'https://acme.simple.lcl/om/acme.crm/ticket/rec-1',
    }])
  }
  finally {
    window.matchMedia = originalMatchMedia
    await act(async () => root.unmount())
    container.remove()
  }
})

test('batches updated view props into one runtime element update', async () => {
  mountBehavior = 'ready'
  const client = createMockClient()
  const container = createConnectedContainer()
  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(react.ListView, {
      client,
      preset: sampleListPreset,
      source: sampleSource,
    }))
  })

  const element = container.querySelector('simple-record-view')
  assert.equal(element.propertyUpdateCount, 1)

  await act(async () => {
    root.render(createElement(react.ListView, {
      client,
      preset: { ...sampleListPreset, title: 'Updated Tickets' },
      source: sampleSource,
    }))
  })

  assert.equal(element.propertyUpdateCount, 2)
  assert.equal(element.preset.title, 'Updated Tickets')

  await act(async () => root.unmount())
  container.remove()
})

test('rejects non-function onItemOpen callbacks before mounting', async () => {
  const container = createConnectedContainer()
  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(react.ListView, {
      client: createMockClient(),
      onItemOpen: 'not-a-function',
      preset: sampleListPreset,
      source: sampleSource,
    }))
  })

  assert.match(container.querySelector('[role="alert"]')?.textContent ?? '', /onItemOpen must be a function/i)
  assert.equal(container.querySelector('simple-record-view'), null)

  await act(async () => root.unmount())
  container.remove()
})

test('validates the New and header visibility props before mounting', async () => {
  for (const [property, value] of [['showHeader', 'false'], ['showNewRecord', 1]]) {
    const container = createConnectedContainer()
    const root = createRoot(container)
    await act(async () => {
      root.render(createElement(react.ListView, {
        client: createMockClient(),
        preset: sampleListPreset,
        [property]: value,
        source: sampleSource,
      }))
    })

    assert.match(container.querySelector('[role="alert"]')?.textContent ?? '', new RegExp(`${property} must be a boolean`, 'i'))
    assert.equal(container.querySelector('simple-record-view'), null)
    await act(async () => root.unmount())
    container.remove()
  }
})

test('DataGrid mounts <simple-record-view> with table preset', async () => {
  mountBehavior = 'ready'
  const client = createMockClient()
  const container = createConnectedContainer()
  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(react.DataGrid, {
      client,
      preset: sampleTablePreset,
      source: sampleSource,
    }))
  })

  const element = container.querySelector('simple-record-view')
  assert.ok(element)
  assert.equal(element.viewKind, 'table')
  assert.deepEqual(element.preset, sampleTablePreset)
  assert.equal(element.onReferenceOpen, undefined, 'Reference opens must use the public onItemOpen callback')

  await act(async () => root.unmount())
  container.remove()
})

test('GalleryView, CalendarView, and TimelineView mount <simple-record-view> with typed presets', async () => {
  mountBehavior = 'ready'
  const client = createMockClient()
  const tile = { presentation: 'standard', titleFieldName: 'title', version: 1 }
  const cases = [
    {
      Component: react.GalleryView,
      kind: 'gallery',
      preset: { config: { tile }, id: 'gal-1', kind: 'gallery', title: 'Gallery' },
    },
    {
      Component: react.CalendarView,
      kind: 'calendar',
      preset: { config: { endDateFieldName: 'due_date', startDateFieldName: 'start_date', tile }, id: 'cal-1', kind: 'calendar', title: 'Calendar' },
    },
    {
      Component: react.TimelineView,
      kind: 'timeline',
      preset: { config: { endDateFieldName: 'due_date', laneFieldName: 'status', startDateFieldName: 'start_date', tile }, id: 'tl-1', kind: 'timeline', title: 'Timeline' },
    },
  ]

  for (const { Component, kind, preset } of cases) {
    const container = createConnectedContainer()
    const root = createRoot(container)
    await act(async () => {
      root.render(createElement(Component, { client, preset, source: sampleSource }))
    })
    const element = container.querySelector('simple-record-view')
    assert.ok(element, `${kind} should mount <simple-record-view>`)
    assert.equal(element.viewKind, kind)
    assert.deepEqual(element.preset, preset)
    await act(async () => root.unmount())
    container.remove()
  }
})

test('Board mounts <simple-record-view> and binds onMoveRequest', async () => {
  mountBehavior = 'ready'
  const client = createMockClient()
  const container = createConnectedContainer()
  const root = createRoot(container)
  let moveRequestHandled = null

  await act(async () => {
    root.render(createElement(react.Board, {
      client,
      onMoveRequest: async (req) => { moveRequestHandled = req },
      preset: sampleBoardPreset,
      source: sampleSource,
    }))
  })

  const element = container.querySelector('simple-record-view')
  assert.ok(element)
  assert.equal(element.viewKind, 'board')
  assert.deepEqual(element.preset, sampleBoardPreset)

  const moveReq = { from: 'todo', item: { appId: 'a', kind: 'record', recordId: '1', tableName: 't' }, laneFieldName: 'status', to: 'done' }
  await element.onMoveRequest?.(moveReq)
  assert.deepEqual(moveRequestHandled, moveReq)

  await act(async () => root.unmount())
  container.remove()
})

test('mounts the latest filters, source and callbacks after delayed runtime loading', async () => {
  let resolveRuntime
  globalThis.__recordViewRuntimeGate = new Promise((resolve) => {
    resolveRuntime = resolve
  })
  const runtime = {
    url: 'data:text/javascript,await globalThis.__recordViewRuntimeGate;export const version="delayed-view-test"',
    version: 'delayed-view-test',
  }
  const client = createMockClient({ runtime })
  const container = createConnectedContainer()
  const root = createRoot(container)
  const filter = { title: { _contains: 'updated' } }
  const source = { ...sampleSource, tableId: 'TBL000002' }
  const onFilterChange = () => {}
  try {
    await act(async () => root.render(createElement(react.ListView, { client, preset: sampleListPreset, source: sampleSource })))
    assert.equal(container.querySelector('simple-record-view'), null)
    await act(async () => root.render(createElement(react.ListView, { client, filter, onFilterChange, preset: sampleListPreset, source })))
    await act(async () => {
      resolveRuntime()
      await import(runtime.url)
    })
    const element = container.querySelector('simple-record-view')
    assert.ok(element)
    assert.deepEqual(element.filter, filter)
    assert.deepEqual(element.source, source)
    assert.strictEqual(element.onFilterChange, onFilterChange)
  }
  finally {
    await act(async () => root.unmount())
    container.remove()
    delete globalThis.__recordViewRuntimeGate
  }
})

test('updates props on mounted <simple-record-view> element without remounting', async () => {
  mountBehavior = 'ready'
  const client = createMockClient()
  const container = createConnectedContainer()
  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(react.ListView, {
      client,
      filter: undefined,
      onFilterChange: () => {},
      preset: sampleListPreset,
      source: sampleSource,
    }))
  })

  const element1 = container.querySelector('simple-record-view')
  assert.ok(element1)

  const updatedFilter = { status: { _eq: 'closed' } }

  await act(async () => {
    root.render(createElement(react.ListView, {
      client,
      filter: updatedFilter,
      onFilterChange: () => {},
      preset: sampleListPreset,
      source: sampleSource,
    }))
  })

  const element2 = container.querySelector('simple-record-view')
  assert.strictEqual(element2, element1, 'Element must not be remounted on controlled filter update')
  assert.deepEqual(element2.filter, updatedFilter)

  await act(async () => root.unmount())
  container.remove()
})

test('shows clear mount failure when SimpleClient is missing private UI bridge', async () => {
  const invalidClient = {}
  const container = createConnectedContainer()
  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(react.ListView, {
      client: invalidClient,
      preset: sampleListPreset,
      source: sampleSource,
    }))
  })

  const alert = container.querySelector('[role="alert"]')
  assert.ok(alert)
  assert.match(alert.textContent ?? '', /managed record view is unavailable/i)

  await act(async () => root.unmount())
  container.remove()
})

test('shows clear mount failure when preset kind does not match component', async () => {
  const client = createMockClient()
  const container = createConnectedContainer()
  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(react.ListView, {
      client,
      preset: sampleTablePreset, // Table preset passed to ListView!
      source: sampleSource,
    }))
  })

  const alert = container.querySelector('[role="alert"]')
  assert.ok(alert)
  assert.match(alert.textContent ?? '', /kind.*list/i)

  await act(async () => root.unmount())
  container.remove()
})

test('recovers automatically when an invalid preset is corrected', async () => {
  mountBehavior = 'ready'
  const client = createMockClient()
  const container = createConnectedContainer()
  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(react.ListView, {
      client,
      preset: sampleTablePreset,
      source: sampleSource,
    }))
  })

  assert.match(container.querySelector('[role="alert"]')?.textContent ?? '', /kind.*list/i)

  await act(async () => {
    root.render(createElement(react.ListView, {
      client,
      preset: sampleListPreset,
      source: sampleSource,
    }))
  })

  assert.equal(container.querySelector('[role="alert"]'), null)
  assert.ok(container.querySelector('simple-record-view'))

  await act(async () => root.unmount())
  container.remove()
})

test('reports missing sources without crashing and recovers when configured', async () => {
  mountBehavior = 'ready'
  const client = createMockClient()
  for (const source of [null, undefined]) {
    const container = createConnectedContainer()
    const root = createRoot(container)

    await act(async () => {
      root.render(createElement(react.ListView, { client, preset: sampleListPreset, source }))
    })

    assert.match(container.querySelector('[role="alert"]')?.textContent ?? '', /Record source must be an object/i)
    assert.equal(container.querySelector('simple-record-view'), null)

    await act(async () => {
      root.render(createElement(react.ListView, { client, preset: sampleListPreset, source: sampleSource }))
    })

    assert.equal(container.querySelector('[role="alert"]'), null)
    assert.deepEqual(container.querySelector('simple-record-view')?.source, sampleSource)
    await act(async () => root.unmount())
    container.remove()
  }
})

test('shows clear mount failure when element emits error and supports retry', async () => {
  mountBehavior = 'error'
  const client = createMockClient()
  const container = createConnectedContainer()
  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(react.ListView, {
      client,
      preset: sampleListPreset,
      source: sampleSource,
    }))
  })

  const alert = container.querySelector('[role="alert"]')
  assert.ok(alert)
  assert.match(alert.textContent ?? '', /failed to render/i)

  const retryButton = alert.querySelector('button')
  assert.ok(retryButton)

  mountBehavior = 'ready'
  await act(async () => {
    retryButton.click()
  })

  assert.equal(container.querySelector('[role="alert"]'), null)
  assert.ok(container.querySelector('simple-record-view'))

  await act(async () => root.unmount())
  container.remove()
})

test('uses the public record-creation capability in managed views', async () => {
  mountBehavior = 'ready'
  const requests = []
  const created = { appId: 'acme.crm', kind: 'record', recordId: 'REC000009', tableName: 'ticket' }
  const connectedClient = createMockClient({
    hostUiTransport: {
      request: async (request) => {
        requests.push(request)
        return { ok: true, protocol: 1, requestId: request.requestId, result: created }
      },
    },
  })
  const container = createConnectedContainer()
  const root = createRoot(container)

  await act(async () => {
    root.render(createElement(react.ListView, {
      client: connectedClient,
      preset: sampleListPreset,
      source: sampleSource,
    }))
  })

  const connectedElement = container.querySelector('simple-record-view')
  assert.equal(typeof connectedElement.onNewRecord, 'function')
  assert.deepEqual(await connectedElement.onNewRecord({ appId: 'acme.crm', tableName: 'ticket' }), created)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].operation, 'ui.createRecord.open')
  assert.deepEqual(requests[0].payload, { appId: 'acme.crm', tableName: 'ticket' })

  await act(async () => root.unmount())

  const standaloneClient = createMockClient()
  const standaloneRoot = createRoot(container)
  await act(async () => {
    standaloneRoot.render(createElement(react.DataGrid, {
      client: standaloneClient,
      preset: sampleTablePreset,
      source: sampleSource,
    }))
  })

  const standaloneElement = container.querySelector('simple-record-view')
  assert.equal(standaloneElement.onNewRecord, undefined)
  assert.equal(standaloneElement.onItemOpen, undefined, 'Desktop hosts without host UI support must not expose broken record-open links')

  await act(async () => standaloneRoot.unmount())
  container.remove()
})

test('shows a destructive host toast if opening a record panel fails', async () => {
  mountBehavior = 'ready'
  const toasts = []
  const originalConsoleError = console.error
  const originalMatchMedia = window.matchMedia
  console.error = () => {}
  window.matchMedia = undefined
  const client = createSimpleClient({
    dataTransport: { execute: async () => ({}) },
    hostUiTransport: {
      request: async () => {
        throw new Error('Wait a moment before opening another panel.')
      },
    },
    toastTransport: {
      showToast: options => toasts.push(options),
    },
  })
  const container = createConnectedContainer()
  const root = createRoot(container)

  try {
    await act(async () => {
      root.render(createElement(react.ListView, { client, preset: sampleListPreset, source: sampleSource }))
    })

    container.querySelector('simple-record-view').onItemOpen({
      appId: 'acme.crm',
      kind: 'record',
      recordId: 'rec-1',
      tableName: 'ticket',
    })
    await new Promise(resolve => setTimeout(resolve, 0))

    assert.equal(toasts.length, 1)
    assert.equal(toasts[0].variant, 'destructive')
    assert.match(toasts[0].description, /Wait a moment/)
  }
  finally {
    console.error = originalConsoleError
    window.matchMedia = originalMatchMedia
    await act(async () => root.unmount())
    container.remove()
  }
})
