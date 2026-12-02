/**
 * Batched export: a burst arrives in full (one request per span loses some, because the OTLP
 * exporter refuses an export while 30 are pending), and a failing collector is not the
 * caller's problem at shutdown.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { trace } from '@opentelemetry/api'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { initializeSdk, shutdownSdk } from '../../src/core/sdk-initializer.js'
import { startOtlpServer, type OtlpServer } from '../helpers/otlp-server.js'

let server: OtlpServer

const start = async (options: { responseDelayMs?: number; status?: number }) => {
  server = await startOtlpServer(options)
  await initializeSdk({ serviceName: 'batch-test', otlpEndpoint: server.endpoint })
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(async () => {
  await shutdownSdk()
  await server.close()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('exports every span of a burst, about a second later and without a flush', async () => {
  await start({ responseDelayMs: 300 })
  const names = Array.from({ length: 46 }, (_, i) => `burst-${i}`)
  for (const name of names) trace.getTracer('batching').startSpan(name).end()
  await vi.waitFor(() => expect(server.names()).toEqual(names), { timeout: 2500, interval: 50 })
  // Small enough for a closing page to finish sending (fetch keepalive allows about 60 KB)
  expect(Math.max(...server.batches)).toBeLessThanOrEqual(20)
})

it('a span the exporter cannot serialize does not make shutdown reject', async () => {
  await start({})
  trace.getTracer('batching').startSpan('malformed').end(NaN)
  await expect(shutdownSdk()).resolves.toBeUndefined()
})

it('shutdown resolves and closes the exporter when the collector refuses the spans', async () => {
  const exporterShutdown = vi.spyOn(OTLPTraceExporter.prototype, 'shutdown')
  await start({ status: 400 })
  trace.getTracer('batching').startSpan('refused').end()
  await expect(shutdownSdk()).resolves.toBeUndefined()
  expect(server.names()).toEqual(['refused'])
  expect(exporterShutdown).toHaveBeenCalledTimes(1)
})

it('a flush of a full queue arrives in full', async () => {
  await start({ responseDelayMs: 100 })
  for (let i = 0; i < 2000; i++) trace.getTracer('batching').startSpan(`queued-${i}`).end()
  await shutdownSdk()
  expect(server.spans).toHaveLength(2000)
})

it('a global named Zone that is not Zone.js does not break span.end()', async () => {
  vi.stubGlobal('Zone', document.createElement('div'))
  await start({})
  trace.getTracer('batching').startSpan('kept').end()
  await shutdownSdk()
  expect(server.names()).toEqual(['kept'])
})
