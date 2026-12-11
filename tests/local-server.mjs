import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

export async function startServer(data, port = 0, log) {
  const proc = spawn(process.execPath, ['server/main.ts'], {
    env: {
      ...process.env,
      SPEC_MANAGER_DATA: data,
      SPEC_MANAGER_PORT: String(port),
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', log ? 'pipe' : 'inherit'],
  })
  const output = createInterface({ input: proc.stdout })
  if (log) {
    output.on('line',log)
    proc.stderr.setEncoding('utf8').on('data',log)
  }
  const ready = once(output, 'line')
  const exit = once(proc, 'exit')
  const line = await Promise.race([
    ready.then(([line]) => line),
    exit.then(() => {
      throw new Error('Server exited before startup')
    }),
  ])
  const url = new URL(line.split(' at ')[1])
  return {
    url,
    stop: async (signal = 'SIGTERM') => {
      if (proc.exitCode === null && proc.signalCode === null) proc.kill(signal)
      await exit
    },
  }
}
