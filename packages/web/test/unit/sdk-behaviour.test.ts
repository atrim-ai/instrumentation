/**
 * End-to-end behaviour of initializeSdk, written against the OpenTelemetry SDK 2 setup
 * (WebTracerProvider.register) and kept unchanged across the SDK 3 port (#223), where the
 * provider, context manager and propagator are registered by hand.
 *
 * One initializeSdk per file: OpenTelemetry globals are process-wide.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { context, propagation, trace } from '@opentelemetry/api'
import { getSdkInstance, initializeSdk, shutdownSdk } from '../../src/core/sdk-initializer.js'

interface Received {
  method: string | undefined
  url: string | undefined
  headers: IncomingMessage['headers']
  body: string
}

let server: Server
let endpoint: string
const received: Received[] = []

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      received.push({ method: req.method, url: req.url, headers: req.headers, body })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{}')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/traces`

  await initializeSdk({
    serviceName: 'behaviour-test',
    otlpEndpoint: endpoint,
    otlpHeaders: { 'x-api-key': 'k-123' }
  })
})

afterAll(async () => {
  await shutdownSdk()
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

const waitFor = async (predicate: () => boolean, timeoutMs = 5000) => {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('timed out waiting')
    await new Promise((r) => setTimeout(r, 20))
  }
}

describe('initializeSdk (global registration)', () => {
  it('registers a global tracer provider that records spans', () => {
    const span = trace.getTracer('behaviour').startSpan('records')
    expect(span.isRecording()).toBe(true)
    expect(trace.isSpanContextValid(span.spanContext())).toBe(true)
    span.end()
  })

  it('registers a context manager: the active span follows context.with', () => {
    const span = trace.getTracer('behaviour').startSpan('active')
    const active = context.with(trace.setSpan(context.active(), span), () => trace.getActiveSpan())
    expect(active).toBe(span)
    span.end()
  })

  it('registers the W3C trace-context and baggage propagators', () => {
    const span = trace.getTracer('behaviour').startSpan('propagated')
    const { traceId, spanId } = span.spanContext()
    let ctx = trace.setSpan(context.active(), span)
    ctx = propagation.setBaggage(ctx, propagation.createBaggage({ tenant: { value: 'acme' } }))
    const carrier: Record<string, string> = {}
    propagation.inject(ctx, carrier)
    expect(carrier.traceparent).toBe(`00-${traceId}-${spanId}-01`)
    expect(carrier.baggage).toBe('tenant=acme')
    span.end()
  })
})

describe('initializeSdk (export)', () => {
  it('exports ended spans to the OTLP endpoint with the configured headers', async () => {
    const span = trace.getTracer('behaviour').startSpan('exported-span')
    span.end()
    await waitFor(() => received.some((r) => r.body.includes('exported-span')))
    const hit = received.find((r) => r.body.includes('exported-span'))!
    expect(hit.method).toBe('POST')
    expect(hit.url).toBe('/v1/traces')
    expect(hit.headers['x-api-key']).toBe('k-123')
    const { spans } = JSON.parse(hit.body).resourceSpans[0].scopeSpans[0]
    expect(spans.map((s: { name: string }) => s.name)).toContain('exported-span')
  })
})

describe('shutdownSdk', () => {
  it('flushes a span ended just before shutdown and clears the singleton', async () => {
    expect(getSdkInstance()).not.toBeNull()
    trace.getTracer('behaviour').startSpan('flushed-at-shutdown').end()
    await shutdownSdk()
    expect(received.some((r) => r.body.includes('flushed-at-shutdown'))).toBe(true)
    expect(getSdkInstance()).toBeNull()
  })
})
