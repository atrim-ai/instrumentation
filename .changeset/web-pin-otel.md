---
'@atrim/instrument-web': patch
---

Pin `@opentelemetry/core`, `resources` and `sdk-trace` to 3.1.1 and `exporter-trace-otlp-http` to 0.301.2. The 0.301.2 packages require exactly 3.1.1, so once 3.1.2 was released, a fresh install got both versions, and an app could bundle several copies of `@opentelemetry/core`.
