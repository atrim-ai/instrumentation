/**
 * Browser configuration loader (Effect 4)
 *
 * Provides URI-based configuration loading:
 * - http:// and https:// URIs through HttpClient (HTTPS only)
 * - file:// URIs and relative paths through FileSystem when one is provided;
 *   with no FileSystem (the browser), a relative path is fetched against the page origin
 *
 * Lived in `@atrim/instrument-core` until the Effect 4 port; it moved here, its only
 * consumer, so core stays Effect-free and `@atrim/instrument-node` can stay on Effect 3.
 */

import { Cache, Cause, Context, Effect, FileSystem, Layer } from 'effect'
import { FetchHttpClient, HttpClient, HttpClientRequest } from 'effect/http'
import { parse as parseYAML } from 'yaml'
import { InstrumentationConfigSchema, type InstrumentationConfig } from '@atrim/instrument-core'
import { ConfigError, ConfigFileError, ConfigUrlError, ConfigValidationError } from '../errors.js'

// Security constraints
const SECURITY_DEFAULTS = {
  maxConfigSize: 1_000_000, // 1MB
  requestTimeout: 5_000 // 5 seconds
} as const

/**
 * ConfigLoader service interface
 */
export interface ConfigLoaderService {
  /**
   * Load configuration from a URI
   *
   * Supports:
   * - file:// URIs (uses FileSystem if available)
   * - http:// and https:// URIs (uses HttpClient)
   * - Relative paths (treated as file:// when a FileSystem is provided, http:// otherwise)
   *
   * @param uri - Configuration URI
   * @returns Effect that resolves to validated configuration (NO requirements)
   */
  readonly loadFromUri: (
    uri: string
  ) => Effect.Effect<
    InstrumentationConfig,
    ConfigError | ConfigFileError | ConfigUrlError | ConfigValidationError
  >

  /**
   * Load configuration from inline content (YAML, JSON, or object)
   *
   * @param content - YAML string, JSON string, or plain object
   * @returns Effect that resolves to validated configuration
   */
  readonly loadFromInline: (
    content: string | unknown
  ) => Effect.Effect<InstrumentationConfig, ConfigError | ConfigValidationError>
}

/**
 * ConfigLoader service key
 */
export class ConfigLoader extends Context.Service<ConfigLoader, ConfigLoaderService>()(
  'ConfigLoader'
) {}

/**
 * Parse and validate YAML content
 */
const parseYamlContent = (
  content: string,
  uri?: string
): Effect.Effect<InstrumentationConfig, ConfigValidationError> =>
  Effect.gen(function* () {
    // Parse YAML
    const parsed = yield* Effect.try({
      try: () => parseYAML(content),
      catch: (error) =>
        new ConfigValidationError({
          reason: uri ? `Failed to parse YAML from ${uri}` : 'Failed to parse YAML',
          cause: error
        })
    })

    // Validate schema
    return yield* Effect.try({
      try: () => InstrumentationConfigSchema.parse(parsed),
      catch: (error) =>
        new ConfigValidationError({
          reason: uri ? `Invalid configuration schema from ${uri}` : 'Invalid configuration schema',
          cause: error
        })
    })
  })

/**
 * Load configuration from file using captured FileSystem service
 */
const loadFromFileWithFs = (
  fs: FileSystem.FileSystem,
  path: string,
  uri: string
): Effect.Effect<InstrumentationConfig, ConfigFileError | ConfigValidationError> =>
  Effect.gen(function* () {
    // Read file
    const content = yield* fs.readFileString(path).pipe(
      Effect.mapError(
        (error) =>
          new ConfigFileError({
            reason: `Failed to read config file at ${uri}`,
            cause: error
          })
      )
    )

    // Security: Check file size
    if (content.length > SECURITY_DEFAULTS.maxConfigSize) {
      return yield* Effect.fail(
        new ConfigFileError({
          reason: `Config file exceeds maximum size of ${SECURITY_DEFAULTS.maxConfigSize} bytes`
        })
      )
    }

    // Parse and validate
    return yield* parseYamlContent(content, uri)
  })

/**
 * Load configuration from http using captured HttpClient service
 */
