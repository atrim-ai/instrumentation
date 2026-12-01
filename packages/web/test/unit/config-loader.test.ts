/**
 * Characterization tests for the browser config loader.
 *
 * Written against the Effect 3 implementation and kept unchanged across the
 * Effect 4 port, so a green run on both proves the public behaviour of
 * `loadConfig` / `loadConfigFromInline` did not move: accept/reject set, error
 * reasons, HTTPS-only, size limit, timeout, relative-path handling and caching.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Effect, Exit } from 'effect'
import { ConfigValidationError, loadConfig, loadConfigFromInline } from '../../src/index.js'
import { ConfigLoader, WebConfigLoaderLive } from '../../src/services/config-loader.js'

const VALID_YAML = `
version: "1.0"
instrumentation:
  enabled: true
  instrument_patterns:
    - pattern: "^app\\\\."
  ignore_patterns:
    - pattern: "^health"
`

/**
 * The rejection of a loader promise, reduced to what holds on both Effect majors.
 *
 * The error's `message` is the reason in both. What carries the tag differs: Effect 3's
 * runPromise rejected with a FiberFailure named `(FiberFailure) <Tag>`, Effect 4's rejects
 * with the tagged error itself (named `<Tag>`), so the tag is read off the name's suffix.
 */
async function rejection(p: Promise<unknown>): Promise<{ text: string; tag: string }> {
  try {
    await p
  } catch (error) {
    expect(error).toBeInstanceOf(Error)
    const e = error as Error
    return { text: e.message, tag: e.name.replace(/^\(FiberFailure\) /, '') }
  }
  throw new Error('expected rejection')
}

describe('loadConfigFromInline', () => {
  it('parses and validates a YAML string', async () => {
    const config = await loadConfigFromInline(VALID_YAML)
    expect(config.version).toBe('1.0')
    expect(config.instrumentation.instrument_patterns).toEqual([{ pattern: '^app\\.' }])
    expect(config.instrumentation.ignore_patterns).toEqual([{ pattern: '^health' }])
  })

  it('validates a plain object', async () => {
    const config = await loadConfigFromInline({
      version: '1.0',
      instrumentation: { enabled: false, instrument_patterns: [], ignore_patterns: [] }
    })
    expect(config.instrumentation.enabled).toBe(false)
  })

  it('rejects malformed YAML with a ConfigValidationError', async () => {
    const r = await rejection(loadConfigFromInline('version: [unclosed'))
    expect(r.text).toContain('Failed to parse YAML')
    expect(r.tag).toBe('ConfigValidationError')
  })

  it('rejects an object that fails the schema', async () => {
    const r = await rejection(loadConfigFromInline({ version: 1 }))
    expect(r.text).toContain('Invalid configuration schema')
    expect(r.tag).toBe('ConfigValidationError')
  })
})

