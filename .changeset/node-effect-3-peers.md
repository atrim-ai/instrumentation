---
'@atrim/instrument-node': patch
---

Fix `npm install @atrim/instrument-node` on a project without Effect, which failed with `ERESOLVE` once Effect 4 became `latest`.

- `effect ^3.0.0` is now a required peer. The main entry imports `effect`, so the optional marking was wrong: an install without it failed at `require` time.
- The optional `@effect/opentelemetry`, `@effect/platform` and `@effect/platform-node` peers are capped below 1.0. Their open-ended ranges were resolving to the 4.x releases, which need Effect 4.
- The bundle no longer imports `@effect/platform/*` at top level. That import came from `@atrim/instrument-core`'s config loader, which moved to `@atrim/instrument-web`.
