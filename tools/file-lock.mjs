import { mkdir, readFile, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

const pending = new Map()
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid < 1) return false
  try { process.kill(pid, 0); return true } catch (error) { return error.code !== 'ESRCH' }
}

// A filesystem lock also coordinates the manager with a separate image-import CLI.
export async function withFileLock(filePath, action, timeoutMs = 300_000) {
  const resolved = path.resolve(filePath)
  const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved
  const previous = pending.get(key) || Promise.resolve()
  let release
  const next = new Promise(resolve => { release = resolve })
  pending.set(key, next)
  await previous
  const lock = `${resolved}.lock`
  const owner = path.join(lock, 'owner.json')
  let acquired = false
  try {
    await mkdir(path.dirname(lock), { recursive: true })
    const start = Date.now()
    while (!acquired) {
      try {
        await mkdir(lock)
        acquired = true
        await writeFile(owner, JSON.stringify({ pid: process.pid }))
      } catch (error) {
        if (acquired || error.code !== 'EEXIST') throw error
        try {
          const details = JSON.parse(await readFile(owner, 'utf8'))
          if (!isProcessAlive(details.pid)) {
            await unlink(owner).catch(() => {})
            await rmdir(lock).catch(() => {})
          }
        } catch {
          // Allow an owner time to finish creating its lock file.
          const details = await stat(lock).catch(() => null)
          if (details && Date.now() - details.mtimeMs > 30_000) {
            await unlink(owner).catch(() => {})
            await rmdir(lock).catch(() => {})
          }
        }
        if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for file lock: ${resolved}`)
        await delay(100)
      }
    }
    return await action()
  } finally {
    if (acquired) {
      await unlink(owner).catch(() => {})
      await rmdir(lock).catch(() => {})
    }
    release()
    if (pending.get(key) === next) pending.delete(key)
  }
}
