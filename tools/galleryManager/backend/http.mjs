import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.webp': 'image/webp',
}

export function sendJson(response, status, payload) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(payload))
}

export function sendText(response, status, message) {
  response.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(message)
}

export async function readJsonBody(request) {
  const chunks = []

  for await (const chunk of request) {
    chunks.push(chunk)
  }

  if (chunks.length === 0) {
    return {}
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function isInsideDirectory(parentPath, childPath) {
  const relative = path.relative(parentPath, childPath)

  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

export async function sendFile(response, filePath) {
  const details = await stat(filePath)

  if (!details.isFile()) {
    sendText(response, 404, 'Not found')
    return
  }

  response.writeHead(200, {
    'content-type': contentTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'content-length': details.size,
    'cache-control': 'no-store',
  })
  createReadStream(filePath).pipe(response)
}

export async function serveStatic(response, rootDir, requestPath) {
  const normalizedPath = decodeURIComponent(requestPath === '/' ? '/index.html' : requestPath)
  const filePath = path.resolve(rootDir, `.${normalizedPath}`)

  if (!isInsideDirectory(rootDir, filePath)) {
    sendText(response, 403, 'Forbidden')
    return
  }

  try {
    await sendFile(response, filePath)
  } catch {
    sendText(response, 404, 'Not found')
  }
}
