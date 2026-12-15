import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'

const config = JSON.parse(readFileSync(new URL('../mcp_settings.json', import.meta.url), 'utf8')).mcpServers.cg
const endpoint = new URL(config.url)
if (config.disabled) throw new Error('cg is disabled in mcp_settings.json.')
if (endpoint.protocol !== 'http:' || endpoint.hostname !== '127.0.0.1' || !endpoint.port) {
  throw new Error('Choose an http://127.0.0.1 URL with an explicit port for this local example.')
}

if (process.argv.includes('--codex-config')) {
  console.log('[mcp_servers.cg]')
  console.log('url = ' + JSON.stringify(endpoint.href))
  console.log('http_headers = { ' + Object.entries(config.headers).map(([key, value]) =>
    JSON.stringify(key) + ' = ' + JSON.stringify(value)).join(', ') + ' }')
  process.exit(0)
}

const guidance = {
  code: [
    'Validate external inputs at the boundary before writing data or launching work.',
    'Keep authorization checks close to the operation that reads or changes protected data.',
    'Exercise one success case and one meaningful failure case.',
  ],
  spec: [
    'Name the actor, their starting permissions, and the observable result.',
    'Specify what happens when permission is denied or the input is invalid.',
    'Give an acceptance example that a tester can verify without reading the implementation.',
  ],
  review: [
    'Trace a user-controlled input to its first validation point and check how invalid values are handled.',
    'Check that protected reads and writes verify the caller’s access to the specific resource.',
    'Inspect error messages and logs for credentials or private data.',
  ],
}
const tool = {
  name: 'get_guidance',
  description: 'Get the local team checklist for writing code, drafting a specification, or reviewing code.',
  inputSchema: { type: 'object', properties: { activity: { type: 'string', enum: Object.keys(guidance) } },
    required: ['activity'], additionalProperties: false },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
}

function handle(method, params) {
  switch (method) {
    case 'initialize':
      return { result: { protocolVersion: '2025-06-18', capabilities: { tools: {} },
        serverInfo: { name: 'cg', version: '1.0.0' } } }
    case 'ping': return { result: {} }
    case 'tools/list': return { result: { tools: [tool] } }
    case 'tools/call': {
      const args = params?.arguments
      if (params?.name !== tool.name || !args || Object.keys(args).length !== 1 ||
          typeof args.activity !== 'string' || !Object.hasOwn(guidance, args.activity)) {
        return { error: { code: -32602, message: 'Call get_guidance with activity code, spec, or review.' } }
      }
      return { result: { content: [{ type: 'text', text: guidance[args.activity].join('\n') }] } }
    }
    default: return { error: { code: -32601, message: 'Unknown method.' } }
  }
}

const server = createServer(async (req, res) => {
  if (req.headers.host !== endpoint.host || (req.headers.origin && req.headers.origin !== endpoint.origin)) {
    res.writeHead(403).end(); return
  }
  if (req.url !== endpoint.pathname) { res.writeHead(404).end(); return }
  if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }).end(); return }
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > 64 * 1024) { res.writeHead(413).end(); return }
    chunks.push(chunk)
  }
  let message
  try { message = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { res.writeHead(400).end('Invalid JSON'); return }
  if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string') { res.writeHead(400).end(); return }
  if (message.id === undefined) { res.writeHead(202).end(); return }
  const reply = { jsonrpc: '2.0', id: message.id, ...handle(message.method, message.params) }
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(reply))
})
server.on('error', error => { console.error(error.message); process.exitCode = 1 })
server.listen(Number(endpoint.port), endpoint.hostname, () => console.log('cg listening at ' + endpoint.href))
