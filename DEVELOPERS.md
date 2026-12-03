# Developer Guide

Development setup for the `@atrim/instrumentation` monorepo.

## Prerequisites

- Node.js 22.15+ (OpenTelemetry JS SDK 3 requires it)
- pnpm 10+

```bash
corepack enable
```

## Getting Started

```bash
git clone https://github.com/atrim-ai/instrumentation.git
cd instrumentation
pnpm install
pnpm build
```

## Commands

```bash
# Build
pnpm build                    # All packages
pnpm --filter @atrim/otel-ws-exporter build

# Test
pnpm test                     # Unit tests
pnpm test:integration         # Integration tests (otel-ws-exporter, local ws server)
pnpm test:all                 # Both

# Lint & Format
pnpm lint
pnpm format
```

## Monorepo Structure

```
atrim-instrumentation/
├── packages/
│   └── otel-ws-exporter/  # @atrim/otel-ws-exporter
├── docs/             # Documentation
└── turbo.json        # Turborepo config
```

## Publishing

### Dev Versions

```bash
pnpm publish:dev      # Snapshot of @atrim/otel-ws-exporter (scripts/publish-snapshot.sh)
```

### Production Releases

```bash
pnpm changeset        # Create changeset
git add .changeset && git commit -m "chore: add changeset"
# Merge PR → Changesets creates version PR → Merge to publish
```

## Architecture

See [CLAUDE.md](./CLAUDE.md) for detailed architecture documentation.
