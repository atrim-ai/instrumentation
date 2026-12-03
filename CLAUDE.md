# @atrim/instrumentation - AI Assistant Context

## Project Overview

A pnpm + turbo monorepo, released with changesets. It holds one published package:
`packages/otel-ws-exporter` → `@atrim/otel-ws-exporter`, an OTLP span exporter over WebSocket.

`@atrim/instrument-node` and `@atrim/instrument-web` used to live here. They were removed in
2026-12 (atrim uses the standard OpenTelemetry packages); their published releases remain on npm.

## Commands

```bash
pnpm install
pnpm build            # turbo: all packages
pnpm typecheck
pnpm lint
pnpm test             # unit tests
pnpm test:integration # otel-ws-exporter integration tests
pnpm format:check     # prettier, packages/**/*.ts
pnpm changeset        # describe a release-worthy change
```

The pre-commit hook runs `format:check`, `typecheck` and `lint`. CI runs unit tests with
coverage; `otel-ws-exporter` enforces its thresholds in `vitest.config.ts`.

## Conventions

- Tests live in each package's `test/unit/` (and `test/integration/`), never next to source.
- Release: merging a PR with a changeset makes the Release workflow open a "version packages" PR;
  merging that PR publishes to npm. Publishing is outward-facing; only merge the version PR when
  asked to.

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
