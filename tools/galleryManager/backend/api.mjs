import path from 'node:path'
import { writeFile } from 'node:fs/promises'
import {
  convertImages,
  createGalleryConfig,
  findTaxonomyItem,
  findPublicRoot,
  normalizeGalleryId,
  normalizeGalleryTaxonomy,
  normalizePhotoTaxonomy,
  normalizeForCompare,
  normalizeImportLocation,
  pathExists,
  readGalleryConfig,
  readGalleryManifest,
  readGalleryTaxonomy,
  resolveManifestConfigPath,
  setGalleryManifestTaxonomy,
  upsertGalleryManifest,
  writeGalleryConfig,
  writeGalleryTaxonomy,
} from '../../image-tool-core.mjs'
import { resolvePhotoAssetPath } from './assets.mjs'
import { listGalleryConfigs } from './configs.mjs'
import { readJsonBody, sendFile, sendJson } from './http.mjs'
import { pickDirectory, pickFile } from './pathPicker.mjs'
import { withFileLock } from '../../file-lock.mjs'
import { createPhotoReviewService } from '../../photo-review-service.mjs'

const defaultConfigPath = 'public/data/galleries/default.json'
const defaultManifestPath = 'public/data/galleries/index.json'
const defaultTaxonomyPath = 'public/data/gallery-taxonomy.json'

function getSuggestedOutputPath(manifestPath, galleryId) {
  const publicRoot = findPublicRoot(manifestPath)
  return publicRoot ? path.join(publicRoot, 'assets', 'photos', galleryId) : ''
}

function getDefaultTaxonomyPath(manifestPath) {
  const manifestDirectory = path.dirname(manifestPath)

  if (path.basename(manifestDirectory).toLowerCase() === 'galleries') {
    return path.join(path.dirname(manifestDirectory), 'gallery-taxonomy.json')
  }

  return path.join(manifestDirectory, 'gallery-taxonomy.json')
}

