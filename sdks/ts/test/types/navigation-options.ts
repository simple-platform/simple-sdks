// Compile check, run by `pnpm typecheck`: code written against the path-only
// NavigationOpenOptions keeps compiling now that open() also takes a url.
import type {
  NavigationOpenOptions,
  NavigationOpenUrlOptions,
  SimpleNavigationClient,
} from '../../src/space/index.js'

// An interface can still extend the options.
export interface LabeledOpenOptions extends NavigationOpenOptions {
  label: string
}

// `path` still reads as a string.
export function pathLength(options: NavigationOpenOptions): number {
  const path: string = options.path
  return path.length
}

export function openLabeled(client: SimpleNavigationClient, options: LabeledOpenOptions): void {
  client.open(options)
}

export function openBoth(client: SimpleNavigationClient, url: NavigationOpenUrlOptions): void {
  client.open({ path: '/tasks/1' })
  client.open({ path: '/tasks/1', target: 'new-tab' })
  client.open(url)
  client.open({ target: 'new-tab', url: 'https://example.com/help' })
  // @ts-expect-error A url opens only in a new tab.
  client.open({ target: 'same-tab', url: 'https://example.com/help' })
  // @ts-expect-error A url needs a target.
  client.open({ url: 'https://example.com/help' })
  // @ts-expect-error Options hold a path or a url, never both.
  client.open({ path: '/tasks/1', target: 'new-tab', url: 'https://example.com/help' })
}

// A hand-built client must accept both option shapes, so one whose open() takes
// only the path options is refused.
export function pathOnlyClient(go: (path: string) => void): SimpleNavigationClient {
  const client: SimpleNavigationClient = {
    // @ts-expect-error open() must also accept NavigationOpenUrlOptions.
    open: (options: NavigationOpenOptions) => go(options.path),
  }
  return client
}
