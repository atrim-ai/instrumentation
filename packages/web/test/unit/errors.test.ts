import { describe, expect, it } from 'vitest'
import {
  ConfigError,
  ConfigFileError,
  ConfigUrlError,
  ConfigValidationError,
  ExportError,
  InitializationError,
  ShutdownError
} from '../../src/index.js'

const errorClasses = [
  ['ConfigError', ConfigError],
  ['ConfigUrlError', ConfigUrlError],
  ['ConfigValidationError', ConfigValidationError],
  ['ConfigFileError', ConfigFileError],
  ['InitializationError', InitializationError],
  ['ExportError', ExportError],
  ['ShutdownError', ShutdownError]
] as const

describe('exported error classes', () => {
  it.each(errorClasses)('%s carries its tag, reason as message, and cause', (tag, ErrorClass) => {
    const cause = new Error('underlying')
    const error = new ErrorClass({ reason: `${tag} happened`, cause })

    expect(error).toBeInstanceOf(Error)
    expect(error).toBeInstanceOf(ErrorClass)
    expect(error._tag).toBe(tag)
    expect(error.message).toBe(`${tag} happened`)
    expect(error.reason).toBe(`${tag} happened`)
    expect(error.cause).toBe(cause)
  })
})
