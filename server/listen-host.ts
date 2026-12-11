import { isIP } from 'node:net'
import { hostname, networkInterfaces } from 'node:os'

export function listenHost(args: string[]) {
  if (!args.length) return '127.0.0.1'
  if (args.length === 1 && args[0] === '--host') return '0.0.0.0'
  const value = args.length === 2 && args[0] === '--host' ? args[1] :
    args.length === 1 && args[0].startsWith('--host=') ? args[0].slice(7) : ''
  if ((isIP(value) && !value.includes('%')) || (value.length <= 253 && value.split('.').every(label =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))) return value
  throw new Error('Usage: npm start -- --host [IP address or hostname]')
}

export function listenUrls(host: string, address: string, port: number) {
  const wildcard = address === '0.0.0.0' || address === '::'
  const names = new Set<string>()
  if (wildcard) {
    names.add('127.0.0.1')
    names.add(hostname())
    for (const nic of Object.values(networkInterfaces()).flat()) {
      if (nic && (nic.family === 'IPv4' || (address === '::' && !nic.scopeid))) names.add(nic.address)
    }
  } else {
    names.add(address)
    names.add(host)
  }
  if (wildcard || address.startsWith('127.') || address === '::1') names.add('localhost')
  return [...names].map(name => new URL('http://' + (isIP(name) === 6 ? '[' + name + ']' : name) + ':' + port))
}
