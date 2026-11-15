#!/usr/bin/env node

import http from 'node:http'
import { access, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { createApiHandler } from './backend/api.mjs'
import { sendText, serveStatic } from './backend/http.mjs'
import { openBrowser } from './backend/openBrowser.mjs'
import { createPhotoReviewService } from '../photo-review-service.mjs'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const frontendDir = path.resolve(currentDir, '../../dist/manager')

function parseArgs(args) {
  const options = {
    host: '127.0.0.1',
    port: 4387,
    open: false,
    project: '',
  }

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]

    if (arg === '--open') {
      options.open = true
      continue
    }

    if (arg === '--host') {
      options.host = args[index + 1]
      index += 1
      continue
    }

    if (arg === '--port') {
      options.port = Number(args[index + 1])
      index += 1
      continue
    }

    if (arg === '--project') {
      options.project = args[index + 1]
      index += 1
      continue
    }

    if (arg === '-h' || arg === '--help') {
      options.help = true
      continue
    }

    throw new Error(`Unknown option: ${arg}`)
  }

  return options
}

function printHelp() {
  console.log(`Usage:
  npm run tools:gallery -- [options]

Options:
  --host <host>    Host to bind. Default: 127.0.0.1.
  --port <port>    Port to bind. Default: 4387.
  --project <dir>  Consumer project root. Auto-detected when possible.
  --open           Open the browser after the server starts.
  -h, --help       Show this help.
`)
}

async function isDirectory(directoryPath) {
  try {
    return (await stat(directoryPath)).isDirectory()
  } catch {
    return false
  }
}

async function hasGalleryManifest(projectRoot) {
  try {
    await access(path.join(projectRoot, 'public', 'data', 'galleries', 'index.json'))
    return true
  } catch {
    return false
  }
}

async function resolveProjectRoot(requestedPath) {
  if (requestedPath) {
    const requestedRoot = path.resolve(requestedPath)

    if (!(await isDirectory(requestedRoot))) {
      throw new Error(`Project root is not a directory: ${requestedRoot}`)
    }

    return requestedRoot
  }

  const workingDirectory = process.cwd()

  if (await hasGalleryManifest(workingDirectory)) {
    return workingDirectory
  }

  const parentDirectory = path.dirname(workingDirectory)
  const entries = await readdir(parentDirectory, { withFileTypes: true })
  const candidates = []

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) {
      continue
    }

    const candidate = path.join(parentDirectory, entry.name)

    if (await hasGalleryManifest(candidate)) {
      candidates.push(candidate)
    }
  }

  return candidates.length === 1 ? candidates[0] : workingDirectory
}

async function main() {
  const options = parseArgs(process.argv.slice(2))

  if (options.help) {
    printHelp()
    return
  }

  try {
    await access(path.join(frontendDir, 'index.html'))
  } catch {
    throw new Error('Manager assets are missing. Run npm run build:manager in tabi-gallery first.')
  }

  const projectRoot = await resolveProjectRoot(options.project)
  process.chdir(projectRoot)

  const reviews = createPhotoReviewService({ projectRoot })
  await reviews.start()
  const handleApi = createApiHandler({ projectRoot, reviewService: reviews })
  const server = http.createServer((request, response) => {
    const url = new URL(request.url || '/', `http://${request.headers.host}`)

    if (url.pathname.startsWith('/api/')) {
      handleApi(request, response, url)
      return
    }

    if (request.method === 'GET') {
      serveStatic(response, frontendDir, url.pathname)
      return
    }

    sendText(response, 404, 'Not found')
  })

  server.listen(options.port, options.host, async () => {
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : options.port
    const url = `http://${options.host}:${port}/`

    console.log(`Tabi Gallery Manager running at ${url}`)
    console.log(`Project root: ${projectRoot}`)

    if (options.open) {
      try {
        await openBrowser(url)
      } catch (error) {
        console.warn(error instanceof Error ? error.message : error)
      }
    }
  })
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  console.error('')
  printHelp()
  process.exitCode = 1
})
