import type { AgentActivity, FileChange, Selection } from '../shared/workspace.ts'
import type { ChatImage } from './chat-images.ts'

export type MessageInput = { prompt: string; images?: ChatImage[] }
export type RunInput = Selection & MessageInput & { cwd: string; session: string; writable: boolean; skills?: { name: string; path: string; description?: string }[] }
export interface RunHost {
  send(value: unknown, written?: (ok: boolean) => void): void
  session(id: string): void
  settings(model?: string, effort?: string): void
  text(text: string): void
  currentStep?(step: unknown): void
  event(value: string | AgentActivity, nativeId?: string): void
  fileChange(path: unknown, operation: FileChange['operation']): void
  ask(nativeId: string, label: string, description: string, options: string[], freeText?: boolean): Promise<string>
  withdraw(nativeId: string): void
  finish(error?: string): void
}
export type NativeMessage = Record<string, any>
export interface Driver {
  args: string[]
  start(): void
  receive(msg: NativeMessage): void
  readonly followUpUnavailable?: string
  followUp(message: MessageInput, sent: (ok: boolean) => void): void
  cancel?(): void
}
export function usage(host: RunHost, input: unknown, output: unknown) {
  if (typeof input === 'number' && typeof output === 'number')
    host.event('Tokens · ' + input + ' input, ' + output + ' output')
}

// Both local RPC protocols use newline-delimited requests. Never answer an unknown method with approval.
export function rpc(host: RunHost, jsonrpc: boolean) {
  let id = 0
  const callbacks = new Map<number, { done(value: NativeMessage): void; failed?(): void }>()
  function send(obj: NativeMessage, written?: (ok: boolean) => void) { host.send(jsonrpc ? { jsonrpc: '2.0', ...obj } : obj, written) }
  return {
    call(method: string, params: NativeMessage, done: (value: NativeMessage) => void, failed?: () => void, written?: (ok: boolean) => void) {
      callbacks.set(++id, { done, failed })
      send({ id, method, params }, written)
    },
    notify(method: string, params: NativeMessage) { send({ method, params }) },
    respond(id: unknown, result: NativeMessage) { send({ id, result }) },
    unsupported(id: unknown) { send({ id, error: { code: -32601, message: 'Unsupported client request' } }) },
    consume(msg: NativeMessage) {
      if (msg.method || !callbacks.has(msg.id)) return false
      const { done, failed } = callbacks.get(msg.id)!
      callbacks.delete(msg.id)
      if (msg.error && failed) failed()
      else if (msg.error) host.finish('The agent rejected the request. Check native sign-in, workspace trust and model settings.')
      else done(msg.result ?? {})
      return true
    },
  }
}
