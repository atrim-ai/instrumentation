/**
 * SDK Initializer for Browser
 *
 * Initializes an OpenTelemetry (SDK 3) TracerProvider for the browser with:
 * - Auto-instrumentation (fetch, XHR, document load, user interactions)
 * - Pattern-based span filtering
 * - OTLP HTTP export
 */

import {
  BatchSpanProcessor,
  StackContextManager,
  TracerProvider,
  type SpanExporter
} from '@opentelemetry/sdk-trace'
import {
  CompositePropagator,
  ExportResultCode,
  W3CBaggagePropagator,
  W3CTraceContextPropagator,
  globalErrorHandler
} from '@opentelemetry/core'
import { defaultResource, resourceFromAttributes } from '@opentelemetry/resources'
import { registerInstrumentations } from '@opentelemetry/instrumentation'
import { getWebAutoInstrumentations } from '@opentelemetry/auto-instrumentations-web'
import { context, propagation, trace, type ContextManager } from '@opentelemetry/api'
import type { InstrumentationConfig, InstrumentationConfigInput } from './instrumentation-schema.js'
import { initializePatternMatcher } from './pattern-matcher.js'
import { loadConfig, loadConfigFromInline } from '../services/config-loader.js'
import { createOtlpExporter, type OtlpExporterOptions } from './exporter-factory.js'
import { PatternSpanProcessor } from './span-processor.js'

export interface SdkInitializationOptions {
  /**
   * Service name (required for browser - no auto-detection)
   * @example 'my-app-frontend'
   */
  serviceName: string

  /**
   * Service version (optional)
   * @example '1.0.0'
   */
  serviceVersion?: string

  /**
   * Path to instrumentation.yaml file
   * Note: Only works if file is publicly accessible
   */
  configPath?: string

  /**
   * URL to remote instrumentation.yaml
   * @example 'https://config.company.com/instrumentation.yaml'
   */
  configUrl?: string

  /**
   * Inline configuration object (takes precedence over file/URL)
   */
  config?: InstrumentationConfigInput

  /**
   * OTLP endpoint URL
   * @default 'http://localhost:4318/v1/traces'
   */
  otlpEndpoint?: string

  /**
   * OTLP HTTP headers
   * @example { 'Authorization': 'Bearer token' }
   */
  otlpHeaders?: Record<string, string>

  /**
   * Enable document load instrumentation
   * @default true
   */
  enableDocumentLoad?: boolean

  /**
   * Enable user interaction instrumentation
   * @default true
   */
  enableUserInteraction?: boolean

  /**
   * Enable fetch API instrumentation
   * @default true
   */
  enableFetch?: boolean

  /**
   * Enable XMLHttpRequest instrumentation
   * @default true
   */
  enableXhr?: boolean

  /**
   * Control trace context propagation for cross-origin requests
   *
   * Determines which cross-origin requests receive W3C Trace Context headers
   * (traceparent, tracestate). Note: Backends must allow these headers in CORS
   * configuration or requests will fail with CORS errors.
   *
   * - 'all': Propagate to all cross-origin requests (may cause CORS errors)
   * - 'none': Never propagate trace headers
   * - 'same-origin': Only propagate to same-origin requests (default)
   * - Array of URL patterns: Custom propagation patterns (regex strings)
   *
   * @default 'same-origin'
   *
   * @example Propagate to specific API domains
   * ```typescript
   * propagateTraceContext: ['^https://api\\.myapp\\.com', '^http://localhost:300[0-9]']
   * ```
   *
   * @example Disable propagation (for debugging CORS issues)
   * ```typescript
   * propagateTraceContext: 'none'
   * ```
   */
  propagateTraceContext?: 'all' | 'none' | 'same-origin' | string[]

  /**
   * Use Zone.js-based context manager for async context propagation
   *
   * By default, we use StackContextManager which is lightweight and doesn't
   * interfere with application behavior. However, it has limited async context
   * propagation.
   *
   * Enable this option if you need context to propagate across async boundaries
   * (e.g., setTimeout, Promise chains). Note that Zone.js monkey-patches many
   * browser APIs which can cause issues with some libraries:
   *
   * - Libraries that call preventDefault() on wheel/touch events may fail
   * - Some React patterns may lose context
   * - Bundle size increases due to Zone.js dependency
   *
   * @default false
   *
   * @example Enable Zone.js context (use with caution)
   * ```typescript
   * useZoneContext: true
   * ```
   */
  useZoneContext?: boolean
}

