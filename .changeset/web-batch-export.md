---
'@atrim/instrument-web': patch
---

Stop losing spans when many end at once (#236). Each span used to be its own export request, and the OTLP exporter refuses an export while 30 are pending, so a page load with many resources could lose spans, including `documentLoad`.

- **Spans are now sent in batches of up to 20**, about 1 second after they end. A batch leaves as soon as 20 are waiting. While a slow collector is still answering, the next batch waits.
- **Pending spans are also sent when the page is hidden** and on `shutdownSdk()`.
- **What can still be lost:**
  - the spans still waiting when a tab crashes, or that end after the page was hidden and it then closes within about a second
  - when leaving a page, whatever is still being sent beyond about 60 KB in total, for example part of 60 spans of 1.4 KB
  - spans past the 2048 that can wait at once
