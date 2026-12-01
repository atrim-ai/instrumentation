---
'@atrim/instrument-web': minor
'@atrim/instrument-core': minor
---

Move `@atrim/instrument-web` to Effect 4 (`effect ^4.1.7`) and drop its `@effect/platform` dependency, so an app on Effect 4 bundles one copy of Effect instead of two.

- `@atrim/instrument-web`: the public API keeps its names and call shapes; upgrading is a version bump. Two observable changes come with the new Effect major:
  - `WebConfigLoaderLive` is now an Effect 4 `Layer`, and the exported error classes (`ConfigError`, `ConfigUrlError`, `ConfigValidationError`, `ConfigFileError`, `InitializationError`, `ExportError`, `ShutdownError`) extend Effect 4's `Data.TaggedError`.
  - `loadConfig` / `loadConfigFromInline` now reject with the tagged error itself, so `instanceof ConfigValidationError` (and the others) works. Effect 3 rejected with a `FiberFailure` wrapper whose `name` was `(FiberFailure) <Tag>`. The `message` is unchanged.
- `@atrim/instrument-core` (private, bundled into the platform packages) no longer depends on Effect: the Effect-based config loader and its error types moved into `@atrim/instrument-web`, their only user. `@atrim/instrument-node` is unchanged and stays on Effect 3.
