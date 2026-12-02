---
'@atrim/instrument-web': patch
---

Stop losing spans when many end at once (#236). Each span used to be its own export request, and the OTLP exporter refuses an export while 30 are pending, so a page load with many resources could lose spans, including `documentLoad`. Spans are now sent in batches, up to 1 second after they end. Pending spans are also sent when the page is hidden and on `shutdownSdk()`. A tab that crashes can lose about the last second of spans.
