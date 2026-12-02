/**
 * useZoneContext: true registers an enabled ZoneContextManager as the global context
 * manager, so the active span survives an async boundary (StackContextManager loses it).
 * Separate file because OpenTelemetry globals are process-wide.
 */
import { afterAll, describe, expect, it, vi } from 'vitest'
import { context, trace, type Span } from '@opentelemetry/api'
import { getSdkInstance, initializeSdk, shutdownSdk } from '../../src/core/sdk-initializer.js'
import { startOtlpServer, type OtlpServer } from '../helpers/otlp-server.js'

let server: OtlpServer

afterAll(async () => {
  await shutdownSdk()
  await server.close()
})

describe('initializeSdk with useZoneContext', () => {
  it('keeps the active span across setTimeout', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    server = await startOtlpServer()
    await initializeSdk({
      serviceName: 'zone-test',
      otlpEndpoint: server.endpoint,
      useZoneContext: true
    })

    const span = trace.getTracer('zone').startSpan('zone-span')
    const seen = await new Promise<Span | undefined>((resolve) => {
      context.with(trace.setSpan(context.active(), span), () => {
        setTimeout(() => resolve(trace.getActiveSpan()), 0)
      })
    })
    expect(seen).toBe(span)
    span.end()
  })

  it('schedules the batch timer outside the zone that ended the span', async () => {
    // Clear the timer the previous test left running, so this span starts a new one
    await getSdkInstance()!.forceFlush()
    const { Zone } = globalThis as any
    const scheduled: string[] = []
    const clickZone = Zone.root.fork({
      name: 'click',
      onScheduleTask: (delegate: any, _current: any, target: any, task: any) => {
        scheduled.push(task.source)
        return delegate.scheduleTask(target, task)
      }
    })
    clickZone.run(() => {
      setTimeout(() => {}, 0)
      trace.getTracer('zone').startSpan('ended-in-click').end()
    })
    // Only the handler's own timer
    expect(scheduled).toEqual(['setTimeout'])
  })
})