// Singleton instance
interface SdkInstance {
  readonly provider: TracerProvider
  /** Undoes the global registrations this instance made; calling it again does nothing */
  readonly release: () => void
}

let current: SdkInstance | null = null

/**
 * initializeSdk and shutdownSdk run one at a time, in call order, so the last call decides
 * the outcome: init, shutdown, init (React StrictMode) ends initialized.
 */
let lastOperation: Promise<unknown> = Promise.resolve()

function inCallOrder<T>(operation: () => Promise<T>): Promise<T> {
  const result = lastOperation.then(operation)
  lastOperation = result.catch(() => {})
  return result
}

/**
 * Register the OpenTelemetry globals, as SDK 2's WebTracerProvider.register({ contextManager })
 * did: the tracer provider, the W3C trace-context + baggage propagator and the enabled context
 * manager. `undo` collects the reversal of each registration that took effect. A global the
 * host app registered first stays in place, and is not ours to remove.
 */
function registerGlobals(
  provider: TracerProvider,
  contextManager: ContextManager,
  undo: Array<() => void>
): void {
  if (trace.setGlobalTracerProvider(provider)) {
    undo.push(() => trace.disable())
  }
  const propagator = new CompositePropagator({
    propagators: [new W3CTraceContextPropagator(), new W3CBaggagePropagator()]
  })
  if (propagation.setGlobalPropagator(propagator)) {
    undo.push(() => propagation.disable())
  }
  contextManager.enable()
  if (context.setGlobalContextManager(contextManager)) {
    undo.push(() => context.disable())
  } else {
    contextManager.disable()
  }
}

/**
 * Build trace context propagation URL patterns
 *
 * Determines which cross-origin requests should receive W3C Trace Context headers.
 * Priority order:
 * 1. API option (options.propagateTraceContext)
 * 2. YAML config (config.http.propagate_trace_context)
 * 3. Default ('same-origin')
 *
 * @param options - SDK initialization options
 * @param config - Loaded instrumentation config
 * @returns Array of RegExp patterns for trace propagation
 */
function buildPropagateTraceUrls(
  options: SdkInitializationOptions,
  config: InstrumentationConfig | null
): RegExp[] {
  // Priority 1: API option
  const apiOption = options.propagateTraceContext

  // Priority 2: YAML config
  const yamlStrategy = config?.http?.propagate_trace_context?.strategy
  const yamlIncludeUrls = config?.http?.propagate_trace_context?.include_urls

  // Determine effective strategy
  let effectiveStrategy: 'all' | 'none' | 'same-origin' | 'patterns'
  let patterns: string[] = []

  if (apiOption !== undefined) {
    // API option takes precedence
    if (typeof apiOption === 'string') {
      effectiveStrategy = apiOption
    } else {
      // Array of patterns
      effectiveStrategy = 'patterns'
      patterns = apiOption
    }
  } else if (yamlStrategy) {
    // Use YAML config
    effectiveStrategy = yamlStrategy
    if (effectiveStrategy === 'patterns' && yamlIncludeUrls) {
      patterns = yamlIncludeUrls
    }
  } else {
    // Default to same-origin only
    effectiveStrategy = 'same-origin'
  }

  // Convert strategy to RegExp array
  switch (effectiveStrategy) {
    case 'all':
      // Propagate to all CORS requests
      return [/.*/]

    case 'none':
    case 'same-origin':
      // No CORS propagation (same-origin requests get headers automatically)
      return []

    case 'patterns': {
      // Convert patterns to RegExp
      const regexes: RegExp[] = []
      for (const pattern of patterns) {
        try {
          regexes.push(new RegExp(pattern))
        } catch (error) {
          console.warn(
            `[@atrim/instrument-web] Invalid trace propagation pattern: "${pattern}"`,
            error
          )
        }
      }
      return regexes
    }

    default:
      // Fallback to same-origin (safe default)
      console.warn(
        `[@atrim/instrument-web] Unknown trace propagation strategy: "${effectiveStrategy}". ` +
          'Defaulting to same-origin only.'
      )
      return []
  }
}

