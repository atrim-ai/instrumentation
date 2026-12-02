/**
 * initializeSdk passes its auto-instrumentation options through to
 * getWebAutoInstrumentations unchanged. Kept unchanged across the SDK 3 port (#223).
 * (Under vitest's jsdom + node resolution the fetch instrumentation does not patch fetch,
 * so the wiring is checked at the call instead of by observing patched globals.)
 */
import { afterAll, describe, expect, it, vi } from 'vitest'

const calls: unknown[] = []
const fakeInstrumentation = {
  instrumentationName: 'fake',
  instrumentationVersion: '0',
  enable: vi.fn(),
  disable: vi.fn(),
  setTracerProvider: vi.fn(),
  setMeterProvider: vi.fn(),
  setConfig: vi.fn(),
  getConfig: () => ({})
}
vi.mock('@opentelemetry/auto-instrumentations-web', () => ({
  getWebAutoInstrumentations: (config: unknown) => {
    calls.push(config)
    return [fakeInstrumentation]
  }
}))

const { initializeSdk, shutdownSdk } = await import('../../src/core/sdk-initializer.js')

afterAll(async () => {
  await shutdownSdk()
})

describe('initializeSdk auto-instrumentation options', () => {
  it('forwards the enable flags, trace-propagation URLs and ignore URLs', async () => {
    await initializeSdk({
      serviceName: 'options-test',
      otlpEndpoint: 'https://collector.example.com/v1/traces',
      enableDocumentLoad: false,
      enableUserInteraction: true,
      enableFetch: false,
      enableXhr: true,
      propagateTraceContext: ['^https://api\\.example\\.com']
    })
    expect(calls).toHaveLength(1)
    const config = calls[0] as Record<string, Record<string, unknown>>
    expect(config['@opentelemetry/instrumentation-document-load']).toEqual({ enabled: false })
    expect(config['@opentelemetry/instrumentation-user-interaction']).toEqual({
      enabled: true,
      eventNames: ['click', 'submit']
    })
    const fetchCfg = config['@opentelemetry/instrumentation-fetch']
    expect(fetchCfg.enabled).toBe(false)
    expect(fetchCfg.clearTimingResources).toBe(true)
    expect(fetchCfg.propagateTraceHeaderCorsUrls).toEqual([/^https:\/\/api\.example\.com/])
    expect(
      (fetchCfg.ignoreUrls as RegExp[]).some((r) =>
        r.test('https://collector.example.com/v1/traces')
      )
    ).toBe(true)
    const xhrCfg = config['@opentelemetry/instrumentation-xml-http-request']
    expect(xhrCfg.enabled).toBe(true)
    expect(xhrCfg.propagateTraceHeaderCorsUrls).toEqual([/^https:\/\/api\.example\.com/])
    // XHR excludes the same URLs as fetch (#231)
    expect(xhrCfg.ignoreUrls).toEqual(fetchCfg.ignoreUrls)
  })

  it('disables the instrumentations on shutdown', async () => {
    await initializeSdk({ serviceName: 'options-test' })
    expect(fakeInstrumentation.disable).not.toHaveBeenCalled()
    await shutdownSdk()
    expect(fakeInstrumentation.disable).toHaveBeenCalledTimes(1)
  })
})
