---
'@atrim/instrument-web': patch
---

Fix the published type declarations: `index.d.ts` re-exported `InstrumentationConfig`, `PatternConfig`, `PatternMatcher` and the pattern helpers from `@atrim/instrument-core`, a private package that was never published, so consumers saw a "Cannot find module" error, or silently got `any` with `skipLibCheck`. The private core package is folded into `@atrim/instrument-web`, and the declarations are now self-contained.

`zod` becomes a runtime dependency (`^3.22.0`): the config types are Zod-inferred, and `zod` used to be copied into the bundle. An app whose own `zod` satisfies `^3.22.0` now shares one copy.

The `config` option of `initializeInstrumentation` now takes the new `InstrumentationConfigInput` type (the schema's input), so a config may omit fields the schema defaults, such as `instrumentation.logging`. `InstrumentationConfig` stays the validated output type.
