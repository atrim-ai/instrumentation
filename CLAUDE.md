# @atrim/instrumentation - AI Assistant Context

## Project Overview

A pnpm + turbo monorepo of OpenTelemetry packages for the browser, released with changesets.

| Package | Published | What it is |
|---|---|---|
| `packages/web` → `@atrim/instrument-web` | yes | Browser SDK setup: `initializeInstrumentation()`, OTLP exporter, pattern-based span filtering, remote config loading |
| `packages/otel-ws-exporter` → `@atrim/otel-ws-exporter` | yes | OTLP span exporter over WebSocket |

`examples/web-react` and `examples/web-vanilla` are workspace apps built against the local `web`.

`@atrim/instrument-node` used to live here. It was removed in 2026-12; its published releases remain on npm.

## Effect

- `@atrim/instrument-web` depends on **Effect 4** (`effect ^4.1.7`). Its config loader
  (`packages/web/src/services/config-loader.ts`) and error classes (`packages/web/src/errors.ts`)
  are the only Effect code in the repo. HTTP comes from `effect/http`; there is no
  `@effect/platform` in an Effect 4 install.
- The config schema (Zod) lives in `packages/web/src/core/instrumentation-schema.ts` and the
  pattern matcher in `packages/web/src/core/pattern-matcher.ts`. `zod` is a runtime dependency of
  `web` because the exported config types are Zod-inferred: `InstrumentationConfig` is the
  validated output, `InstrumentationConfigInput` what callers pass (defaulted fields optional).
- Check every Effect API against the installed source (`packages/web/node_modules/effect/src`,
  and `effect/ai-docs/`), not memory. Effect 4 renamed or removed a lot of Effect 3
  (`Context.Tag` → `Context.Service`, `Effect.cachedFunction` → `Cache`, `TimeoutException` →
  `Cause.TimeoutError`, `runPromise` rejects with the error itself rather than a `FiberFailure`).
- Use Effect for async work, typed errors (`Data.TaggedError`) and services; keep the public API
  Promise-based (`loadConfig`, `initializeInstrumentation`) so non-Effect apps can use it.

## Commands

```bash
pnpm install
pnpm build            # turbo: all packages
pnpm typecheck
pnpm lint
pnpm test             # unit tests
pnpm test:integration # otel-ws-exporter integration tests
pnpm format:check     # prettier, packages/**/*.ts and examples/**/*.ts
pnpm changeset        # describe a release-worthy change
```

The pre-commit hook runs `format:check`, `typecheck` and `lint`. CI runs unit tests with
coverage; `web` enforces an 80% threshold on lines, functions, branches and statements.

## Conventions

- Tests live in each package's `test/unit/` (and `test/integration/`), never next to source.
- Release: merging a PR with a changeset makes the Release workflow open a "version packages" PR;
  merging that PR publishes to npm. Publishing is outward-facing; only merge the version PR when
  asked to.
- Config schema changes must keep the accept/reject set: a config file that validated before must
  still validate (the `effect:` block is accepted and ignored for that reason).

## AI Assistant Workflow Guidelines

### Review-Before-Implementation Process

**IMPORTANT:** Before making any major changes, creating PR descriptions, or making significant design/implementation decisions, you MUST:

1. **Create a proposal file** in `./tmp/[DATE]` directory with a descriptive name (e.g., `./tmp/2025-11-12/fiberset-tracing-fix-proposal.md`, `./tmp/2025-11-12/pr-body-draft.md`)
2. **Document the proposal** including:
   - Problem statement
   - Proposed solution(s)
   - Files to be changed
   - Design decisions and trade-offs
   - Examples of changes
3. **Wait for user approval** before proceeding with implementation
4. **Only after approval** should you implement changes or take next steps

**Examples of what requires review:**
- Adding new documentation sections (e.g., to TROUBLESHOOTING.md)
- Creating PR descriptions or commit messages
- Major refactoring or architectural changes
- New features or significant bug fixes
- Changes affecting public API
- Documentation structure changes

**Examples of what does NOT require review:**
- Reading files for investigation
- Running tests
- Searching codebase
- Small typo fixes
- Formatting changes

This workflow ensures alignment on design decisions before implementation and prevents wasted effort on unapproved approaches.

### Git Commit Workflow

**CRITICAL:** All git commits require explicit user approval. NEVER auto-commit changes.

**Required workflow:**

1. **Make code changes** when requested
2. **Run tests** to verify changes work correctly
3. **Show the user what changed** - Summarize the changes made
4. **Ask for explicit approval** before committing
5. **Only commit after user approves** the changes

**Example workflow:**
```
Assistant: I've made the following changes:
- Modified src/core/sdk-initializer.ts to add HTTP filtering
- Updated README.md with usage examples
- Added integration test in test/integration/http-filtering/

All tests are passing. Would you like me to commit these changes?

User: yes, please commit
```

**DO NOT commit without approval:**
- Never use git commit automatically
- Never create commits "just to save progress"
- Never commit during implementation without asking first
- Always wait for explicit user confirmation

**Analysis documents:** Files in `./tmp/[DATE]/` are for analysis only and should NEVER be committed to git. These are temporary working documents for discussion with the user.

## Gotchas and Common Issues

### Pattern Escaping
YAML requires double backslashes for regex escape sequences:
```yaml
# Correct
pattern: "^app\\."

# Incorrect (will not match)
pattern: "^app."
```
