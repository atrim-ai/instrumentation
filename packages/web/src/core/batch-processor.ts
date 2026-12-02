/**
 * Batched span export for the browser
 */

import { ExportResultCode, globalErrorHandler } from '@opentelemetry/core'
import { BatchSpanProcessor, type ReadableSpan, type SpanExporter } from '@opentelemetry/sdk-trace'

/**
 * Sends ended spans in small batches, about a second after they end
 *
 * Batched, because the OTLP exporter refuses an export while 30 are pending, and one request
 * per span exceeds that during a page load. Hiding the page flushes.
 */
export class BrowserBatchProcessor extends BatchSpanProcessor {
  constructor(exporter: SpanExporter) {
    super({
      exporter: reportingFailures(exporter),
      // Bounds what a crashed tab loses
      scheduledDelayMillis: 1000,
      // Browsers let a closing page finish only about 60 KB of requests (fetch keepalive), and
      // a page-load span is about 1.3 KB. One larger batch would be lost whole.
      maxExportBatchSize: 20
    })
  }

  /**
   * Outside any Zone.js zone: a batch timer started inside a click handler would count as part
   * of the click and stretch its span by the delay (useZoneContext)
   */
  override onEnd(span: ReadableSpan): void {
    // A page element with the id "Zone" is also a global, hence the function check
    const { Zone } = globalThis as { Zone?: { root?: { run?: (callback: () => void) => void } } }
    if (typeof Zone?.root?.run === 'function') {
      Zone.root.run(() => super.onEnd(span))
    } else {
      super.onEnd(span)
    }
  }
}

/**
 * Send export failures to OpenTelemetry's error handler instead of the batch processor, whose
 * shutdown rejects on one and then skips the exporter's own shutdown. An unreachable collector
 * must not make shutdownSdk() reject.
 */
function reportingFailures(exporter: SpanExporter): SpanExporter {
  return {
    export: (spans, done) => {
      const report = (error: Error) => {
        globalErrorHandler(error)
        done({ code: ExportResultCode.SUCCESS })
      }
      try {
        exporter.export(spans, (result) => {
          if (result.code === ExportResultCode.SUCCESS) done(result)
          else report(result.error ?? new Error('Span export failed'))
        })
      } catch (error) {
        // Serializing a malformed span throws
        report(error as Error)
      }
    },
    shutdown: () => exporter.shutdown()
  }
}
