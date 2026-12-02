/**
 * Pattern-Based Span Processor for Browser
 *
 * Filters spans based on patterns defined in instrumentation.yaml
 * Uses the shared pattern matcher (./pattern-matcher.ts)
 */

import type { Context } from '@opentelemetry/api'
import type { ReadableSpan, Span, SpanProcessor } from '@opentelemetry/sdk-trace'
import { shouldInstrumentSpan } from './pattern-matcher.js'

/**
 * Span processor that forwards only the spans the configured patterns keep
 *
 * It wraps the processor that exports. A TracerProvider calls each of its processors
 * independently, so a filter registered next to the exporting processor cannot stop it:
 * register this one instead of the processor it wraps.
 *
 * Filtering is per span, by name: dropping a span does not drop its children.
 *
 * @example
 * ```typescript
 * new TracerProvider({
 *   spanProcessors: [new PatternSpanProcessor(new SimpleSpanProcessor({ exporter }))]
 * })
 * ```
 *
 * @example
 * ```yaml
 * # instrumentation.yaml
 * instrumentation:
 *   instrument_patterns:
 *     - pattern: "^documentLoad"
 *     - pattern: "^(GET|POST)$"
 *   ignore_patterns:
 *     - pattern: "^resourceFetch$"
 * ```
 */
export class PatternSpanProcessor implements SpanProcessor {
  constructor(private readonly next: SpanProcessor) {}

  onStart(span: Span, parentContext: Context): void {
    this.next.onStart(span, parentContext)
  }

  onEnding(span: Span): void {
    this.next.onEnding?.(span)
  }

  /** The name is final only here, so this is where the span is kept or dropped */
  onEnd(span: ReadableSpan): void {
    if (shouldInstrumentSpan(span.name)) {
      this.next.onEnd(span)
    }
  }

  shutdown(): Promise<void> {
    return this.next.shutdown()
  }

  forceFlush(): Promise<void> {
    return this.next.forceFlush()
  }
}
