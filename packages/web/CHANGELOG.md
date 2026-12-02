# @atrim/instrument-web

## 0.11.2

### Patch Changes

- 884e77e: Pin `@opentelemetry/core`, `resources` and `sdk-trace` to 3.1.1 and `exporter-trace-otlp-http` to 0.301.2. The 0.301.2 packages require exactly 3.1.1, so once 3.1.2 was released, a fresh install got both versions, and an app could bundle several copies of `@opentelemetry/core`.

## 0.11.1

### Patch Changes

- b404488: Stop losing spans when many end at once (#236). Each span used to be its own export request, and the OTLP exporter refuses an export while 30 are pending, so a page load with many resources could lose spans, including `documentLoad`.

  - **Spans are now sent in batches of up to 20**, about 1 second after they end. A batch leaves as soon as 20 are waiting. While a slow collector is still answering, the next batch waits.
  - **Pending spans are also sent when the page is hidden** and on `shutdownSdk()`.
  - **What can still be lost:**
    - the spans still waiting when a tab crashes, or that end after the page was hidden and it then closes within about a second
    - when leaving a page, whatever is still being sent beyond about 60 KB in total, for example part of 60 spans of 1.4 KB
    - spans past the 2048 that can wait at once

## 0.11.0

### Minor Changes

- 9f96ad0: Fix span filtering, the service resource and re-initialization.

  - **`ignore_patterns` now drop spans** (#230). Matching spans were still exported, and so was everything with `instrumentation.enabled: false`. Filtering is per span, by name: dropping a span does not drop its children.
  - **Breaking for direct users of `PatternSpanProcessor`:** it now wraps the processor that exports, `new PatternSpanProcessor(new SimpleSpanProcessor({ exporter }))`. Registered beside the exporting processor, as before, it could not filter anything.
  - **`serviceName` and `serviceVersion` reach the exported resource** as `service.name` and `service.version` (#231). Spans used to say `unknown_service`.
  - **An ignore pattern with `enabled: false` is inactive**, as documented. It used to count as active.
  - **`initializeInstrumentation()` exports spans again after `shutdownSdk()`** (#231). Shutdown now removes the OpenTelemetry globals this package registered (never ones the host app registered first) and disables the auto-instrumentations. After re-initializing, get tracers again; the page-load spans are exported once more, `resourceFetch` spans cover later requests too, and click listeners added before the shutdown stay untraced.
  - **Initialize and shutdown calls run one at a time, in call order:** concurrent initializations share one instance, and the last call decides the outcome. A failed initialization undoes its registrations.
  - **XHR requests honor `http.ignore_outgoing_urls`** and skip the OTLP endpoints, as fetch requests already did (#231). An excluded request also gets no `traceparent` header.

## 0.10.0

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

## 0.9.1

### Patch Changes

- 7169e46: Move to zod 4 (`zod ^4.6.6`). zod 3, and zod 4 below 4.6.6, are affected by GHSA-mrhx-c7xc-m3w5 (high: memory exhaustion while validating oversized constrained collections). The config schema's defaults are unchanged: nested sections that default to `{}` use zod 4's `.prefault({})`, which, like zod 3's `.default({})`, fills in their inner defaults. The accept/reject set is unchanged with one exception: non-finite numbers (YAML `.inf`, `-.inf`) are now rejected. A `ConfigValidationError`'s `cause` is a zod 4 `ZodError`, so its issue codes and message text follow zod 4 (for example `invalid_value` instead of `invalid_enum_value`); the error's own `message` is unchanged.

  An app that does not already use zod 4 bundles about 19 kB (gzip) more than zod 3.

## 0.9.0

### Minor Changes

- 168d4dc: Move `@atrim/instrument-web` to Effect 4 (`effect ^4.1.7`) and drop its `@effect/platform` dependency, so an app on Effect 4 bundles one copy of Effect instead of two.
  - `@atrim/instrument-web` (breaking, hence the minor bump at 0.x): the export names are unchanged, and two things change with the Effect major:
    - `WebConfigLoaderLive` is now an Effect 4 `Layer`, and the exported error classes (`ConfigError`, `ConfigUrlError`, `ConfigValidationError`, `ConfigFileError`, `InitializationError`, `ExportError`, `ShutdownError`) extend Effect 4's `Data.TaggedError`. They do not work inside an Effect 3 program.
    - A config-load failure is now the tagged error itself, not an Effect 3 `FiberFailure` wrapper. `loadConfig` / `loadConfigFromInline` reject with it, so `instanceof ConfigValidationError` (and the others) works; its `message` is unchanged, but its `name` is now `<Tag>` instead of `(FiberFailure) <Tag>`, and any text that embeds it changes accordingly (for example `initializeInstrumentation`'s `Failed to initialize OpenTelemetry SDK: …` error).

### Patch Changes

- 7ebda39: Fix the published type declarations: `index.d.ts` re-exported `InstrumentationConfig`, `PatternConfig`, `PatternMatcher` and the pattern helpers from `@atrim/instrument-core`, a private package that was never published, so consumers saw a "Cannot find module" error, or silently got `any` with `skipLibCheck`. The private core package is folded into `@atrim/instrument-web`, and the declarations are now self-contained.

  `zod` becomes a runtime dependency (`^3.22.0`): the config types are Zod-inferred, and `zod` used to be copied into the bundle. An app whose own `zod` satisfies `^3.22.0` now shares one copy.

  The `config` option of `initializeInstrumentation` now takes the new `InstrumentationConfigInput` type (the schema's input), so a config may omit fields the schema defaults, such as `instrumentation.logging`. `InstrumentationConfig` stays the validated output type.

## 0.8.0

### Minor Changes

- Align all packages to 0.8.0 for consistent versioning across the monorepo

## 0.7.0

### Minor Changes

- 60e56c4: Remove unused Effect package overrides and resolve version mismatches
  - Removed pnpm overrides for unused `@effect/cluster`, `@effect/rpc`, and `@effect/sql` packages
  - Added `peerDependencyRules.ignoreMissing` to suppress peer dependency warnings
  - Allow pnpm to auto-resolve compatible versions for transitive Effect dependencies

## 0.6.0

### Minor Changes

- f0ec254: Bundle SDK Deps and WebSocket Exporter

## 0.5.3

### Patch Changes

- 1c426c1: Use StackContextManager by default to avoid passive event listener issues with zone.js (e.g., in Angular apps). ZoneContextManager can still be explicitly enabled via `useZoneContextManager: true` option.

## 0.5.2

### Patch Changes

- acf1a93: fix: use StackContextManager by default to avoid passive event listener issues

  Zone.js monkey-patches event listeners and can register wheel/touch events as passive by default, which breaks libraries that call `preventDefault()` on these events (e.g., Monaco Editor, CodeMirror, Leaflet).

  **Changes:**
  - Default to `StackContextManager` (lightweight, no side effects)
  - Add `useZoneContext` option to opt-in to Zone.js when needed
  - When Zone.js is enabled, configure `__zone_symbol__PASSIVE_EVENTS` to disable passive events
  - Make `@opentelemetry/context-zone` an optional peer dependency
  - Dynamically import Zone.js only when `useZoneContext: true`

  **Migration:** If you need Zone.js context propagation, add `useZoneContext: true`:

  ```typescript
  await initializeInstrumentation({
    serviceName: 'my-app',
    useZoneContext: true
  })
  ```

## 0.5.1

### Patch Changes

- c9cca11: Add configurable trace context propagation with CORS guidance

## 0.5.0

### Minor Changes

- 8cc6b6a: Set all to the same 0.5.0 version to align with node and web packages functional
