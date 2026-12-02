/**
 * initializeSdk / shutdownSdk ownership and ordering: they undo only what they registered,
 * and overlapping calls wait for each other.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { context, propagation, trace } from '@opentelemetry/api'
import { W3CTraceContextPropagator } from '@opentelemetry/core'
import { StackContextManager, TracerProvider } from '@opentelemetry/sdk-trace'
import { startOtlpServer, type OtlpServer } from '../helpers/otlp-server.js'

const getWebAutoInstrumentations = vi.hoisted(() => vi.fn(() => [] as never[]))
vi.mock('@opentelemetry/auto-instrumentations-web', () => ({ getWebAutoInstrumentations }))

const { getSdkInstance, initializeSdk, shutdownSdk } =
  await import('../../src/core/sdk-initializer.js')

const clearGlobals = () => {
  trace.disable()
  context.disable()
  propagation.disable()
}

/** Which globals work: a recording provider, an active span, an injected traceparent */
const working = () => {
  const span = trace.getTracer('lifecycle').startSpan('probe')
  const valid = trace.setSpanContext(context.active(), {
    traceId: '1'.repeat(32),
    spanId: '2'.repeat(16),
    traceFlags: 1
  })
  const carrier: Record<string, string> = {}
  propagation.inject(valid, carrier)
  const result = {
    provider: span.isRecording(),
    context: context.with(valid, () => trace.getActiveSpan() !== undefined),
    propagator: 'traceparent' in carrier
  }
  span.end()
  return result
}
const all = { provider: true, context: true, propagator: true }
const none = { provider: false, context: false, propagator: false }

let server: OtlpServer

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  clearGlobals()
  getWebAutoInstrumentations.mockClear()
  server = await startOtlpServer()
})

afterEach(async () => {
  await shutdownSdk()
  clearGlobals()
  await server.close()
  vi.restoreAllMocks()
})

const init = (serviceName: string) => initializeSdk({ serviceName, otlpEndpoint: server.endpoint })

describe('global ownership', () => {
  it('removes every global it registered', async () => {
    await init('a')
    expect(working()).toEqual(all)
    await shutdownSdk()
    expect(working()).toEqual(none)
  })

  it('leaves the globals the host app registered first', async () => {
    trace.setGlobalTracerProvider(new TracerProvider())
    propagation.setGlobalPropagator(new W3CTraceContextPropagator())
    context.setGlobalContextManager(new StackContextManager().enable())
    await init('a')
    await shutdownSdk()
    expect(working()).toEqual(all)
  })

  it('undoes a partly failed initialization, so a retry takes effect', async () => {
    getWebAutoInstrumentations.mockImplementationOnce(() => {
      throw new Error('boom')
    })
    await expect(init('a')).rejects.toThrow('boom')
    expect(working()).toEqual(none)
    await init('b')
    expect(working()).toEqual(all)
  })
})

describe('overlapping calls', () => {
  it('concurrent initializations share one instance', async () => {
    const [a, b] = await Promise.all([init('a'), init('b')])
    expect(a).toBe(b)
    expect(getWebAutoInstrumentations).toHaveBeenCalledTimes(1)
  })

  it('an initialization during a shutdown waits and creates a new instance', async () => {
    const first = await init('a')
    const stopping = shutdownSdk()
    const second = await init('b')
    await stopping
    expect(second).not.toBe(first)
    expect(getSdkInstance()).toBe(second)
    expect(working()).toEqual(all)
  })

  it('a shutdown during an initialization shuts down the new instance', async () => {
    const starting = init('a')
    await shutdownSdk()
    await starting
    expect(getSdkInstance()).toBeNull()
    expect(working()).toEqual(none)
  })

  it('init, shutdown, init without awaiting ends initialized (React StrictMode)', async () => {
    const first = init('a')
    const stopping = shutdownSdk()
    const second = init('b')
    await Promise.all([first, stopping, second])
    expect(getSdkInstance()).toBe(await second)
    expect(await second).not.toBe(await first)
    expect(working()).toEqual(all)
  })

  it('shutdown, init, shutdown without awaiting ends stopped', async () => {
    await init('a')
    await Promise.all([shutdownSdk(), init('b'), shutdownSdk()])
    expect(getSdkInstance()).toBeNull()
    expect(working()).toEqual(none)
  })

  it('a failing shutdown rejects, and the next initialization still works', async () => {
    const provider = await init('a')
    vi.spyOn(provider, 'shutdown').mockRejectedValueOnce(new Error('flush failed'))
    await expect(shutdownSdk()).rejects.toThrow('flush failed')
    expect(working()).toEqual(none)
    await init('b')
    expect(working()).toEqual(all)
  })
})
