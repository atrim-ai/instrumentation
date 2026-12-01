---
'@atrim/instrument-web': patch
---

Move to zod 4 (`zod ^4.6.6`). zod 3, and zod 4 below 4.6.6, are affected by GHSA-mrhx-c7xc-m3w5 (high: memory exhaustion while validating oversized constrained collections). The config schema's defaults are unchanged: nested sections that default to `{}` use zod 4's `.prefault({})`, which, like zod 3's `.default({})`, fills in their inner defaults. The accept/reject set is unchanged with one exception: non-finite numbers (YAML `.inf`, `-.inf`) are now rejected. A `ConfigValidationError`'s `cause` is a zod 4 `ZodError`, so its issue codes and message text follow zod 4 (for example `invalid_value` instead of `invalid_enum_value`); the error's own `message` is unchanged.

An app that does not already use zod 4 bundles about 19 kB (gzip) more than zod 3.