/**
 * Create the appropriate context manager based on options
 *
 * By default, uses StackContextManager which is lightweight and doesn't
 * interfere with application behavior (e.g., passive event listeners).
 *
 * If useZoneContext is true, dynamically imports and configures ZoneContextManager
 * for async context propagation, with passive events disabled to prevent
 * breaking libraries that call preventDefault() on wheel/touch events.
 *
 * @param useZoneContext - Whether to use Zone.js-based context manager
 * @returns ContextManager instance
 */
async function createContextManager(useZoneContext: boolean): Promise<ContextManager> {
  if (!useZoneContext) {
    // Default: StackContextManager (no side effects)
    return new StackContextManager()
  }

  // Configure Zone.js passive events BEFORE importing zone.js
  // This prevents Zone.js from registering wheel/touch events as passive,
  // which would break libraries that call preventDefault() on these events
  // (e.g., Monaco Editor, CodeMirror, Leaflet)
  if (typeof window !== 'undefined') {
    // Disable passive events for wheel and touch events
    // See: https://github.com/angular/zone.js/issues/1097
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(window as any).__zone_symbol__PASSIVE_EVENTS = []

    console.info(
      '[@atrim/instrument-web] Zone.js context enabled. ' +
        'Passive events disabled for wheel/touch events to prevent breaking preventDefault().'
    )
  }

  // Dynamically import ZoneContextManager to avoid bundling zone.js by default
  try {
    const { ZoneContextManager } = await import('@opentelemetry/context-zone')
    return new ZoneContextManager()
  } catch (error) {
    console.warn(
      '[@atrim/instrument-web] Failed to load ZoneContextManager. ' +
        'Falling back to StackContextManager. ' +
        'Make sure @opentelemetry/context-zone is installed if you need async context propagation.',
      error
    )
    return new StackContextManager()
  }
}

/**
 * Initialize the OpenTelemetry SDK for browser
 *
 * @param options - SDK initialization options
 * @returns TracerProvider instance
 * @throws {Error} If initialization fails
 *
 * @example
 * ```typescript
 * const provider = await initializeSdk({
 *   serviceName: 'my-app',
 *   otlpEndpoint: 'http://localhost:4318/v1/traces'
 * })
 * ```
 */
export function initializeSdk(options: SdkInitializationOptions): Promise<TracerProvider> {
  return inCallOrder(async () => current?.provider ?? createSdk(options))
}

/**
 * Send export failures to OpenTelemetry's error handler instead of the batch processor, whose
 * shutdown rejects on one and then skips the exporter's own shutdown. An unreachable collector
 * must not make shutdownSdk() reject.
 */
function reportingFailures(exporter: SpanExporter): SpanExporter {
  return {
    export: (spans, done) =>
      exporter.export(spans, (result) => {
        if (result.code !== ExportResultCode.SUCCESS) {
          globalErrorHandler(result.error ?? new Error('Span export failed'))
        }
        done({ code: ExportResultCode.SUCCESS })
      }),
    forceFlush: async () => exporter.forceFlush?.(),
    shutdown: () => exporter.shutdown()
  }
}

