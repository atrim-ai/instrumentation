---
'@atrim/instrument-web': minor
'@atrim/otel-ws-exporter': minor
---

Move to OpenTelemetry JS SDK 3 (`@opentelemetry/sdk-trace` 3.1, experimental packages 0.301, `@opentelemetry/auto-instrumentations-web` 0.70). SDK 3 pins `@opentelemetry/api` to 1.10.x; both packages now depend on `@opentelemetry/api ~1.10.0`. The SDK 2 line they used before capped the API below 1.10, so a fresh install of the previous versions got an API version outside that range.

`@atrim/instrument-web`:

- `initializeInstrumentation()` and `getSdkInstance()` return SDK 3's `TracerProvider` (from `@opentelemetry/sdk-trace`) instead of SDK 2's `WebTracerProvider`. SDK 3 removed `@opentelemetry/sdk-trace-web` and `@opentelemetry/sdk-trace-base`.
- Registration is unchanged: the global tracer provider, the W3C trace-context + baggage propagator, and the context manager (`StackContextManager`, or Zone.js with `useZoneContext`). The optional `@opentelemetry/context-zone` peer moves to `^3.1.1`.
- `PatternSpanProcessor` implements SDK 3's `SpanProcessor`.
- Spans from the fetch and XHR auto-instrumentations use the current HTTP semantic-convention names (`http.request.method`, `url.full`, `http.response.status_code`) instead of the old ones (`http.method`, `http.url`, `http.status_code`). This changed upstream in the 0.221 experimental packages.

`@atrim/otel-ws-exporter`: `WebSocketTraceExporter` implements SDK 3's `SpanExporter`; use it with an SDK 3 `TracerProvider` (`new SimpleSpanProcessor({ exporter })`). The README shows the browser and Node.js setup.
