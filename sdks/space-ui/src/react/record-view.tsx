import type { SimpleClient } from '@simpleplatform/sdk/space'
import type {
  BoardMoveRequestV1,
  BoardProps,
  CalendarViewProps,
  DataGridProps,
  GalleryViewProps,
  ListViewProps,
  RecordSourceV1,
  RecordViewPresetV1,
  RecordWhere,
  TimelineViewProps,
  TreeViewProps,
  ViewItemReferenceV1,
} from '../contracts/views.js'
import type { ManagedUiBridge } from './record-bridge.js'
import { useEffect, useRef, useState } from 'react'
import {
  RecordViewContractError,
  validateBoardPresetV1,
  validateCalendarPresetV1,
  validateControlledFilterPropsV1,
  validateDataGridPresetV1,
  validateGalleryPresetV1,
  validateListPresetV1,
  validateRecordSourceV1,
  validateTimelinePresetV1,
  validateTreePresetV1,
} from '../contracts/views.js'
import { loadRuntime, RuntimeLoadError } from '../runtime.js'
import { waitForElementMount } from './mount-boundary.js'
import { getManagedUiBridge } from './record-bridge.js'

export type ViewComponentKind
  = | 'board'
    | 'calendar'
    | 'gallery'
    | 'list'
    | 'table'
    | 'timeline'
    | 'tree'

interface RuntimeRecordViewElement extends HTMLElement {
  applyProperties?: (properties: RuntimeRecordViewProperties) => void
  filter?: RecordWhere
  filterControlled?: boolean
  graphql?: (document: string, variables?: Readonly<Record<string, unknown>>) => Promise<unknown>
  kind?: ViewComponentKind
  onFilterChange?: (filter: RecordWhere | undefined) => void
  onMoveRequest?: (request: BoardMoveRequestV1) => Promise<void>
  onNewRecord?: SimpleClient['ui']['createRecord']['open']
  onItemOpen?: (reference: ViewItemReferenceV1) => void
  preset?: RecordViewPresetV1
  showHeader?: boolean
  showNewRecord?: boolean
  source?: RecordSourceV1
  viewKind?: ViewComponentKind
}

interface RuntimeRecordViewProperties {
  filter?: RecordWhere
  filterControlled: boolean
  graphql: NonNullable<RuntimeRecordViewElement['graphql']>
  kind: ViewComponentKind
  onFilterChange?: (filter: RecordWhere | undefined) => void
  onItemOpen?: (reference: ViewItemReferenceV1) => void
  onMoveRequest?: (request: BoardMoveRequestV1) => Promise<void>
  onNewRecord?: SimpleClient['ui']['createRecord']['open']
  preset?: RecordViewPresetV1
  showHeader?: boolean
  showNewRecord?: boolean
  source: RecordSourceV1
  viewKind: ViewComponentKind
}

type LoadState
  = | { error: Error, kind: 'error' }
    | { kind: 'loading' }
    | { kind: 'ready' }

const VIEW_READY_EVENT = 'simple-record-view-ready'
const VIEW_ERROR_EVENT = 'simple-record-view-error'

interface GenericRecordViewProps {
  client: SimpleClient
  filter?: RecordWhere
  onFilterChange?: (filter: RecordWhere | undefined) => void
  onMoveRequest?: (request: BoardMoveRequestV1) => Promise<void>
  onItemOpen?: (reference: ViewItemReferenceV1) => void
  preset?: RecordViewPresetV1
  showHeader?: boolean
  showNewRecord?: boolean
  source: RecordSourceV1
  viewKind: ViewComponentKind
}

function validateRecordViewProps(props: GenericRecordViewProps): void {
  validateRecordSourceV1(props.source)
  if (props.showHeader !== undefined && typeof props.showHeader !== 'boolean')
    throw new RecordViewContractError('showHeader must be a boolean.')
  if (props.showNewRecord !== undefined && typeof props.showNewRecord !== 'boolean')
    throw new RecordViewContractError('showNewRecord must be a boolean.')
  switch (props.viewKind) {
    case 'calendar':
      validateCalendarPresetV1(props.preset)
      validateControlledFilterPropsV1(props)
      break
    case 'gallery':
      validateGalleryPresetV1(props.preset)
      validateControlledFilterPropsV1(props)
      break
    case 'list':
      validateListPresetV1(props.preset)
      validateControlledFilterPropsV1(props)
      break
    case 'table':
      validateDataGridPresetV1(props.preset)
      validateControlledFilterPropsV1(props)
      break
    case 'timeline':
      validateTimelinePresetV1(props.preset)
      validateControlledFilterPropsV1(props)
      break
    case 'tree':
      validateTreePresetV1(props.preset)
      validateControlledFilterPropsV1(props)
      break
    case 'board':
      validateBoardPresetV1(props.preset)
      validateControlledFilterPropsV1(props)
      if (props.onMoveRequest !== undefined && typeof props.onMoveRequest !== 'function')
        throw new RecordViewContractError('onMoveRequest must be a function.')
      break
  }
  if (props.onItemOpen !== undefined && typeof props.onItemOpen !== 'function')
    throw new RecordViewContractError('onItemOpen must be a function.')
}

