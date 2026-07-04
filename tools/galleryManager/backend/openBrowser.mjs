import { execFile } from 'node:child_process'
import process from 'node:process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export async function openBrowser(url) {
  if (process.platform === 'win32') {
    await execFileAsync('cmd.exe', ['/c', 'start', '', url])
    return
  }

  if (process.platform === 'darwin') {
    await execFileAsync('open', [url])
    return
  }

  await execFileAsync('xdg-open', [url])
}
