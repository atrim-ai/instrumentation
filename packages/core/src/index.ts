/**
 * @atrim/instrument-core - Platform-agnostic instrumentation core
 *
 * Shared logic for configuration, pattern matching, and schema validation
 * across all platform packages (Node.js, Web, etc.)
 *
 * @packageDocumentation
 * Effect-free: the Effect-based config loader and its error types live in the
 * platform packages that use them (`@atrim/instrument-web`), so each platform
 * package can track its own Effect major.
 *
 * @internal This is a private package
 */

// Pattern matching
export {
  PatternMatcher,
  shouldInstrumentSpan,
  getPatternMatcher,
  initializePatternMatcher,
  clearPatternMatcher
} from './pattern-matcher.js'

// Schema and types
export {
  InstrumentationConfigSchema,
  PatternConfigSchema,
  AutoInstrumentationConfigSchema,
  SpanNamingRuleSchema,
  ExporterConfigSchema,
  OperationTracingConfigSchema,
  defaultConfig,
  parseAndValidateConfig
} from './instrumentation-schema.js'
export type {
  InstrumentationConfig,
  PatternConfig,
  AutoInstrumentationConfig,
  SpanNamingRule,
  ExporterConfig,
  OperationTracingConfig
} from './instrumentation-schema.js'

// Logging
export { logger } from './logger.js'
export type { LogLevel } from './logger.js'
