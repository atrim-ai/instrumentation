---
'@atrim/instrument-web': minor
---

Fix span filtering, the service resource and re-initialization.

- **`ignore_patterns` now drop spans** (#230). Matching spans were still exported, and so was everything with `instrumentation.enabled: false`. Filtering is per span, by name: dropping a span does not drop its children.
- **Breaking for direct users of `PatternSpanProcessor`:** it now wraps the processor that exports, `new PatternSpanProcessor(new SimpleSpanProcessor({ exporter }))`. Registered beside the exporting processor, as before, it could not filter anything.
- **`serviceName` and `serviceVersion` reach the exported resource** as `service.name` and `service.version` (#231). Spans used to say `unknown_service`.
- **An ignore pattern with `enabled: false` is inactive**, as documented. It used to count as active.
- **`initializeInstrumentation()` exports spans again after `shutdownSdk()`** (#231). Shutdown now removes the OpenTelemetry globals this package registered (never ones the host app registered first) and disables the auto-instrumentations. After re-initializing, get tracers again; the page-load spans are exported once more, `resourceFetch` spans cover later requests too, and click listeners added before the shutdown stay untraced.
- **Initialize and shutdown calls run one at a time, in call order:** concurrent initializations share one instance, and the last call decides the outcome. A failed initialization undoes its registrations.
- **XHR requests honor `http.ignore_outgoing_urls`** and skip the OTLP endpoints, as fetch requests already did (#231). An excluded request also gets no `traceparent` header.
