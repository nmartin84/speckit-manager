import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'

const tool = {
  name: 'list_scripts',
  description: 'List the npm scripts defined in the configured project package.json.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}

async function listScripts() {
  try {
    const json = await readFile('package.json', 'utf8')
    const manifest = JSON.parse(json.replace(/^\uFEFF/, ''))
    const scripts = manifest.scripts ?? {}
    if (typeof scripts !== 'object' || Array.isArray(scripts) ||
        Object.values(scripts).some(command => typeof command !== 'string')) {
      throw new Error('Expected script names mapped to command strings.')
    }
    return { content: [{ type: 'text', text: JSON.stringify(scripts, null, 2) }] }
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: 'Could not read project scripts. ' + error.message }] }
  }
}

// MCP stdio uses one JSON-RPC message per line. Reserve stdout for replies.
function reply(id, body) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...body }) + '\n')
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let request
  try {
    request = JSON.parse(line)
  } catch {
    reply(null, { error: { code: -32700, message: 'Invalid JSON.' } })
    continue
  }
  if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    reply(null, { error: { code: -32600, message: 'Invalid JSON-RPC request.' } })
    continue
  }
  if (request.id === undefined) continue
  const { id, method, params } = request
  switch (method) {
    case 'initialize':
      reply(id, { result: {
        protocolVersion: '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'project_scripts', version: '1.0.0' },
      } })
      break
    case 'ping':
      reply(id, { result: {} })
      break
    case 'tools/list':
      reply(id, { result: { tools: [tool] } })
      break
    case 'tools/call': {
      const args = params?.arguments ?? {}
      if (params?.name !== tool.name || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length) {
        reply(id, { error: { code: -32602, message: 'Expected list_scripts with no arguments.' } })
      } else {
        reply(id, { result: await listScripts() })
      }
      break
    }
    default:
      reply(id, { error: { code: -32601, message: 'Unknown method.' } })
  }
}