const loadFromHttpWithClient = (
  client: HttpClient.HttpClient,
  url: string
): Effect.Effect<InstrumentationConfig, ConfigUrlError | ConfigValidationError> =>
  Effect.gen(function* () {
    // Security: Reject non-HTTPS URLs
    if (url.startsWith('http://')) {
      return yield* Effect.fail(
        new ConfigUrlError({
          reason: 'Insecure protocol: only HTTPS URLs are allowed'
        })
      )
    }

    // Create request
    const request = HttpClientRequest.get(url).pipe(
      HttpClientRequest.setHeaders({
        Accept: 'application/yaml, text/yaml, application/x-yaml'
      })
    )

    // Execute request with timeout (v4 fails a timeout with Cause.TimeoutError,
    // v3's TimeoutException)
    const response = yield* client.execute(request).pipe(
      Effect.timeout(`${SECURITY_DEFAULTS.requestTimeout} millis`),
      Effect.mapError((error) => {
        if (Cause.isTimeoutError(error)) {
          return new ConfigUrlError({
            reason: `Config fetch timeout after ${SECURITY_DEFAULTS.requestTimeout}ms from ${url}`
          })
        }
        return new ConfigUrlError({
          reason: `Failed to load config from URL: ${url}`,
          cause: error
        })
      })
    )

    // Check HTTP status
    if (response.status >= 400) {
      return yield* Effect.fail(
        new ConfigUrlError({
          reason: `HTTP ${response.status} from ${url}`
        })
      )
    }

    // Get response text
    const text = yield* response.text.pipe(
      Effect.mapError(
        (error) =>
          new ConfigUrlError({
            reason: `Failed to read response body from ${url}`,
            cause: error
          })
      )
    )

    // Security: Check size
    if (text.length > SECURITY_DEFAULTS.maxConfigSize) {
      return yield* Effect.fail(
        new ConfigUrlError({
          reason: `Config exceeds maximum size of ${SECURITY_DEFAULTS.maxConfigSize} bytes`
        })
      )
    }

    // Parse and validate
    return yield* parseYamlContent(text, url)
  })

/**
 * ConfigLoader service implementation
 *
 * Captures FileSystem and HttpClient dependencies at construction time
 */
const makeConfigLoader = Effect.gen(function* () {
  // Capture dependencies at construction time
  const fs = yield* Effect.serviceOption(FileSystem.FileSystem)
  const http = yield* HttpClient.HttpClient

  // Create the loadFromUri function
  const loadFromUriUncached = (uri: string) =>
    Effect.gen(function* () {
      // file:// protocol
      if (uri.startsWith('file://')) {
        const path = uri.slice(7) // Remove "file://"

        if (fs._tag === 'None') {
          return yield* Effect.fail(
            new ConfigFileError({
              reason: 'FileSystem not available (browser environment?)',
              cause: { uri }
            })
          )
        }

        return yield* loadFromFileWithFs(fs.value, path, uri)
      }

      // http:// or https:// protocol
      if (uri.startsWith('http://') || uri.startsWith('https://')) {
        return yield* loadFromHttpWithClient(http, uri)
      }

      // Relative path - try FileSystem first, fallback to HTTP
      if (fs._tag === 'Some') {
        return yield* loadFromFileWithFs(fs.value, uri, uri)
      } else {
        // No FileSystem (browser environment) - treat as HTTP
        // Relative URLs will be resolved by browser fetch to current origin
        return yield* loadFromHttpWithClient(http, uri)
      }
    })

  // Memoize per URI for the life of this loader, failures included and with no expiry:
  // the semantics of v3's Effect.cachedFunction, which v4 dropped (a v4 Cache stores the
  // lookup Exit, and its default time-to-live is infinite).
  const uriCache = yield* Cache.make({
    lookup: loadFromUriUncached,
    capacity: Number.MAX_SAFE_INTEGER
  })

  return ConfigLoader.of({
    loadFromUri: (uri: string) => Cache.get(uriCache, uri),

    loadFromInline: (content: string | unknown) =>
      Effect.gen(function* () {
        // If string, parse as YAML
        if (typeof content === 'string') {
          return yield* parseYamlContent(content)
        }

        // Already an object - just validate schema
        return yield* Effect.try({
          try: () => InstrumentationConfigSchema.parse(content),
          catch: (error) =>
            new ConfigValidationError({
              reason: 'Invalid configuration schema',
              cause: error
            })
        })
      })
  })
})

/**
 * ConfigLoader layer: requires HttpClient; FileSystem is optional (absent in the browser).
 */
export const ConfigLoaderLive = Layer.effect(ConfigLoader, makeConfigLoader)

/**
 * Complete ConfigLoader layer with browser platform dependencies
 *
 * Provides:
 * - ConfigLoader service
 * - HttpClient (from FetchHttpClient)
 * - No FileSystem (browser doesn't have filesystem access)
 */
export const WebConfigLoaderLive = ConfigLoaderLive.pipe(Layer.provide(FetchHttpClient.layer))

/**
 * Load configuration from URI (Promise-based convenience API)
 *
 * Automatically provides browser platform layers (HttpClient only)
 *
 * @param uri - Configuration URI (http://, https://, or relative path)
 * @returns Promise that resolves to validated configuration
 */
export async function loadConfig(uri: string): Promise<InstrumentationConfig> {
  const program = Effect.gen(function* () {
    const loader = yield* ConfigLoader
    return yield* loader.loadFromUri(uri)
  })

  return Effect.runPromise(program.pipe(Effect.provide(WebConfigLoaderLive)))
}

/**
 * Load configuration from inline content (Promise-based convenience API)
 *
 * @param content - YAML string, JSON string, or plain object
 * @returns Promise that resolves to validated configuration
 */
export async function loadConfigFromInline(
  content: string | unknown
): Promise<InstrumentationConfig> {
  const program = Effect.gen(function* () {
    const loader = yield* ConfigLoader
    return yield* loader.loadFromInline(content)
  })

  return Effect.runPromise(program.pipe(Effect.provide(WebConfigLoaderLive)))
}
