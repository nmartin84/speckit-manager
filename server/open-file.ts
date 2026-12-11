import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'
import { RequestError, resolveFileLink } from './repository.ts'

const run = promisify(execFile)

// The filename is data in the child environment. The PowerShell program is
// constant, including for paths containing quotes, spaces or shell characters.
const windowsOpen = [
  "$ErrorActionPreference = 'Stop'",
  'Add-Type -Namespace Desktop -Name Association -MemberDefinition \'[System.Runtime.InteropServices.DllImport("shlwapi.dll", CharSet=System.Runtime.InteropServices.CharSet.Unicode, ExactSpelling=true)] public static extern bool AssocIsDangerous(string extension);\'',
  '$file = $env:SPEC_MANAGER_OPEN_FILE',
  'if ([Desktop.Association]::AssocIsDangerous([IO.Path]::GetExtension($file))) { exit 3 }',
  '$info = New-Object System.Diagnostics.ProcessStartInfo',
  '$info.FileName = $file',
  '$info.UseShellExecute = $true',
  '[void][Diagnostics.Process]::Start($info)',
].join('\n')

export async function openDesktopFile(file: string, platform = process.platform, launch = run) {
  try {
    if (platform === 'win32') {
      const powershell = path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      await launch(powershell, ['-NoProfile', '-NonInteractive', '-Command', windowsOpen], {
        windowsHide: true, env: { ...process.env, SPEC_MANAGER_OPEN_FILE: file },
      })
    } else if (platform === 'darwin') await launch('/usr/bin/open', [file])
    else if (platform === 'linux') await launch('xdg-open', [file])
    else throw new RequestError(501, 'Opening desktop files is unavailable on this system.')
  } catch (err) {
    if (err instanceof RequestError) throw err
    if (platform === 'win32' && (err as {code?: number}).code === 3)
      throw new RequestError(415, 'Windows marks this file association as potentially executable.')
    throw new RequestError(422, 'Could not open the file. Check its default application on this computer.')
  }
}

export async function openRepositoryLink(root: string, href: unknown, source?: unknown, open = openDesktopFile) {
  await open(resolveFileLink(root, href, source))
}
