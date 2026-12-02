# Troubleshooting Guide

Common issues and solutions for `@atrim/instrument-web`.

## No Traces Appearing in Collector

### Check OTLP Endpoint

Verify your collector endpoint is correct:

```typescript
await initializeInstrumentation({
  serviceName: 'my-app',
  otlpEndpoint: 'http://localhost:4318/v1/traces'
})
```

Without `otlpEndpoint`, the endpoint comes from `import.meta.env.VITE_OTEL_EXPORTER_OTLP_ENDPOINT`
(Vite), then `window.OTEL_EXPORTER_OTLP_ENDPOINT`, then `http://localhost:4318/v1/traces`.

### Verify Collector is Running

**Local collector:**
```bash
docker run -p 4318:4318 otel/opentelemetry-collector
```

**Test connectivity:**
```bash
curl http://localhost:4318/v1/traces -d '{}'
# Should return 200 OK or error about invalid data
```

## Pattern Matching Not Working

### Check Pattern Syntax

YAML requires **double backslashes** for regex escapes:

```yaml
version: "1.0"
instrumentation:
  enabled: true
  instrument_patterns: []
  ignore_patterns:
    - pattern: "^health\\."   # ✅ drops "health.check" but keeps "healthz"
    # - pattern: "^health."     # ❌ the unescaped dot matches any character, so "healthz" is dropped too
```

### Test Your Patterns

```typescript
import { initializeInstrumentation, shouldInstrumentSpan } from '@atrim/instrument-web'

// The patterns come from the config, so load it first
await initializeInstrumentation({
  serviceName: 'my-app',
  configPath: '/instrumentation.yaml'
})

console.log(shouldInstrumentSpan('app.users.list')) // true unless an ignore pattern matches it
console.log(shouldInstrumentSpan('health.check')) // false if an ignore pattern matches it
// Spans are kept by default (fail-open): ignore_patterns drop them, and
// instrumentation.enabled: false makes every name return false
```

## Trace Context Propagation CORS Errors

### Symptom

When using the web package (`@atrim/instrument-web`), you see CORS errors in the browser console:

```
Access to XMLHttpRequest at 'https://api.example.com' has been blocked by CORS policy:
Request header field traceparent is not allowed by Access-Control-Allow-Headers in preflight response.
```

or

```
Access to fetch at 'https://api.example.com' has been blocked by CORS policy:
Request header field traceparent is not allowed by Access-Control-Allow-Headers in preflight response.
```

### Root Cause

The W3C Trace Context headers (`traceparent`, `tracestate`) are added to cross-origin requests by the instrumentation. When these headers are present, the browser triggers a CORS preflight request (OPTIONS), and the backend server must explicitly allow these headers.

### Solution 1: Configure Backend CORS

Update your backend to allow trace context headers in CORS configuration:

**Express (Node.js):**
```typescript
import cors from 'cors'

app.use(cors({
  origin: 'https://your-frontend.com',
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'traceparent',    // W3C Trace Context (required)
    'tracestate'      // W3C Trace State (optional)
  ]
}))
```

**Fastify (Node.js):**
```typescript
import fastifyCors from '@fastify/cors'

await fastify.register(fastifyCors, {
  origin: 'https://your-frontend.com',
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'traceparent',
    'tracestate'
  ]
})
```

**Effect HTTP (Effect-TS):**
```typescript
import { HttpMiddleware } from '@effect/platform'

const corsMiddleware = HttpMiddleware.cors({
  allowedOrigins: ['https://your-frontend.com'],
  allowedMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'traceparent',
    'tracestate'
  ],
  exposedHeaders: ['Content-Length', 'Date']
})
```

**Cloudflare Workers:**
```typescript
// In your response headers
return new Response(body, {
  headers: {
    'Access-Control-Allow-Origin': 'https://your-frontend.com',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, traceparent, tracestate',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
  }
})
```

### Solution 2: Disable Trace Propagation

If you **cannot** modify the backend CORS configuration (e.g., third-party APIs), disable trace propagation:

**Disable all cross-origin propagation:**
```typescript
import { initializeInstrumentation } from '@atrim/instrument-web'

await initializeInstrumentation({
  serviceName: 'my-app',
  propagateTraceContext: 'none'  // Only same-origin gets trace headers
})
```

