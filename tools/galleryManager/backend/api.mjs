import path from 'node:path'
import {
  convertImages,
  readPhotosConfig,
  writePhotosConfig,
} from '../../image-tool-core.mjs'
import { resolvePhotoAssetPath } from './assets.mjs'
import { readJsonBody, sendFile, sendJson } from './http.mjs'
import { pickDirectory, pickFile } from './pathPicker.mjs'

export function createApiHandler() {
  return async function handleApi(request, response, url) {
    try {
      if (request.method === 'GET' && url.pathname === '/api/config') {
        const configPath = path.resolve(url.searchParams.get('path') || 'src/content/photos.ts')
        const photos = await readPhotosConfig(configPath)
        sendJson(response, 200, { configPath, photos })
        return
      }

      if (request.method === 'POST' && url.pathname === '/api/config') {
        const body = await readJsonBody(request)
        const configPath = path.resolve(body.configPath || 'src/content/photos.ts')
        await writePhotosConfig(configPath, body.photos || [])
        sendJson(response, 200, { configPath, saved: true })
        return
      }

      if (request.method === 'POST' && url.pathname === '/api/export') {
        const body = await readJsonBody(request)
        const result = await convertImages({
          input: body.input,
          output: body.output,
          configPath: body.configPath || 'src/content/photos.ts',
          size: Number(body.size || 1920),
          quality: Number(body.quality || 85),
          nameFormat: body.nameFormat || '{index}',
          recursive: body.recursive !== false,
          overwrite: Boolean(body.overwrite),
          writeConfig: body.writeConfig !== false,
        })
        sendJson(response, 200, result)
        return
      }

      if (request.method === 'POST' && url.pathname === '/api/pick') {
        const body = await readJsonBody(request)
        const selected =
          body.kind === 'file'
            ? await pickFile(body.title, body.defaultPath, Boolean(body.save))
            : await pickDirectory(body.title, body.defaultPath)
        sendJson(response, 200, { path: selected })
        return
      }

      if (request.method === 'GET' && url.pathname === '/api/asset') {
        const configPath = path.resolve(url.searchParams.get('configPath') || 'src/content/photos.ts')
        const src = url.searchParams.get('src') || ''
        const assetPath = await resolvePhotoAssetPath(configPath, src)

        if (!assetPath) {
          sendJson(response, 404, { error: 'Asset not found' })
          return
        }

        await sendFile(response, assetPath)
        return
      }

      sendJson(response, 404, { error: 'Not found' })
    } catch (error) {
      sendJson(response, 500, {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
