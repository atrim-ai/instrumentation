---
'@atrim/instrument-web': minor
'@atrim/instrument-core': minor
---

Move `@atrim/instrument-web` to Effect 4 (`effect ^4.1.7`) and drop its `@effect/platform` dependency, so an app on Effect 4 bundles one copy of Effect instead of two.

- `@atrim/instrument-web` (breaking, hence the minor bump at 0.x): the export names are unchanged, and two things change with the Effect major:
  - `WebConfigLoaderLive` is now an Effect 4 `Layer`, and the exported error classes (`ConfigError`, `ConfigUrlError`, `ConfigValidationError`, `ConfigFileError`, `InitializationError`, `ExportError`, `ShutdownError`) extend Effect 4's `Data.TaggedError`. They do not work inside an Effect 3 program.
  - A config-load failure is now the tagged error itself, not an Effect 3 `FiberFailure` wrapper. `loadConfig` / `loadConfigFromInline` reject with it, so `instanceof ConfigValidationError` (and the others) works; its `message` is unchanged, but its `name` is now `<Tag>` instead of `(FiberFailure) <Tag>`, and any text that embeds it changes accordingly (for example `initializeInstrumentation`'s `Failed to initialize OpenTelemetry SDK: …` error).
- `@atrim/instrument-core` (private, bundled into the platform packages) no longer depends on Effect: the Effect-based config loader and its error types moved into `@atrim/instrument-web`, their only user. `@atrim/instrument-node` is unchanged and stays on Effect 3.
