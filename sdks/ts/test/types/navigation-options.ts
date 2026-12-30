// Compile check, run by `pnpm typecheck`: verifies the typed Space SDK vNext
// navigation destinations, navigation.params, ui.confirm, and zero-legacy bounds.
import type {
  ConfirmOptions,
  NavigationDestination,
  NavigationUrlDestination,
  PanelContent,
  SimpleClient,
  SimpleNavigationClient,
} from '../../src/space/index.js'

export function openDestinations(client: SimpleNavigationClient, external: NavigationUrlDestination): void {
  client.open({ kind: 'record', recordId: 'REC-1', tableName: 'work_order' })
  client.open({ appId: 'app.ops', kind: 'record', recordId: 'REC-1', tab: 'terms', tableName: 'work_order', target: 'new-tab' })
  client.open({ kind: 'table', tableName: 'work_order' })
  client.open({ kind: 'space', params: { job: 'J-1' }, space: 'time-review', tab: 'pending' })
  client.open({ documentId: 'DOC-1', kind: 'knowledge' })
  client.open({ kind: 'task' })
  client.open({ kind: 'task', target: 'new-tab', taskId: 'TSK-1' })
  client.open(external)
  client.open({ kind: 'url', target: 'new-tab', url: 'https://example.com/help' })

  // @ts-expect-error Legacy path navigation has been removed.
  client.open({ path: '/tasks/1' })
  // @ts-expect-error A url opens only in a new tab.
  client.open({ kind: 'url', target: 'same-tab', url: 'https://example.com/help' })
  // @ts-expect-error A url needs a target.
  client.open({ kind: 'url', url: 'https://example.com/help' })
}

export function useParamsAndHostUi(simple: SimpleClient): void {
  const params = simple.navigation.params.get()
  const view: string | undefined = params.viewId
  void view

  simple.navigation.params.set({ filter: 'open', selected: null }, { replace: true })
  const unsubscribe = simple.navigation.params.subscribe((next) => {
    const filter: string | undefined = next.filter
    void filter
  })
  unsubscribe()

  const confirmOpts: ConfirmOptions = {
    confirmLabel: 'Archive',
    description: 'This moves the work order out of active dispatch.',
    title: 'Archive work order?',
    variant: 'destructive',
  }
  void simple.ui.confirm.open(confirmOpts)
  void simple.ui.toast.show({ title: 'Saved', variant: 'success' })

  const validPanel: PanelContent = { kind: 'space', space: 'solar-walkthrough' }
  void simple.ui.panel.open(validPanel)
  void simple.ui.panel.open({ kind: 'record', recordId: 'REC-1', tableName: 'work_order' })
  void simple.ui.createRecord.open({ tableName: 'work_order' })
  void simple.records.open({ recordId: 'REC-1', tableName: 'work_order' })

  // @ts-expect-error Legacy spaceId has been removed in favor of space name.
  const invalidPanel: PanelContent = { kind: 'space', spaceId: 'SPC000001' }
  void invalidPanel

  const dest: NavigationDestination = { kind: 'table', tableName: 'work_order' }
  void dest

  const canWriteParams: boolean = simple.capabilities.navigation.paramsWrite
  const hasPrimaryForm: boolean = simple.capabilities.records.primaryForm
  const hasTabs: boolean = simple.capabilities.ui.tabs
  const mountMode: string | undefined = simple.context.params?.mode
  void canWriteParams
  void hasPrimaryForm
  void hasTabs
  void mountMode
  if (simple.context.kind === 'app') {
    const appId: string = simple.context.applicationId
    void appId
  }
}
