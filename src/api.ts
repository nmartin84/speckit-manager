export type Project = { id: string; root: string; name: string; agent: string; framework: string; writable?: number | boolean }
export type Settings = {
  theme: 'light' | 'dark'
  directory: string
  agent: string
  logging: boolean
  installation?: 'isolated' | 'manual'
}
export type State = { projects: Project[]; settings: Settings; dataDir: string }
export type DocumentVersion = { content: string; revision: string }
export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}
export async function api<T>(
  url: string,
  method = 'GET',
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(url, {
    method, signal,
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
  })
  const value = await response.json()
  if (!response.ok)
    throw new ApiError(value.error || 'Request failed.', response.status)
  return value
}
export const message = (e: unknown) =>
  e instanceof Error ? e.message : String(e)
export const projectApi = (id: string) => '/api/projects/' + id

export async function runWithOutput<T>(url: string, token: string, append: (text: string) => void): Promise<T> {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type':'application/json', Accept:'application/x-ndjson' }, body: JSON.stringify({token}) })
  if (!response.ok) throw new Error((await response.json()).error)
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      pending += value ?? ''
      const lines = pending.split('\n')
      pending = lines.pop()!
      for (const line of lines) {
        const event = JSON.parse(line)
        if (event.error) throw new Error(event.error)
        if ('result' in event) return event.result
        append(event.output)
      }
      if (done) throw new Error('Connection closed. Check the current setup before retrying.')
    }
  } finally { reader.releaseLock() }
}
