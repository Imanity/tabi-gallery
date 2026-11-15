import { stat } from 'node:fs/promises'
import path from 'node:path'
import { isInsideDirectory } from './http.mjs'

async function pathExists(filePath) {
  try {
    await stat(filePath)
    return true
  } catch {
    return false
  }
}

function isRemoteOrDataSrc(src) {
  return /^(https?:|data:|blob:)/i.test(src)
}

export async function resolvePhotoAssetPath(configPath, src) {
  if (!src || isRemoteOrDataSrc(src)) {
    return null
  }

  const normalizedSrc = src.replace(/^\/+/, '')
  let current = path.dirname(path.resolve(configPath))

  while (true) {
    const publicDir = path.join(current, 'public')
    const candidate = path.resolve(publicDir, normalizedSrc)

    if (isInsideDirectory(publicDir, candidate) && await pathExists(candidate) && (await stat(candidate)).isFile()) {
      return candidate
    }

    const parent = path.dirname(current)

    if (parent === current) {
      return null
    }

    current = parent
  }
}