function applyRecordViewProperties(
  element: RuntimeRecordViewElement,
  props: GenericRecordViewProps,
  bridge: ManagedUiBridge,
  isNarrowViewport: boolean,
): void {
  const defaultItemOpen = canOpenRecordInHost(bridge, isNarrowViewport)
    ? (reference: ViewItemReferenceV1) => openRecordInHost(props.client, reference, bridge)
    : undefined
  const properties: RuntimeRecordViewProperties = {
    filter: props.filter,
    filterControlled: typeof props.onFilterChange === 'function',
    graphql: bridge.graphql,
    kind: props.viewKind,
    onFilterChange: props.onFilterChange,
    onItemOpen: props.onItemOpen ?? defaultItemOpen,
    onMoveRequest: props.onMoveRequest,
    onNewRecord: bridge.hostUiAvailable ? props.client.ui.createRecord.open : undefined,
    preset: props.preset,
    showHeader: props.showHeader,
    showNewRecord: props.showNewRecord,
    source: props.source,
    viewKind: props.viewKind,
  }
  if (element.applyProperties) {
    element.applyProperties(properties)
    return
  }
  Object.assign(element, properties)
}

function canOpenRecordInHost(bridge: ManagedUiBridge, isNarrowViewport: boolean): boolean {
  return isNarrowViewport
    ? Boolean(bridge.navigationAvailable) || bridge.hostUiAvailable
    : bridge.hostUiAvailable
}

function isNarrowScreen(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 767px)').matches)
}

