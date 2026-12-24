# Simple Platform SDKs

Official SDKs and Space UI kit for building [Simple Platform](https://simple.dev) Actions and Spaces.

## Packages

| Package                  | Registry                                         | Status    | Source & Docs                                      |
| ------------------------ | ------------------------------------------------ | --------- | -------------------------------------------------- |
| `@simpleplatform/sdk`    | npm (TypeScript / Space SDK)                     | Available | [sdks/ts/README.md](sdks/ts/README.md)             |
| `@simpleplatform/ui-kit` | npm (Space UI components & tokens)               | Alpha     | [sdks/space-ui/README.md](sdks/space-ui/README.md) |
| `simpleplatform-sdk`     | crates.io (Rust WASM SDK)                        | Available | [sdks/rust/README.md](sdks/rust/README.md)         |
| Go SDK                   | Internal TinyGo module (`simple/simple-sdks/go`) | Internal  | See `simple/simple-sdks/go/`                       |
| Python SDK               | Planned                                          | Planned   | `sdks/python`                                      |

npm supports scopes (`@simpleplatform/sdk`), while crates.io uses unscoped crate names (`simpleplatform-sdk`).

## Capabilities

- **GraphQL data access:** Query and mutate tenant records through the generated GraphQL API.
- **AI operations:** Call structured extraction, summarization, and document/web helpers from Actions and Behaviors.
- **HTTP, storage, settings, and tasks:** Call external APIs, stage files, read encrypted settings, and start agent tasks via host bindings.
- **Embedded Spaces & UI Kit:** Connect browser Spaces with `@simpleplatform/sdk/space` and reuse platform theme tokens and managed views via `@simpleplatform/ui-kit`.

## Quick start

### TypeScript (`@simpleplatform/sdk`)

```bash
pnpm add @simpleplatform/sdk
```

```typescript
import simple from '@simpleplatform/sdk'

simple.Handle(async (request) => {
  const data = request.parse<{ name: string }>()
  return { message: `Hello, ${data.name}!` }
})
```

### Space SDK & UI Kit

Use `@simpleplatform/sdk/space` for browser-safe Space host calls (`data`, `records`, `documents`, `tasks`, `actions`, `navigation`, `ui.confirm`, `ui.createRecord`, `ui.panel`, `ui.header`, `ui.tabs`, `ui.toast`) and `@simpleplatform/ui-kit` for canonical theme tokens (`@simpleplatform/ui-kit/tokens`, `@simpleplatform/ui-kit/theme.css`) and managed React components (`StatusBadge`, `RecordForm`, `RecordActivity`, `ListView`, `DataGrid`, `Board`). See [sdks/space-ui/README.md](sdks/space-ui/README.md).

### Rust (`simpleplatform-sdk`)

```bash
cargo add simpleplatform-sdk
```

```rust
use simpleplatform_sdk::prelude::*;

#[derive(Deserialize, Schema)]
struct Input {
    /// Who to greet.
    #[simple(length(min = 1, max = 80))]
    name: String,
}

#[derive(Serialize)]
struct Output {
    message: String,
}

/// Greet someone by name.
///
/// @tool
/// @shortdesc Greet someone by name.
/// @usewhen A caller wants a greeting for a person.
fn handler(request: Request<Input>) -> Result<Output, Error> {
    Ok(Output {
        message: format!("Hello, {}!", request.data.name),
    })
}

fn main() { simple::run(handler) }
```

Build and test Rust actions with `simple build <app>/<action>` and `simple test <app> -a <action>`. See [sdks/rust/README.md](sdks/rust/README.md).

## Development

Install [Devbox](https://www.jetify.com/devbox) and enter `devbox shell`. Toolchain versions are pinned once in `devbox.json` (CI reads them from the same file).

```bash
pnpm install
pnpm --filter @simpleplatform/sdk build
pnpm --filter @simpleplatform/ui-kit test
pnpm lint
```

For the Rust workspace (`sdks/rust`, outside the pnpm workspace):

```bash
cd sdks/rust
cargo test
cargo clippy --all-targets -- -D warnings
cargo build --target wasm32-wasip1 --release --examples
```

## Repository layout

```text
simple-sdks/
├── sdks/
│   ├── ts/          # @simpleplatform/sdk (Actions + /space browser entry)
│   ├── space-ui/    # @simpleplatform/ui-kit (tokens, contracts, elements, React)
│   ├── rust/        # simpleplatform-sdk + macros/
│   ├── go/          # Placeholder for public Go SDK
│   └── python/      # Placeholder for Python SDK
├── devbox.json
└── pnpm-workspace.yaml
```

## Commit and release rules

Every commit and PR title must match `type(scope): subject` (`commitlint.config.cjs`). Because this repository squash-merges and routes releases by scope, every PR title needs one valid scope:

| Scope              | Covers                        | Release tag        |
| ------------------ | ----------------------------- | ------------------ |
| `sdk-ts`           | `sdks/ts`                     | `v<x.y.z>-ts`      |
| `sdk-space`        | `sdks/ts/src/space`           | `v<x.y.z>-ts`      |
| `sdk-ui`           | `sdks/space-ui`               | `v<x.y.z>-kit`     |
| `sdk-rust`         | `sdks/rust`                   | `v<x.y.z>-rust`    |
| `sdk-go`, `sdk-py` | Go / Python SDKs              | —                  |
| `repo`             | Root docs, tooling, workflows | No package release |
| `deps`, `deps-dev` | Dependency updates            | —                  |

## Documentation and support

- **Docs:** [simple.dev/docs](https://simple.dev/docs)
- **Issues:** [github.com/simple-platform/simple-sdks/issues](https://github.com/simple-platform/simple-sdks/issues)
- **License:** Apache 2.0 ([LICENSE](LICENSE))
