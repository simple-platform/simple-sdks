# Review Rubric (`simple-sdks`)

Every pull request — human or agent-authored — is evaluated against these gates before merge.

## 1. Grading Oracles & Release Integrity

- PR titles and commits must obey `commitlint.config.cjs` (`type(scope): subject` with a single valid scope).
- Never skip, weaken, or delete tests to get green checks.
- Changes to `REVIEW.md`, `AGENTS.md`, `.github/`, `commitlint.config.cjs`, or release configs require `@simple-platform/engineering` review via `CODEOWNERS`.

## 2. Backwards Compatibility & Contracts

- `@simpleplatform/sdk` and `@simpleplatform/ui-kit` are consumed by Simple Platform and customer apps: never break existing subpath exports or public TypeScript types without a major version bump and migration note.
- Design tokens (`@simpleplatform/ui-kit/tokens`) and wire contracts (`@simpleplatform/ui-kit/contracts`) must remain the single source of truth with passing schema validation tests.

## 3. Verification Evidence

- Affected SDKs must pass local typecheck, build, and unit tests before PR creation.
- Keep PRs small, focused, and free of unrelated formatting churn.
- Public API, subpath export, error code, or token changes must update the matching `sdks/<pkg>/README.md` in this PR and keep the paired `https://simple.dev/docs` reference pages in sync.
- Cross-cutting SDK architectural decisions must update (or propose creating) `architecture_history/<project-name>.md` with a dated decision entry.