function useNarrowViewport(): boolean {
  const [narrow, setNarrow] = useState(isNarrowScreen)
  useEffect(() => {
    const mediaQuery = typeof window !== 'undefined' ? window.matchMedia?.('(max-width: 767px)') : undefined
    if (!mediaQuery)
      return
    setNarrow(Boolean(mediaQuery.matches))
    if (typeof mediaQuery.addEventListener !== 'function')
      return
    const handleChange = (event: MediaQueryListEvent) => setNarrow(event.matches)
    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [])
  return narrow
}

function notifyHostOpenFailure(client: SimpleClient, error: unknown): void {
  console.error('The managed record view could not open this record.', error)
  const description = error instanceof Error && error.message
    ? error.message
    : 'The managed record view could not open this record.'
  try {
    client.ui.toast.show({
      description,
      title: 'Unable to open record',
      variant: 'destructive',
    })
  }
  catch {
    // Hosts without toast negotiation cannot show a host toast.
  }
}

function openRecordInHost(client: SimpleClient, reference: ViewItemReferenceV1, bridge: ManagedUiBridge): void {
  try {
    if (isNarrowScreen() && bridge.navigationAvailable) {
      client.navigation.open({ appId: reference.appId, kind: 'record', recordId: reference.recordId, tableName: reference.tableName })
      return
    }
    void client.ui.panel.open({ ...reference }).catch((error: unknown) => {
      notifyHostOpenFailure(client, error)
    })
  }
  catch (error) {
    notifyHostOpenFailure(client, error)
  }
}

function RecordViewAdapter(props: GenericRecordViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const isNarrowViewport = useNarrowViewport()
  const bridge = getManagedUiBridge(props.client)

  const propsRef = useRef(props)
  propsRef.current = props
  const isNarrowRef = useRef(isNarrowViewport)
  isNarrowRef.current = isNarrowViewport
  const propsValidationError = useRef<string>()

  // Synchronize dynamic prop updates onto the mounted element without remounting
  useEffect(() => {
    try {
      validateRecordViewProps(props)
    }
    catch (err) {
      const error = err instanceof Error ? err : new Error('Invalid record view configuration.')
      if (propsValidationError.current !== error.message) {
        propsValidationError.current = error.message
        setState({ error, kind: 'error' })
      }
      return
    }

    if (propsValidationError.current) {
      propsValidationError.current = undefined
      if (containerRef.current?.querySelector('simple-record-view')) {
        setState({ kind: 'ready' })
      }
      else {
        setState({ kind: 'loading' })
        setAttempt(current => current + 1)
      }
    }

    const element = containerRef.current?.querySelector('simple-record-view') as RuntimeRecordViewElement | null
    if (element && bridge?.graphql) {
      applyRecordViewProperties(element, props, bridge, isNarrowViewport)
    }
  }, [
    bridge,
    isNarrowViewport,
    props.source,
    props.preset,
    props.filter,
    props.onFilterChange,
    props.onItemOpen,
    props.onMoveRequest,
    props.client,
    props.viewKind,
    props.showHeader,
    props.showNewRecord,
  ])

  useEffect(() => {
    if (!bridge) {
      setState({
        error: new Error('The managed record view is unavailable for this Space.'),
        kind: 'error',
      })
      return
    }

    try {
      validateRecordViewProps(props)
    }
    catch (err) {
      setState({
        error: err instanceof Error ? err : new Error('Invalid record view configuration.'),
        kind: 'error',
      })
      return
    }

    let disposed = false
    let failed = false
    let element: RuntimeRecordViewElement | undefined
    let disposeMount: (() => void) | undefined
    const mountController = new AbortController()

    const mount = async () => {
      try {
        if (bridge.runtime) {
          await loadRuntime(bridge.runtime)
        }

        if (!customElements.get('simple-record-view')) {
          throw new Error('The Simple UI Runtime did not register RecordView.')
        }

        if (disposed || !containerRef.current) {
          return
        }

        const currentProps = propsRef.current
        validateRecordViewProps(currentProps)
        element = document.createElement('simple-record-view') as RuntimeRecordViewElement
        element.style.display = 'block'
        element.style.width = '100%'
        element.style.height = '100%'
        applyRecordViewProperties(element, currentProps, bridge, isNarrowRef.current)

        const ready = waitForElementMount({
          element,
          errorEventName: VIEW_ERROR_EVENT,
          fallbackErrorMessage: 'The record view could not be rendered.',
          onPostMountError: (error) => {
            failed = true
            if (!disposed) {
              setState({ error, kind: 'error' })
            }
          },
          readyEventName: VIEW_READY_EVENT,
          signal: mountController.signal,
          timeoutMessage: 'The record view did not become ready in time.',
        })

        containerRef.current.replaceChildren(element)
        disposeMount = await ready
        if (!disposed && !failed) {
          setState({ kind: 'ready' })
        }
      }
      catch (error) {
        if (!disposed) {
          const failure = error instanceof RuntimeLoadError || error instanceof Error
            ? error
            : new Error('The Simple UI Runtime could not be loaded.')
          setState({ error: failure, kind: 'error' })
        }
      }
    }

    void mount()

    return () => {
      disposed = true
      mountController.abort()
      disposeMount?.()
      if (containerRef.current && element && containerRef.current.contains(element)) {
        containerRef.current.replaceChildren()
      }
    }
  }, [attempt, bridge, props.source?.kind, props.viewKind])

  return (
    <>
      {state.kind === 'error' && (
        <div role="alert">
          <p>{state.error.message}</p>
          <button
            onClick={() => {
              setState({ kind: 'loading' })
              setAttempt(current => current + 1)
            }}
            type="button"
          >
            Try again
          </button>
        </div>
      )}
      <div
        aria-busy={state.kind === 'loading' ? 'true' : undefined}
        data-simple-managed-record-view=""
        style={{ height: '100%', minHeight: 0 }}
        ref={containerRef}
      />
    </>
  )
}

export function CalendarView(props: CalendarViewProps) {
  return <RecordViewAdapter {...props} viewKind="calendar" />
}

export function GalleryView(props: GalleryViewProps) {
  return <RecordViewAdapter {...props} viewKind="gallery" />
}

export function ListView(props: ListViewProps) {
  return <RecordViewAdapter {...props} viewKind="list" />
}

export function DataGrid(props: DataGridProps) {
  return <RecordViewAdapter {...props} viewKind="table" />
}

export function Board(props: BoardProps) {
  return <RecordViewAdapter {...props} viewKind="board" />
}

export function TimelineView(props: TimelineViewProps) {
  return <RecordViewAdapter {...props} viewKind="timeline" />
}

export function TreeView(props: TreeViewProps) {
  return <RecordViewAdapter {...props} viewKind="tree" />
}