function assertTaxonomyReferences(photos, taxonomy, galleryId) {
  const unknownTags = new Set()
  const unknownCountries = new Set()

  for (const photo of photos) {
    for (const tag of photo.tags || []) {
      if (
        !findTaxonomyItem(taxonomy.tags, tag) &&
        !findTaxonomyItem(taxonomy.countries, tag)
      ) {
        unknownTags.add(String(tag))
      }
    }

    const country = photo.location?.country

    if (country && !findTaxonomyItem(taxonomy.countries, country)) {
      unknownCountries.add(String(country))
    }
  }

  if (unknownTags.size > 0 || unknownCountries.size > 0) {
    const details = [
      unknownTags.size > 0 ? `tags: ${[...unknownTags].join(', ')}` : '',
      unknownCountries.size > 0 ? `countries: ${[...unknownCountries].join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('; ')
    throw new Error(`Gallery ${galleryId} uses values missing from the vocabulary (${details}).`)
  }
}

async function getManifestResponse(manifestPath) {
  const resolvedManifestPath = path.resolve(manifestPath || defaultManifestPath)
  const manifest = await readGalleryManifest(resolvedManifestPath)
  const taxonomyPath = manifest.taxonomy
    ? resolveManifestConfigPath(resolvedManifestPath, manifest.taxonomy)
    : getDefaultTaxonomyPath(resolvedManifestPath)
  const galleries = manifest.galleries.map((gallery) => ({
    ...gallery,
    configPath: resolveManifestConfigPath(resolvedManifestPath, gallery.config),
    outputPath: getSuggestedOutputPath(resolvedManifestPath, gallery.id),
  }))

  return {
    manifestPath: resolvedManifestPath,
    taxonomy: manifest.taxonomy,
    taxonomyPath,
    version: manifest.version,
    galleries,
  }
}

export function createApiHandler({ projectRoot = process.cwd(), reviewService } = {}) {
  const reviews = reviewService || createPhotoReviewService({ projectRoot })
  return async function handleApi(request, response, url) {
    try {
      if ((request.headers.origin && new URL(request.headers.origin).host !== request.headers.host) ||
          request.headers['sec-fetch-site'] === 'cross-site') {
        sendJson(response, 403, { error: 'The local manager only accepts requests from its own origin.' })
        return
      }
      if (url.pathname === '/api/ai/settings') {
        if (request.method === 'GET') {
          sendJson(response, 200, { settings: await reviews.getSettings() })
          return
        }
        if (request.method === 'POST') {
          sendJson(response, 200, { settings: await reviews.saveSettings(await readJsonBody(request)) })
          return
        }
      }
      if (request.method === 'GET' && url.pathname === '/api/ai/status') {
        sendJson(response, 200, await reviews.status(url.searchParams.get('configPath')))
        return
      }
      if (request.method === 'POST' && url.pathname === '/api/ai/check') {
        sendJson(response, 200, await reviews.check())
        return
      }
      if (request.method === 'POST' && url.pathname === '/api/ai/review') {
        const body = await readJsonBody(request)
        if (!body.configPath) throw new Error('Select a gallery first.')
        sendJson(response, 202, await reviews.enqueueGallery(body.configPath, {
          photoIds: Array.isArray(body.photoIds) ? body.photoIds.map(String) : undefined,
          force: body.force === true,
        }))
        return
      }
      if (request.method === 'POST' && ['/api/ai/retry', '/api/ai/cancel'].includes(url.pathname)) {
        const body = await readJsonBody(request)
        if (!body.configPath) throw new Error('Select a gallery first.')
        sendJson(response, 200, url.pathname === '/api/ai/retry'
          ? await reviews.retryFailed(body.configPath)
          : (await reviews.cancelQueued(body.configPath), { cancelled: true }))
        return
      }
      if (request.method === 'GET' && url.pathname === '/api/manifest') {
        sendJson(response, 200, await getManifestResponse(url.searchParams.get('path')))
        return
      }

      if (request.method === 'GET' && url.pathname === '/api/configs') {
        const listing = await listGalleryConfigs(
          url.searchParams.get('directory') || path.dirname(defaultManifestPath),
        )
        const manifestPath = path.join(listing.directory, 'index.json')
        const manifest = await getManifestResponse(manifestPath)
        sendJson(response, 200, {
          ...manifest, ...listing,
          configs: listing.configs.map((config) => ({
            ...config, outputPath: config.id ? getSuggestedOutputPath(manifestPath, config.id) : '',
          })),
        })
        return
      }

      if (request.method === 'GET' && url.pathname === '/api/taxonomy') {
        const taxonomyPath = path.resolve(
          url.searchParams.get('path') || defaultTaxonomyPath,
        )
        const taxonomy = await readGalleryTaxonomy(taxonomyPath)
        sendJson(response, 200, { taxonomyPath, taxonomy })
        return
      }

      if (request.method === 'POST' && url.pathname === '/api/taxonomy') {
        const body = await readJsonBody(request)
        const taxonomyPath = path.resolve(body.taxonomyPath || defaultTaxonomyPath)
        const manifestPath = path.resolve(body.manifestPath || defaultManifestPath)
        const normalizedTaxonomy = normalizeGalleryTaxonomy(body.taxonomy || {})
        const manifest = await readGalleryManifest(manifestPath)
        const listing = await listGalleryConfigs(path.dirname(manifestPath))
        const referencedPaths = [
          ...manifest.galleries.map((entry) => resolveManifestConfigPath(manifestPath, entry.config)),
          ...listing.configs.filter((config) => !config.error).map((config) => config.configPath),
        ]
        const galleryPaths = new Map(referencedPaths.map((galleryPath) => [normalizeForCompare(galleryPath), galleryPath]))
        for (const galleryPath of galleryPaths.values()) {
          const gallery = await readGalleryConfig(galleryPath)
          assertTaxonomyReferences(gallery.photos, normalizedTaxonomy, gallery.id)
        }

        await writeGalleryTaxonomy(taxonomyPath, normalizedTaxonomy)
        await setGalleryManifestTaxonomy(manifestPath, taxonomyPath)
        sendJson(response, 200, {
          taxonomyPath,
          manifestPath,
          taxonomy: normalizedTaxonomy,
          saved: true,
        })
        return
      }

      if (request.method === 'POST' && url.pathname === '/api/gallery') {
        const body = await readJsonBody(request)
        const directory = path.resolve(body.directory || path.dirname(body.manifestPath || defaultManifestPath))
        const manifestPath = body.directory ? path.join(directory, 'index.json')
          : path.resolve(body.manifestPath || defaultManifestPath)
        if (!String(body.id || '').trim()) throw new Error('Enter a gallery ID.')
        const galleryId = normalizeGalleryId(body.id)
        const title = String(body.title || galleryId).trim()
        const manifest = await readGalleryManifest(manifestPath)

        if (manifest.galleries.some((gallery) => gallery.id === galleryId)) {
          throw new Error(`Gallery already exists: ${galleryId}`)
        }

        const listing = await listGalleryConfigs(directory)
        if (listing.configs.some((config) => config.id === galleryId)) {
          throw new Error(`Gallery already exists in this directory: ${galleryId}`)
        }
        const configPath = path.join(directory, `${galleryId}.json`)
        if (normalizeForCompare(configPath) === normalizeForCompare(manifestPath)) {
          throw new Error('The gallery filename must be different from index.json.')
        }

        if (await pathExists(configPath)) {
          throw new Error(`Config file already exists: ${configPath}`)
        }

        const gallery = createGalleryConfig({ id: galleryId, title })
        await writeFile(configPath, `${JSON.stringify(gallery, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' })
        await upsertGalleryManifest(manifestPath, configPath, gallery)
        sendJson(response, 201, {
          gallery,
          configPath,
          outputPath: getSuggestedOutputPath(manifestPath, galleryId),
          ...(await getManifestResponse(manifestPath)),
        })
        return
      }

      if (request.method === 'GET' && url.pathname === '/api/config') {
        const configPath = path.resolve(url.searchParams.get('path') || defaultConfigPath)
        const gallery = await readGalleryConfig(configPath)
        sendJson(response, 200, { configPath, gallery, photos: gallery.photos })
        return
      }

      if (request.method === 'POST' && url.pathname === '/api/config') {
        const body = await readJsonBody(request)
        const configPath = path.resolve(body.configPath || defaultConfigPath)
        await withFileLock(configPath, async () => {
          const current = await readGalleryConfig(configPath, {
            id: body.galleryId,
            title: body.galleryTitle,
          })
          const taxonomyPath = path.resolve(body.taxonomyPath || defaultTaxonomyPath)
          const taxonomy = await readGalleryTaxonomy(taxonomyPath)
          const currentPhotos = new Map(current.photos.map(photo => [photo.id, photo]))
          const photos = (body.photos || []).map((photo) => {
            const existing = currentPhotos.get(photo.id)
            return {
              ...photo, location: normalizeImportLocation(photo.location),
              // The worker owns review fields. A stale editor snapshot must not erase new results.
              aiReview: existing?.image.src === photo.image?.src && existing?.sourceHash === photo.sourceHash
                ? existing?.aiReview : undefined,
            }
          })
          assertTaxonomyReferences(photos, taxonomy, current.id)
          const gallery = createGalleryConfig({
            id: current.id,
            title: body.galleryTitle || current.title,
            photos: normalizePhotoTaxonomy(photos, taxonomy),
          })
          await writeGalleryConfig(configPath, gallery)

          const manifestPath = path.resolve(
            body.manifestPath || path.join(path.dirname(configPath), 'index.json'),
          )
          await upsertGalleryManifest(manifestPath, configPath, gallery)
          sendJson(response, 200, { configPath, manifestPath, gallery, saved: true })
        })
        return
      }

      if (request.method === 'POST' && url.pathname === '/api/export') {
        const body = await readJsonBody(request)
        const location = normalizeImportLocation(body.location)
        if (location?.country) {
          const taxonomy = await readGalleryTaxonomy(path.resolve(body.taxonomyPath || defaultTaxonomyPath))
          assertTaxonomyReferences([{ location }], taxonomy, body.galleryId || 'import')
        }
        const result = await convertImages({
          location,
          input: body.input,
          output: body.output,
          configPath: body.configPath || defaultConfigPath,
          manifestPath: body.manifestPath || '',
          galleryId: body.galleryId || '',
          galleryTitle: body.galleryTitle || '',
          mode: body.mode || 'append',
          size: Number(body.size || 1920),
          quality: Number(body.quality || 85),
          nameFormat: body.nameFormat || '{index}',
          recursive: body.recursive !== false,
          overwrite: Boolean(body.overwrite),
          writeConfig: body.writeConfig !== false,
          writeManifest: body.writeManifest !== false,
        })
        try { result.reviewQueue = await reviews.enqueueImported(result) } catch (error) {
          // Import is already committed; report review failure separately so users do not reimport it.
          result.reviewQueue = { added: 0, error: error.message }
        }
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
        const configPath = path.resolve(
          url.searchParams.get('configPath') || defaultConfigPath,
        )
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