async function createSdk(options: SdkInitializationOptions): Promise<TracerProvider> {
  const undo: Array<() => void> = []
  const release = () => {
    for (const step of undo.splice(0).reverse()) step()
  }

  try {
    // Load configuration (if specified)
    let config: InstrumentationConfig | null = null

    if (options.config) {
      config = await loadConfigFromInline(options.config)
    } else if (options.configPath || options.configUrl) {
      // In browser, configPath is treated as a URL (can be relative like '/instrumentation.yaml')
      const url = options.configUrl || options.configPath!
      config = await loadConfig(url)
    }

    // Initialize pattern matcher (if config available)
    if (config) {
      initializePatternMatcher(config)
    }

    // Build HTTP URL ignore patterns for the fetch and XHR instrumentations
    // Start with fail-safe defaults to prevent self-instrumentation loops
    const ignoreUrls: RegExp[] = [
      // Always ignore standard OTLP endpoints (prevents infinite loops)
      /\/v1\/traces$/,
      /\/v1\/metrics$/,
      /\/v1\/logs$/
    ]

    // Add user-configured patterns from instrumentation.yaml
    if (config?.http?.ignore_outgoing_urls) {
      for (const pattern of config.http.ignore_outgoing_urls) {
        try {
          ignoreUrls.push(new RegExp(pattern))
        } catch (error) {
          console.warn(
            `[@atrim/instrument-web] Invalid ignore_outgoing_urls pattern: "${pattern}"`,
            error
          )
        }
      }
    } else {
      // Warn if no HTTP filtering config provided
      console.warn(
        '[@atrim/instrument-web] Missing http.ignore_outgoing_urls in instrumentation.yaml. ' +
          'Using default OTLP endpoint patterns only. ' +
          'Consider adding http filtering to your config for better control.'
      )
    }

    // Build trace context propagation patterns
    // Note: propagateTraceHeaderCorsUrls controls which CORS requests get trace headers
    // Same-origin requests ALWAYS get trace headers regardless of this setting
    const propagateTraceUrls: RegExp[] = buildPropagateTraceUrls(options, config)

    // Create OTLP exporter
    const exporterOptions: OtlpExporterOptions = {}
    if (options.otlpEndpoint) {
      exporterOptions.endpoint = options.otlpEndpoint
    }
    if (options.otlpHeaders) {
      exporterOptions.headers = options.otlpHeaders
    }
    const exporter = createOtlpExporter(exporterOptions)

    // OTLP export, behind the pattern filter when a config provides patterns. Batched, because
    // the exporter refuses an export while 30 are pending, and one per span exceeds that during
    // a page load. The delay bounds what a crashed tab loses; hiding the page flushes.
    const exportProcessor = new BatchSpanProcessor({
      exporter: reportingFailures(exporter),
      scheduledDelayMillis: 1000
    })

    const provider = new TracerProvider({
      resource: defaultResource().merge(
        resourceFromAttributes({
          ...(options.serviceName ? { 'service.name': options.serviceName } : {}),
          ...(options.serviceVersion ? { 'service.version': options.serviceVersion } : {})
        })
      ),
      spanProcessors: [config ? new PatternSpanProcessor(exportProcessor) : exportProcessor]
    })

    // Create context manager based on options
    // Default: StackContextManager (lightweight, no side effects)
    // Optional: ZoneContextManager (async context, but has side effects)
    const contextManager: ContextManager = await createContextManager(
      options.useZoneContext ?? false
    )

    registerGlobals(provider, contextManager, undo)

    // Register auto-instrumentations
    const unregisterInstrumentations = registerInstrumentations({
      instrumentations: [
        getWebAutoInstrumentations({
          '@opentelemetry/instrumentation-document-load': {
            enabled: options.enableDocumentLoad ?? true
          },
          '@opentelemetry/instrumentation-user-interaction': {
            enabled: options.enableUserInteraction ?? true,
            eventNames: ['click', 'submit']
          },
          '@opentelemetry/instrumentation-fetch': {
            enabled: options.enableFetch ?? true,
            propagateTraceHeaderCorsUrls: propagateTraceUrls, // Controlled by config/API
            clearTimingResources: true,
            ignoreUrls // Prevent self-instrumentation of OTLP exports
          },
          '@opentelemetry/instrumentation-xml-http-request': {
            enabled: options.enableXhr ?? true,
            propagateTraceHeaderCorsUrls: propagateTraceUrls, // Controlled by config/API
            ignoreUrls
          }
        })
      ]
    })

    undo.push(unregisterInstrumentations)

    current = { provider, release }
    return provider
  } catch (error) {
    release()
    throw new Error(`Failed to initialize OpenTelemetry SDK: ${error}`)
  }
}

/**
 * Get the current SDK instance
 *
 * @returns TracerProvider instance or null if not initialized
 */
export function getSdkInstance(): TracerProvider | null {
  return current?.provider ?? null
}

/**
 * Shutdown the SDK gracefully
 *
 * Flushes pending spans, disables the auto-instrumentations and removes the OpenTelemetry
 * globals this SDK registered, so initializeSdk() can be called again. Get tracers again after
 * re-initializing: one obtained before the shutdown stays bound to the old provider.
 */
export function shutdownSdk(): Promise<void> {
  return inCallOrder(async () => {
    if (!current) return
    const { provider, release } = current
    current = null
    try {
      await provider.shutdown()
    } finally {
      release()
    }
  })
}

/**
 * Reset the SDK instance (for testing)
 *
 * Like shutdownSdk(), but without flushing or shutting down the provider
 */
export function resetSdk(): void {
  current?.release()
  current = null
}
