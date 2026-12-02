/**
 * What reaches the collector, end to end: pattern filtering (#230), the service resource
 * and initialize-after-shutdown (#231). shutdownSdk() flushes, so each assertion runs
 * after it and needs no polling.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { context, propagation, trace } from '@opentelemetry/api'
import { initializeSdk, shutdownSdk } from '../../src/core/sdk-initializer.js'
import { startOtlpServer, type OtlpServer } from '../helpers/otlp-server.js'

let server: OtlpServer

beforeEach(async () => {
  // Globals are process-wide: start each test clean, whatever the previous one left behind
  trace.disable()
  context.disable()
  propagation.disable()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  server = await startOtlpServer()
})

afterEach(async () => {
  await shutdownSdk()
  await server.close()
  vi.restoreAllMocks()
})

const record = (name: string) => trace.getTracer('filtering').startSpan(name).end()

const patterns = (enabled: boolean) => ({
  version: '1.0',
  instrumentation: {
    enabled,
    instrument_patterns: [],
    ignore_patterns: [{ pattern: '^health\\.' }, { pattern: '^kept', enabled: false }]
  }
})

describe('pattern filtering', () => {
  it('never exports a span matching ignore_patterns, and exports the others', async () => {
    await initializeSdk({
      serviceName: 'filter-test',
      otlpEndpoint: server.endpoint,
      config: patterns(true)
    })
    record('health.check')
    record('kept.span')
    await shutdownSdk()
    expect(server.names()).toEqual(['kept.span'])
  })

  it('exports nothing when instrumentation.enabled is false', async () => {
    await initializeSdk({
      serviceName: 'filter-test',
      otlpEndpoint: server.endpoint,
      config: patterns(false)
    })
    record('kept.span')
    await shutdownSdk()
    expect(server.names()).toEqual([])
  })
})

describe('resource', () => {
  it('carries serviceName and serviceVersion, and keeps the SDK defaults', async () => {
    await initializeSdk({
      serviceName: 'my-frontend',
      serviceVersion: '1.2.3',
      otlpEndpoint: server.endpoint
    })
    record('with-resource')
    await shutdownSdk()
    expect(server.spans).toHaveLength(1)
    expect(server.spans[0]!.resource).toMatchObject({
      'service.name': 'my-frontend',
      'service.version': '1.2.3',
      'telemetry.sdk.name': 'opentelemetry'
    })
  })
})

describe('initialize after shutdown', () => {
  it('exports spans from the second initialization', async () => {
    await initializeSdk({ serviceName: 'first', otlpEndpoint: server.endpoint })
    record('from-first')
    await shutdownSdk()
    await initializeSdk({ serviceName: 'second', otlpEndpoint: server.endpoint })
    record('from-second')
    await shutdownSdk()
    expect(server.spans.map((s) => [s.name, s.resource['service.name']])).toEqual([
      ['from-first', 'first'],
      ['from-second', 'second']
    ])
  })
})