**Selectively propagate to specific domains:**
```typescript
await initializeInstrumentation({
  serviceName: 'my-app',
  propagateTraceContext: [
    '^https://api\\.myapp\\.com',      // Your own API
    '^http://localhost:300[0-9]'      // Local dev servers
  ]
  // Third-party APIs (e.g., Stripe, Auth0) won't receive trace headers
})
```

**Using YAML configuration:**
```yaml
# instrumentation.yaml
version: "1.0"
instrumentation:
  enabled: true
  instrument_patterns: []
  ignore_patterns: []
http:
  propagate_trace_context:
    strategy: "patterns"
    include_urls:
      - "^https://api\\.myapp\\.com"
      - "^http://localhost:300[0-9]"
```

### Understanding Trace Propagation

**Default behavior (v0.5.1+):** Same-origin only
- Same-origin requests (e.g., `/api/users`) → ✅ Always get trace headers
- Cross-origin requests (e.g., `https://api.other.com`) → ❌ No trace headers (unless configured)

**Available strategies:**
- `'none'` - No cross-origin propagation (safest, same-origin only)
- `'same-origin'` - Same as 'none' (default)
- `'all'` - Propagate to all cross-origin requests (may cause CORS errors)
- `string[]` - Propagate only to matching URL patterns

### Verifying Headers Are Sent

To verify trace headers are being sent to your API:

**Browser DevTools:**
1. Open DevTools → Network tab
2. Make a request to your API
3. Click the request → Headers tab
4. Look for `traceparent` and `tracestate` in "Request Headers"

**Expected header format:**
```
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
tracestate: (vendor-specific data, may be empty)
```

If you see these headers but get CORS errors, your backend needs to allow them (Solution 1).

### Breaking Change Notice

**v0.5.0 and earlier:** Propagated to ALL cross-origin requests by default
**v0.5.1+:** Only propagates to same-origin requests by default

If you were relying on cross-origin propagation, explicitly configure it:
```typescript
await initializeInstrumentation({
  serviceName: 'my-app',
  propagateTraceContext: 'all' // Restore old behavior (not recommended)
})
```

Or better, configure specific domains:
```typescript
await initializeInstrumentation({
  serviceName: 'my-app',
  propagateTraceContext: ['^https://api\\.myapp\\.com'] // Recommended
})
```

## Performance Issues

### Too Many Spans

Use pattern filtering to reduce noise:

```yaml
version: "1.0"
instrumentation:
  enabled: true
  instrument_patterns: []
  ignore_patterns:
    - pattern: "^health\\."
    - pattern: "^metrics\\."
    - pattern: "^internal\\."
```

## Remote Configuration Not Loading

### Check URL

```typescript
await initializeInstrumentation({
  serviceName: 'my-app',
  configUrl: 'https://config.example.com/instrumentation.yaml'
})
```

### Verify HTTPS

Remote configs must use HTTPS (not HTTP) for security:
```typescript
// ✅ Correct
await initializeInstrumentation({
  serviceName: 'my-app',
  configUrl: 'https://config.company.com/instrumentation.yaml'
})

// ❌ Wrong (an alternative, not a second call): rejects with
// "Insecure protocol: only HTTPS URLs are allowed"
await initializeInstrumentation({
  serviceName: 'my-app',
  configUrl: 'http://config.company.com/instrumentation.yaml'
})
```

## Getting Help

1. Read the [@atrim/instrument-web README](../packages/web/README.md)
2. Review [Configuration Reference](./configuration.md)
3. Look at [examples](../examples)
4. [Open an issue](https://github.com/atrim-ai/instrumentation/issues)

## Configuring the Endpoint at Runtime

A browser has no process environment, so `OTEL_*` shell variables do nothing. `@atrim/instrument-web`
reads the OTLP endpoint from, in order:

1. the `otlpEndpoint` option
2. `import.meta.env.VITE_OTEL_EXPORTER_OTLP_ENDPOINT` (set at build time by Vite)
3. `window.OTEL_EXPORTER_OTLP_ENDPOINT` (set by a script before your app loads)
4. `http://localhost:4318/v1/traces`

Pass headers (for example an API key) with the `otlpHeaders` option.
