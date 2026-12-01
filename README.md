# @atrim/instrumentation

OpenTelemetry instrumentation packages: a browser SDK, and an OTLP-over-WebSocket exporter for the browser and Node.js.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

## Packages

| Package | Description | Status |
|---------|-------------|--------|
| [@atrim/instrument-web](./packages/web) | Browser/React | [![npm](https://badge.fury.io/js/%40atrim%2Finstrument-web.svg)](https://www.npmjs.com/package/@atrim/instrument-web) |
| [@atrim/otel-ws-exporter](./packages/otel-ws-exporter) | OTLP span exporter over WebSocket | [![npm](https://badge.fury.io/js/%40atrim%2Fotel-ws-exporter.svg)](https://www.npmjs.com/package/@atrim/otel-ws-exporter) |

`@atrim/instrument-node` was removed from this repository; its published releases remain on npm.

## Quick Start

```bash
npm install @atrim/instrument-web
```

```typescript
import { initializeInstrumentation } from '@atrim/instrument-web'

await initializeInstrumentation({ serviceName: 'my-app' })
```

See the [@atrim/instrument-web README](./packages/web/README.md) for full documentation.

## Documentation

- [Configuration](./docs/configuration.md)
- [Examples](./examples/)
- [Troubleshooting](./docs/TROUBLESHOOTING.md)

## Contributing

See [DEVELOPERS.md](./DEVELOPERS.md) for development setup and contribution guidelines.

## License

MIT
