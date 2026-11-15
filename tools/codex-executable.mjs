import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import os from 'node:os'
import path from 'node:path'

const execFileAsync = promisify(execFile)
let cachedWindowsInstallations = []

function environmentValue(env, name) {
  const key = Object.keys(env).find(key => key.toLowerCase() === name.toLowerCase())
  return key ? env[key] : undefined
}

async function isFile(file, platform) {
  try {
    if (!(await stat(file)).isFile()) return false
    if (platform !== 'win32') await access(file, constants.X_OK)
    return true
  } catch { return false }
}

async function npmEntry(file) {
  try { return (await stat(file)).isFile() } catch { return false }
}

function nodeInvocation(entry, nodeExecutable) {
  return { file: nodeExecutable, prefixArgs: [entry], executable: entry }
}

async function resolveFile(file, platform, nodeExecutable) {
  // npm's Windows shim requires cmd.exe; invoke its known JavaScript entry instead.
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(file)) {
    if (!await npmEntry(file)) return null
    const entry = path.join(path.dirname(file), 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
    return await npmEntry(entry) ? nodeInvocation(entry, nodeExecutable) : null
  }
  if (/\.(mjs|cjs|js)$/i.test(file)) return await npmEntry(file) ? nodeInvocation(file, nodeExecutable) : null
  return await isFile(file, platform) ? { file, prefixArgs: [], executable: file } : null
}

async function windowsAppInstallations(env) {
  const systemRoot = environmentValue(env, 'SystemRoot') || 'C:\\Windows'
  const powershell = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  try {
    // Fixed OS query; user settings and prompts are never interpolated into shell code.
    const { stdout } = await execFileAsync(powershell, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new(); Get-AppxPackage -Name OpenAI.Codex | Select-Object -ExpandProperty InstallLocation',
    ], { windowsHide: true, encoding: 'utf8', timeout: 10_000, maxBuffer: 64 * 1024, env })
    return stdout.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  } catch { return [] }
}

function notFound(command) {
  return new Error(`Codex CLI was not found (${command}). Set "Codex executable" to the full path of codex.exe or the npm codex.cmd entry, or install the Codex CLI. Restart the gallery manager after changing PATH.`)
}

/** Resolve before entering the review's temporary directory, without relying on shell aliases. */
export async function resolveCodexExecutable(command = 'codex', {
  env = process.env, platform = process.platform, cwd = process.cwd(),
  nodeExecutable = process.execPath,
  findWindowsInstallations = windowsAppInstallations,
} = {}) {
  command = String(command).trim().replace(/^"(.*)"$/, '$1')
  if (!command) throw notFound(command)
  const isPath = path.isAbsolute(command) || /[\\/]/.test(command)
  if (isPath) {
    const resolved = await resolveFile(path.resolve(cwd, command), platform, nodeExecutable)
    if (resolved) return resolved
    // An explicit invalid path should not silently select a different installation.
    throw notFound(command)
  }

  const paths = (environmentValue(env, 'PATH') || '').split(platform === 'win32' ? ';' : ':')
    .map(directory => directory.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean)
  const names = platform === 'win32' && !path.extname(command)
    ? [`${command}.exe`, command, `${command}.cmd`, `${command}.bat`] : [command]
  for (const directory of paths) {
    for (const name of names) {
      const resolved = await resolveFile(path.resolve(cwd, directory, name), platform, nodeExecutable)
      if (resolved) return resolved
    }
  }

  if (!/^codex(?:\.exe|\.cmd)?$/i.test(command)) throw notFound(command)
  const home = environmentValue(env, 'USERPROFILE') || environmentValue(env, 'HOME') || os.homedir()
  const appData = environmentValue(env, 'APPDATA')
  const localAppData = environmentValue(env, 'LOCALAPPDATA')
  const programFiles = environmentValue(env, 'ProgramFiles')
  const candidates = [
    ...(appData ? [path.join(appData, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js')] : []),
    path.join(path.dirname(nodeExecutable), 'node_modules', '@openai', 'codex', 'bin', 'codex.js'),
    ...(platform === 'win32' ? [
      ...(localAppData ? [path.join(localAppData, 'Programs', 'Codex', 'resources', 'codex.exe')] : []),
      ...(programFiles ? [path.join(programFiles, 'Codex', 'resources', 'codex.exe')] : []),
    ] : [path.join(home, '.local', 'bin', 'codex'), path.join(home, '.cargo', 'bin', 'codex'), '/usr/local/bin/codex', '/opt/homebrew/bin/codex']),
  ]
  for (const file of candidates) {
    const resolved = await resolveFile(file, platform, nodeExecutable)
    if (resolved) return resolved
  }

  if (platform === 'win32') {
    const resolveInstallation = async root => {
      for (const relative of ['app/resources/codex.exe', 'resources/codex.exe']) {
        const resolved = await resolveFile(path.join(root, relative), platform, nodeExecutable)
        if (resolved) return resolved
      }
      return null
    }
    // Reuse a working installed version, and query again after an app update removes it.
    if (findWindowsInstallations === windowsAppInstallations) {
      for (const root of cachedWindowsInstallations) {
        const resolved = await resolveInstallation(root)
        if (resolved) return resolved
      }
    }
    const installations = await findWindowsInstallations(env)
    if (findWindowsInstallations === windowsAppInstallations) cachedWindowsInstallations = installations
    for (const root of installations) {
      const resolved = await resolveInstallation(root)
      if (resolved) return resolved
    }
  }
  throw notFound(command)
}
