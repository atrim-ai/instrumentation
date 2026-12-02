---
'@atrim/instrument-web': minor
---

Fix span filtering, the service resource and re-initialization.

- **`ignore_patterns` now drop spans** (#230). Matching spans were still exported, and so was everything with `instrumentation.enabled: false`. Filtering is per span, by name: dropping a span does not drop its children.
- **Breaking for direct users of `PatternSpanProcessor`:** it now wraps the processor that exports, `new PatternSpanProcessor(new SimpleSpanProcessor({ exporter }))`. Registered beside the exporting processor, as before, it could not filter anything.
- **`serviceName` and `serviceVersion` reach the exported resource** as `service.name` and `service.version` (#231). Spans used to say `unknown_service`.
- **`initializeInstrumentation()` works again after `shutdownSdk()`** (#231). Shutdown now unregisters the OpenTelemetry globals and disables the auto-instrumentations. Get tracers again after re-initializing.
- **XHR requests honor `http.ignore_outgoing_urls`** and skip the OTLP endpoints, as fetch requests already did (#231).
