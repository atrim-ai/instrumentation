---
'@atrim/otel-ws-exporter': patch
---

Pin `@opentelemetry/core` and `sdk-trace` to 3.1.1, and `otlp-exporter-base` and `otlp-transformer` to 0.301.2, the versions `@atrim/instrument-web` uses. The looser ranges let a fresh install bring in a second version of `@opentelemetry/core`.
