# Contributing to @atrim/instrumentation

Thank you for your interest in contributing! This document provides guidelines for contributing to the project.

## Development Setup

### Prerequisites

- Node.js 20+ and pnpm 10+ (the workspace uses `workspace:*`, so npm will not install it)

### Getting Started

```bash
# Clone the repository
git clone https://github.com/atrim-ai/instrumentation.git
cd instrumentation

# Install dependencies
pnpm install

# Run tests
pnpm test

# Type check
pnpm typecheck

# Lint
pnpm lint

# Build
pnpm build
```

## Development Workflow

1. **Create a feature branch** from `main`
2. **Make your changes** following our coding standards
3. **Write tests** for new functionality
4. **Run tests and linting** before committing
5. **Create a pull request** with a clear description

## Coding Standards

### TypeScript

- Use strict TypeScript settings (no `any` except where absolutely necessary)
- Follow existing code style (enforced by ESLint and Prettier)
- Write comprehensive JSDoc comments for public APIs

### Testing

- Unit tests required for all new functionality
- Integration tests for framework integrations
- Target: >80% code coverage

### Commits

Follow conventional commits format:

```
feat: add support for custom span processors
fix: handle YAML parsing errors gracefully
docs: update configuration examples
test: add unit tests for the config loader
```

## Project Structure

```
packages/
├── web/               # @atrim/instrument-web (browser SDK, Effect 4 internally)
├── otel-ws-exporter/  # @atrim/otel-ws-exporter (OTLP over WebSocket)
└── core/              # private, Effect-free shared schema/pattern matcher, bundled into web
examples/
├── web-react/
└── web-vanilla/
```

### Key Principles

1. **Framework-agnostic public API** - Promise-based entry points; apps do not need Effect
2. **Effect-free core** - `packages/core` is bundled into `web`, so it imports no Effect
3. **Performance First** - Target <5% overhead
4. **Security by Default** - Validate all inputs, rate limit remote requests

## Testing

### Running Tests

```bash
# All tests
pnpm test

# Watch mode
pnpm test:watch

# Coverage
pnpm test:coverage

# Specific test file
pnpm --filter @atrim/instrument-web test pattern-matcher
```

### Writing Tests

```typescript
import { describe, it, expect } from 'vitest'

describe('PatternMatcher', () => {
  it('should match patterns correctly', () => {
    // Arrange
    const pattern = '^app\\.'
    const spanName = 'app.operation'

    // Act
    const result = shouldMatch Span(spanName, pattern)

    // Assert
    expect(result).toBe(true)
  })
})
```

## Documentation

### Code Documentation

- All public APIs must have JSDoc comments
- Include usage examples in JSDoc
- Document edge cases and error conditions

### README Updates

Update README.md when:
- Adding new public APIs
- Changing configuration options
- Adding new framework integrations

## Pull Request Process

1. **Ensure tests pass** (`pnpm test`)
2. **Lint code** (`pnpm lint`)
3. **Type check** (`pnpm typecheck`)
4. **Update documentation** if needed
5. **Fill out PR template** with:
   - Description of changes
   - Related issues
   - Breaking changes (if any)
   - Testing performed

## Code Review

Pull requests require:
- At least one approval from a maintainer
- All CI checks passing
- No merge conflicts

## Release Process

Releases use changesets:

1. Add a changeset to your PR: `pnpm changeset`
2. When it merges, the Release workflow opens a "version packages" PR
3. Merging that PR (maintainers only) publishes to npm

## Questions?

- Open an issue for bugs or feature requests
- Join our Discord for discussions (coming soon)
- Check existing issues before creating new ones

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
