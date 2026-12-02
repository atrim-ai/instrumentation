/**
 * useZoneContext: true registers an enabled ZoneContextManager as the global context
 * manager, so the active span survives an async boundary (StackContextManager loses it).
 * Separate file because OpenTelemetry globals are process-wide.
 */
import { afterAll, describe, expect, it, vi } from 'vitest'
import { context, trace, type Span } from '@opentelemetry/api'
import { initializeSdk, shutdownSdk } from '../../src/core/sdk-initializer.js'

afterAll(async () => {
  await shutdownSdk()
})

describe('initializeSdk with useZoneContext', () => {
  it('keeps the active span across setTimeout', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    await initializeSdk({ serviceName: 'zone-test', useZoneContext: true })

    const span = trace.getTracer('zone').startSpan('zone-span')
    const seen = await new Promise<Span | undefined>((resolve) => {
      context.with(trace.setSpan(context.active(), span), () => {
        setTimeout(() => resolve(trace.getActiveSpan()), 0)
      })
    })
    expect(seen).toBe(span)
    span.end()
  })
})
