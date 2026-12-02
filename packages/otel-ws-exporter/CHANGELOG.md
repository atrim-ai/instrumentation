# @atrim/otel-ws-exporter

## 0.9.1

### Patch Changes

- 884e77e: Pin `@opentelemetry/core` and `sdk-trace` to 3.1.1, and `otlp-exporter-base` and `otlp-transformer` to 0.301.2, the versions `@atrim/instrument-web` uses. The looser ranges let a fresh install bring in a second version of `@opentelemetry/core`.

## 0.9.0

### Minor Changes

- 86244f3: **Breaking:** move to OpenTelemetry JS SDK 3 (`@opentelemetry/sdk-trace` 3.1, experimental packages 0.301, `@opentelemetry/auto-instrumentations-web` 0.70). A minor bump because both packages are pre-1.0.

  - **API version:** SDK 3 pins `@opentelemetry/api` to 1.10.x, and both packages now depend on `@opentelemetry/api ~1.10.0`. The SDK 2 line they used before capped the API below 1.10, so a fresh install of the previous versions got an API version outside that range.
  - **Node.js:** SDK 3 requires Node.js >= 22.15.0, so both packages now declare `engines.node >=22.15.0`. They previously declared >=20.

  `@atrim/instrument-web`:

  - **Return type:** `initializeInstrumentation()` and `getSdkInstance()` return SDK 3's `TracerProvider` (from `@opentelemetry/sdk-trace`) instead of SDK 2's `WebTracerProvider`. SDK 3 removed `@opentelemetry/sdk-trace-web` and `@opentelemetry/sdk-trace-base`, and its provider has no `register()`.
  - **Registration is unchanged:** the global tracer provider, the W3C trace-context + baggage propagator, and the context manager (`StackContextManager`, or Zone.js with `useZoneContext`). The optional `@opentelemetry/context-zone` peer moves to `^3.1.1`.
  - `PatternSpanProcessor` implements SDK 3's `SpanProcessor`.
  - **Auto-instrumented spans change shape.** This comes from the upstream instrumentations adopting the current HTTP semantic conventions. Update any dashboards, queries or `instrument_patterns` / `ignore_patterns` that depend on the old names:
    - **fetch:** the span name changes from `HTTP GET` to `GET` (XHR spans were already named by method), and `component` is no longer set.
    - **fetch / XHR:**
      - `http.method` becomes `http.request.method`, `http.url` becomes `url.full`, and `http.status_code` becomes `http.response.status_code`
      - `server.address` and `server.port` are added
      - `http.status_text`, `http.host`, `http.scheme`, `http.user_agent` and `http.response_content_length` are no longer set
      - responses with status 400 or higher now mark the span ERROR and set `error.type`; before, that needed an opt-in
    - **document load:** `http.url` becomes `url.full`, `http.user_agent` becomes `user_agent.original`, and `http.response_content_length` is no longer set.
    - **fetch, XHR and document load:** `url.full` is redacted (credentials and sensitive query parameters are removed).
  - **Manual spans:** `annotateHttpRequest()` now writes the same current names: `http.request.method`, `url.full` and `http.response.status_code`.

  `@atrim/otel-ws-exporter`: `WebSocketTraceExporter` implements SDK 3's `SpanExporter`, so use it with an SDK 3 `TracerProvider` (`new SimpleSpanProcessor({ exporter })`); it no longer fits SDK 2 processors. The README shows the browser and Node.js setup.

## 0.8.0

### Minor Changes

- Align all packages to 0.8.0 for consistent versioning across the monorepo

## 0.2.0

### Minor Changes

- f0ec254: Bundle SDK Deps and WebSocket Exporter
