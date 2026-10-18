import path from 'node:path'
import {
  convertImages,
  createGalleryConfig,
  findTaxonomyItem,
  findPublicRoot,
  normalizeGalleryId,
  normalizeGalleryTaxonomy,
  normalizePhotoTaxonomy,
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
import { readJsonBody, sendFile, sendJson } from './http.mjs'
import { pickDirectory, pickFile } from './pathPicker.mjs'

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

  return path.resolve(defaultTaxonomyPath)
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

export function createApiHandler() {
  return async function handleApi(request, response, url) {
    try {
      if (request.method === 'GET' && url.pathname === '/api/manifest') {
        sendJson(response, 200, await getManifestResponse(url.searchParams.get('path')))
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

        for (const entry of manifest.galleries) {
          const galleryPath = resolveManifestConfigPath(manifestPath, entry.config)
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
        const manifestPath = path.resolve(body.manifestPath || defaultManifestPath)
        const galleryId = normalizeGalleryId(body.id)
        const title = String(body.title || galleryId).trim()
        const manifest = await readGalleryManifest(manifestPath)

        if (manifest.galleries.some((gallery) => gallery.id === galleryId)) {
          throw new Error(`Gallery already exists: ${galleryId}`)
        }

        const configPath = path.join(path.dirname(manifestPath), `${galleryId}.json`)

        if (await pathExists(configPath)) {
          throw new Error(`Config file already exists: ${configPath}`)
        }

        const gallery = createGalleryConfig({ id: galleryId, title })
        await writeGalleryConfig(configPath, gallery)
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
        const current = await readGalleryConfig(configPath, {
          id: body.galleryId,
          title: body.galleryTitle,
        })
        const taxonomyPath = path.resolve(body.taxonomyPath || defaultTaxonomyPath)
        const taxonomy = await readGalleryTaxonomy(taxonomyPath)
        assertTaxonomyReferences(body.photos || [], taxonomy, current.id)
        const gallery = createGalleryConfig({
          id: current.id,
          title: body.galleryTitle || current.title,
          photos: normalizePhotoTaxonomy(body.photos || [], taxonomy),
        })
        await writeGalleryConfig(configPath, gallery)

        const manifestPath = path.resolve(
          body.manifestPath || path.join(path.dirname(configPath), 'index.json'),
        )
        await upsertGalleryManifest(manifestPath, configPath, gallery)
        sendJson(response, 200, { configPath, manifestPath, gallery, saved: true })
        return
      }

      if (request.method === 'POST' && url.pathname === '/api/export') {
        const body = await readJsonBody(request)
        const result = await convertImages({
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