describe('loadConfig', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const yamlResponse = (body: string, status = 200) =>
    new Response(body, { status, headers: { 'content-type': 'application/yaml' } })

  it('fetches an https URL with a YAML Accept header and validates it', async () => {
    fetchMock.mockResolvedValue(yamlResponse(VALID_YAML))
    const config = await loadConfig('https://config.example.com/instrumentation.yaml')
    expect(config.version).toBe('1.0')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string | URL, RequestInit]
    expect(String(url)).toBe('https://config.example.com/instrumentation.yaml')
    expect(new Headers(init.headers).get('accept')).toBe(
      'application/yaml, text/yaml, application/x-yaml'
    )
  })

  it('refuses a plain http URL without fetching', async () => {
    const r = await rejection(loadConfig('http://config.example.com/instrumentation.yaml'))
    expect(r.text).toContain('Insecure protocol: only HTTPS URLs are allowed')
    expect(r.tag).toBe('ConfigUrlError')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports an HTTP error status', async () => {
    fetchMock.mockResolvedValue(yamlResponse('not found', 404))
    const r = await rejection(loadConfig('https://config.example.com/missing.yaml'))
    expect(r.text).toContain('HTTP 404 from https://config.example.com/missing.yaml')
    expect(r.tag).toBe('ConfigUrlError')
  })

  it('reports a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const r = await rejection(loadConfig('https://config.example.com/down.yaml'))
    expect(r.text).toContain('Failed to load config from URL: https://config.example.com/down.yaml')
    expect(r.tag).toBe('ConfigUrlError')
  })

  it('refuses a body over 1MB', async () => {
    fetchMock.mockResolvedValue(yamlResponse('#' + 'x'.repeat(1_000_001)))
    const r = await rejection(loadConfig('https://config.example.com/huge.yaml'))
    expect(r.text).toContain('Config exceeds maximum size of 1000000 bytes')
    expect(r.tag).toBe('ConfigUrlError')
  })

  it('rejects a fetched document that fails the schema', async () => {
    fetchMock.mockResolvedValue(yamlResponse('version: 1\n'))
    const r = await rejection(loadConfig('https://config.example.com/bad.yaml'))
    expect(r.text).toContain(
      'Invalid configuration schema from https://config.example.com/bad.yaml'
    )
    expect(r.tag).toBe('ConfigValidationError')
  })

  it('times out a fetch that never answers after 5 seconds', async () => {
    fetchMock.mockImplementation(
      (_url: unknown, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })
    )
    const started = Date.now()
    const r = await rejection(loadConfig('https://config.example.com/slow.yaml'))
    expect(Date.now() - started).toBeGreaterThanOrEqual(4_900)
    expect(r.text).toContain(
      'Config fetch timeout after 5000ms from https://config.example.com/slow.yaml'
    )
    expect(r.tag).toBe('ConfigUrlError')
  }, 10_000)

  it('treats a relative path as a fetch against the page origin (no FileSystem in the browser)', async () => {
    fetchMock.mockResolvedValue(yamlResponse(VALID_YAML))
    await loadConfig('/instrumentation.yaml')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url] = fetchMock.mock.calls[0] as [string | URL]
    expect(String(url)).toBe(new URL('/instrumentation.yaml', window.location.href).href)
  })

  it('refuses a file:// URI because the browser has no FileSystem', async () => {
    const r = await rejection(loadConfig('file:///etc/instrumentation.yaml'))
    expect(r.text).toContain('FileSystem not available (browser environment?)')
    expect(r.tag).toBe('ConfigFileError')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not cache across calls: each loadConfig builds a fresh loader', async () => {
    fetchMock.mockImplementation(async () => yamlResponse(VALID_YAML))
    await loadConfig('https://config.example.com/instrumentation.yaml')
    await loadConfig('https://config.example.com/instrumentation.yaml')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('rejection shape (Effect 4)', () => {
  // Effect 3 rejected with a FiberFailure wrapper, so `instanceof ConfigValidationError`
  // was false even though the class is exported. Effect 4's runPromise rejects with the
  // tagged error itself; the message (the reason) is unchanged.
  it('rejects with the exported tagged error class', async () => {
    const error = await loadConfigFromInline('version: [unclosed').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ConfigValidationError)
    expect((error as ConfigValidationError)._tag).toBe('ConfigValidationError')
    expect((error as ConfigValidationError).message).toBe('Failed to parse YAML')
  })
})

describe('ConfigLoader cache (one loader instance)', () => {
  // v3's Effect.cachedFunction memoized per URI for the life of the loader, failures
  // included, with no expiry. Each loadConfig call builds a fresh loader (above), so the
  // cache is only observable when a caller provides the layer once and loads repeatedly.
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const loadTwice = (uri: string) =>
    Effect.gen(function* () {
      const loader = yield* ConfigLoader
      const first = yield* Effect.exit(loader.loadFromUri(uri))
      const second = yield* Effect.exit(loader.loadFromUri(uri))
      return [first, second] as const
    }).pipe(Effect.provide(WebConfigLoaderLive), Effect.runPromise)

  it('fetches a URI once and serves the second load from the cache', async () => {
    fetchMock.mockImplementation(async () => new Response(VALID_YAML, { status: 200 }))
    const [first, second] = await loadTwice('https://config.example.com/cached.yaml')
    expect(Exit.isSuccess(first) && Exit.isSuccess(second)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('caches a failed load too', async () => {
    fetchMock.mockImplementation(async () => new Response('nope', { status: 404 }))
    const [first, second] = await loadTwice('https://config.example.com/missing.yaml')
    expect(Exit.isFailure(first) && Exit.isFailure(second)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('keys the cache by URI', async () => {
    fetchMock.mockImplementation(async () => new Response(VALID_YAML, { status: 200 }))
    await Effect.gen(function* () {
      const loader = yield* ConfigLoader
      yield* loader.loadFromUri('https://config.example.com/a.yaml')
      yield* loader.loadFromUri('https://config.example.com/b.yaml')
    }).pipe(Effect.provide(WebConfigLoaderLive), Effect.runPromise)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
