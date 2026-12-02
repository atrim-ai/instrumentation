/** A local OTLP/HTTP JSON collector that records every span it receives. */
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface ReceivedSpan {
  name: string
  resource: Record<string, string | undefined>
}

interface OtlpAttribute {
  key: string
  value: { stringValue?: string }
}

export interface OtlpServer {
  endpoint: string
  spans: ReceivedSpan[]
  names: () => string[]
  close: () => Promise<void>
}

export async function startOtlpServer({
  responseDelayMs = 0,
  status = 200
} = {}): Promise<OtlpServer> {
  const spans: ReceivedSpan[] = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      for (const rs of JSON.parse(body).resourceSpans) {
        const resource = Object.fromEntries(
          (rs.resource.attributes as OtlpAttribute[]).map((a) => [a.key, a.value.stringValue])
        )
        for (const scope of rs.scopeSpans) {
          for (const span of scope.spans) spans.push({ name: span.name, resource })
        }
      }
      setTimeout(() => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end('{}')
      }, responseDelayMs)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/traces`,
    spans,
    names: () => spans.map((s) => s.name),
    close: () => new Promise((resolve) => server.close(() => resolve()))
  }
}
