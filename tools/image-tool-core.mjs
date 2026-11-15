import { createHash } from 'node:crypto'
import { constants as fsConstants, createReadStream } from 'node:fs'
import {
  access,
  mkdir,
  readFile,
  readdir,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import sharp from 'sharp'
import { withFileLock } from './file-lock.mjs'
import { normalizeAiReview } from './photo-review-data.mjs'

export const imageExtensions = new Set([
  '.avif',
  '.jpeg',
  '.jpg',
  '.png',
  '.tif',
  '.tiff',
  '.webp',
])

export const galleryConfigVersion = 1

export const defaultGalleryTaxonomy = {
  version: galleryConfigVersion,
  defaultLocale: 'zh-CN',
  locales: ['zh-CN', 'en', 'ja'],
  tags: [],
  countries: [],
}

export const defaultImageOptions = {
  size: 1920,
  quality: 85,
  recursive: true,
  overwrite: false,
  nameFormat: '{index}',
  configPath: 'public/data/galleries/default.json',
  manifestPath: '',
  galleryId: '',
  galleryTitle: '',
  mode: 'append',
  writeConfig: true,
  writeManifest: true,
}

export function normalizeForCompare(filePath) {
  const normalized = path.resolve(filePath)
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

export function isSameOrInside(parentPath, childPath) {
  const parent = normalizeForCompare(parentPath)
  const child = normalizeForCompare(childPath)
  const relative = path.relative(parent, child)

  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

export function isSupportedImage(filePath) {
  return imageExtensions.has(path.extname(filePath).toLowerCase())
}

export async function pathExists(filePath) {
  try {
    await access(filePath, fsConstants.F_OK)
    return true
  } catch {
    return false
  }
}

export async function assertDirectory(filePath, label) {
  const details = await stat(filePath)

  if (!details.isDirectory()) {
    throw new Error(`${label} is not a directory: ${filePath}`)
  }
}

export async function collectImages(inputDir, outputDir, recursive) {
  const images = []

  async function walk(currentDir) {
    if (isSameOrInside(outputDir, currentDir)) {
      return
    }

    const entries = (await readdir(currentDir, { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, {
        numeric: true,
        sensitivity: 'base',
      }),
    )

    for (const entry of entries) {
      const entryPath = path.join(currentDir, entry.name)

      if (entry.isSymbolicLink()) {
        continue
      }

      if (entry.isDirectory()) {
        if (recursive) {
          await walk(entryPath)
        }

        continue
      }

      if (entry.isFile() && isSupportedImage(entryPath)) {
        images.push(entryPath)
      }
    }
  }

  await walk(inputDir)
  return images.sort((a, b) =>
    path.relative(inputDir, a).localeCompare(path.relative(inputDir, b), undefined, {
      numeric: true,
      sensitivity: 'base',
    }),
  )
}

function sanitizeOutputSegment(segment) {
  const cleaned = segment.trim().replace(/[<>:"|?*\x00-\x1f]/g, '_')

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return '_'
  }

  return cleaned
}

export function renderOutputRelativePath(sourcePath, inputDir, index, nameFormat) {
  const relativePath = path.relative(inputDir, sourcePath)
  const parsed = path.parse(relativePath)
  const paddedIndex = String(index).padStart(5, '0')
  const rendered = nameFormat
    .replaceAll('{index}', paddedIndex)
    .replaceAll('{name}', parsed.name)
    .replaceAll('{dir}', parsed.dir.replaceAll(path.sep, '/'))

  const segments = rendered
    .replaceAll('\\', '/')
    .split('/')
    .filter(Boolean)
    .map(sanitizeOutputSegment)

  if (segments.length === 0) {
    throw new Error(`Invalid --name-format output for ${sourcePath}`)
  }

  const lastSegment = segments.at(-1)
  const lastParsed = path.parse(lastSegment)
  segments[segments.length - 1] = `${lastParsed.name || '_'}.jpg`

  return path.join(...segments)
}

export function getOutputPath(sourcePath, inputDir, outputDir, index, nameFormat) {
  return path.join(outputDir, renderOutputRelativePath(sourcePath, inputDir, index, nameFormat))
}

export function findPublicRoot(filePath) {
  let current = path.resolve(filePath)

  while (true) {
    if (path.basename(current).toLowerCase() === 'public') {
      return current
    }

    const parent = path.dirname(current)

    if (parent === current) {
      return null
    }

    current = parent
  }
}

function toPosixPath(filePath) {
  return filePath.split(path.sep).join('/')
}

export function getPublicAssetSrc(filePath) {
  const publicRoot = findPublicRoot(filePath)

  if (!publicRoot) {
    return null
  }

  return `/${toPosixPath(path.relative(publicRoot, filePath))}`
}

export function getPhotoAssetSrc(outputPath, configPath) {
  return (
    getPublicAssetSrc(outputPath) ??
    toPosixPath(path.relative(path.dirname(configPath), outputPath))
  )
}

export async function readImageMetadata(filePath) {
  const metadata = await sharp(filePath).metadata()

  return {
    width: metadata.width ?? 0,
    height: metadata.height ?? 0,
  }
}

export async function hashFile(filePath) {
  const hash = createHash('sha256')

  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk)
  }

  return hash.digest('hex')
}

export async function convertImage(sourcePath, outputPath, options) {
  if (options.dryRun) {
    return
  }

  await mkdir(path.dirname(outputPath), { recursive: true })

  await sharp(sourcePath, { failOn: 'none' })
    .rotate()
    .resize({
      width: options.size,
      height: options.size,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .flatten({ background: '#ffffff' })
    .jpeg({
      quality: options.quality,
      mozjpeg: true,
    })
    .toFile(outputPath)
}

export function normalizeGalleryId(value) {
  const id = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return id || 'default'
}

export function normalizeTaxonomyId(value) {
  const id = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')

  if (!id) {
    throw new Error('Taxonomy item ID must contain letters, numbers, dashes, or underscores.')
  }

  return id
}

export function deriveGalleryId(configPath) {
  return normalizeGalleryId(path.parse(configPath).name)
}

export function createPhotoEntry(outputPath, configPath, galleryId, sourceHash) {
  const fileName = path.parse(outputPath).name
  const id = `${galleryId}-${sourceHash.slice(0, 12)}`

  return {
    id,
    title: fileName,
    description: '',
    tags: [],
    sourceHash,
    image: {
      src: getPhotoAssetSrc(outputPath, configPath),
      width: 0,
      height: 0,
      alt: fileName,
    },
  }
}

export function normalizePhoto(photo) {
  const id = String(photo?.id ?? photo?.title ?? '')
  const location = photo?.location
    ? {
        label: String(photo.location.label ?? ''),
        latitude: Number(photo.location.latitude ?? 0),
        longitude: Number(photo.location.longitude ?? 0),
        country: photo.location.country ? String(photo.location.country) : undefined,
        region: photo.location.region ? String(photo.location.region) : undefined,
      }
    : undefined

  return {
    id,
    title: String(photo?.title ?? id),
    description: photo?.description ? String(photo.description) : '',
    takenAt: photo?.takenAt ? String(photo.takenAt) : undefined,
    tags: Array.isArray(photo?.tags) ? photo.tags.map(String) : [],
    location,
    sourceHash: photo?.sourceHash ? String(photo.sourceHash) : undefined,
    aiReview: normalizeAiReview(photo?.aiReview),
    image: {
      src: String(photo?.image?.src ?? ''),
      srcSet: photo?.image?.srcSet ? String(photo.image.srcSet) : undefined,
      width: Number(photo?.image?.width ?? 0),
      height: Number(photo?.image?.height ?? 0),
      alt: String(photo?.image?.alt ?? photo?.title ?? id),
    },
  }
}

export function createGalleryConfig({ id, title, photos = [] }) {
  const galleryId = normalizeGalleryId(id)

  return {
    version: galleryConfigVersion,
    id: galleryId,
    title: String(title || galleryId),
    photos: photos.map(normalizePhoto),
  }
}

export function normalizeGalleryConfig(value, fallback = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Gallery config must be a JSON object.')
  }

  if (!Array.isArray(value.photos)) {
    throw new Error('Gallery config must contain a photos array.')
  }

  return createGalleryConfig({
    id: value.id || fallback.id,
    title: value.title || fallback.title,
    photos: value.photos,
  })
}

export async function writeJsonAtomic(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${process.pid}.${Date.now()}.tmp`

  try {
    await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await rename(temporaryPath, filePath)
  } catch (error) {
    await unlink(temporaryPath).catch(() => {})
    throw error
  }
}

export async function readGalleryConfig(configPath, fallback = {}) {
  const resolvedPath = path.resolve(configPath)
  const defaultId = fallback.id || deriveGalleryId(resolvedPath)

  if (!(await pathExists(resolvedPath))) {
    return createGalleryConfig({
      id: defaultId,
      title: fallback.title || defaultId,
    })
  }

  if (path.extname(resolvedPath).toLowerCase() !== '.json') {
    throw new Error(`Gallery config must be a .json file: ${resolvedPath}`)
  }

  const source = await readFile(resolvedPath, 'utf8')
  let parsed

  try {
    parsed = JSON.parse(source)
  } catch (error) {
    throw new Error(
      `Invalid JSON in gallery config ${resolvedPath}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }

  return normalizeGalleryConfig(parsed, {
    id: defaultId,
    title: fallback.title || defaultId,
  })
}

export async function writeGalleryConfig(configPath, gallery) {
  const resolvedPath = path.resolve(configPath)

  if (path.extname(resolvedPath).toLowerCase() !== '.json') {
    throw new Error(`Gallery config must be a .json file: ${resolvedPath}`)
  }

  await writeJsonAtomic(resolvedPath, normalizeGalleryConfig(gallery))
}

export async function readPhotosConfig(configPath) {
  return (await readGalleryConfig(configPath)).photos
}

export async function writePhotosConfig(configPath, photos, metadata = {}) {
  const current = await readGalleryConfig(configPath, metadata)
  const gallery = createGalleryConfig({
    id: metadata.id || current.id,
    title: metadata.title || current.title,
    photos,
  })
  await writeGalleryConfig(configPath, gallery)
  return gallery
}

function normalizeTaxonomyItems(items, kind) {
  if (!Array.isArray(items)) {
    return []
  }

  const seenIds = new Set()

  return items.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`${kind} taxonomy item ${index + 1} must be an object.`)
    }

    const id = normalizeTaxonomyId(item.id)

    if (seenIds.has(id)) {
      throw new Error(`Duplicate ${kind} taxonomy ID: ${id}`)
    }

    seenIds.add(id)
    const labels = Object.fromEntries(
      Object.entries(item.labels || {})
        .map(([locale, label]) => [String(locale).trim(), String(label ?? '').trim()])
        .filter(([locale, label]) => locale && label),
    )

    return {
      id,
      labels,
      aliases: Array.isArray(item.aliases)
        ? [...new Set(item.aliases.map(String).map((alias) => alias.trim()).filter(Boolean))]
        : [],
    }
  })
}

export function normalizeGalleryTaxonomy(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Gallery taxonomy must be a JSON object.')
  }

  const tags = normalizeTaxonomyItems(value.tags, 'tag')
  const countries = normalizeTaxonomyItems(value.countries, 'country')
  const labelLocales = [...tags, ...countries].flatMap((item) => Object.keys(item.labels))
  const requestedLocales = Array.isArray(value.locales) ? value.locales.map(String) : []
  const defaultLocale = String(value.defaultLocale || 'zh-CN').trim() || 'zh-CN'
  const locales = [
    ...new Set(
      [defaultLocale, ...requestedLocales, ...labelLocales]
        .map((locale) => locale.trim())
        .filter(Boolean),
    ),
  ]

  return {
    version: galleryConfigVersion,
    defaultLocale,
    locales,
    tags,
    countries,
  }
}

export async function readGalleryTaxonomy(taxonomyPath) {
  const resolvedPath = path.resolve(taxonomyPath)

  if (!(await pathExists(resolvedPath))) {
    return normalizeGalleryTaxonomy(defaultGalleryTaxonomy)
  }

  const source = await readFile(resolvedPath, 'utf8')
  let parsed

  try {
    parsed = JSON.parse(source)
  } catch (error) {
    throw new Error(
      `Invalid JSON in gallery taxonomy ${resolvedPath}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }

  return normalizeGalleryTaxonomy(parsed)
}

export async function writeGalleryTaxonomy(taxonomyPath, taxonomy) {
  const resolvedPath = path.resolve(taxonomyPath)

  if (path.extname(resolvedPath).toLowerCase() !== '.json') {
    throw new Error(`Gallery taxonomy must be a .json file: ${resolvedPath}`)
  }

  await writeJsonAtomic(resolvedPath, normalizeGalleryTaxonomy(taxonomy))
}

export function findTaxonomyItem(items, value) {
  const normalizedValue = String(value ?? '').trim().toLocaleLowerCase()

  if (!normalizedValue) {
    return null
  }

  return (
    items.find(
      (item) =>
        item.id.toLocaleLowerCase() === normalizedValue ||
        Object.values(item.labels).some(
          (label) => label.toLocaleLowerCase() === normalizedValue,
        ) ||
        item.aliases.some((alias) => alias.toLocaleLowerCase() === normalizedValue),
    ) || null
  )
}

export function normalizePhotoTaxonomy(photos, taxonomy) {
  const normalizedTaxonomy = normalizeGalleryTaxonomy(taxonomy)

  return photos.map((photo) => {
    const normalizedPhoto = normalizePhoto(photo)
    normalizedPhoto.tags = normalizedPhoto.tags.map(
      (tag) =>
        findTaxonomyItem(normalizedTaxonomy.tags, tag)?.id ||
        findTaxonomyItem(normalizedTaxonomy.countries, tag)?.id ||
        tag,
    )
    const nonCountryTags = normalizedPhoto.tags.filter(
      (tag) => !findTaxonomyItem(normalizedTaxonomy.countries, tag),
    )

    if (normalizedPhoto.location?.country) {
      normalizedPhoto.location.country =
        findTaxonomyItem(
          normalizedTaxonomy.countries,
          normalizedPhoto.location.country,
        )?.id || normalizedPhoto.location.country

      const countryId = normalizedPhoto.location.country
      normalizedPhoto.tags = [countryId, ...nonCountryTags]
    } else {
      normalizedPhoto.tags = nonCountryTags
    }

    normalizedPhoto.tags = [...new Set(normalizedPhoto.tags)]

    return normalizedPhoto
  })
}

export function normalizeGalleryManifest(value) {
  const galleries = Array.isArray(value?.galleries)
    ? value.galleries
        .filter((gallery) => gallery && typeof gallery === 'object')
        .map((gallery) => ({
          id: normalizeGalleryId(gallery.id),
          title: String(gallery.title || gallery.id || 'Gallery'),
          config: String(gallery.config || ''),
        }))
        .filter((gallery) => gallery.config)
    : []

  return {
    version: galleryConfigVersion,
    taxonomy: value?.taxonomy ? String(value.taxonomy) : '',
    galleries,
  }
}

export async function readGalleryManifest(manifestPath) {
  const resolvedPath = path.resolve(manifestPath)

  if (!(await pathExists(resolvedPath))) {
    return normalizeGalleryManifest({ galleries: [] })
  }

  const source = await readFile(resolvedPath, 'utf8')
  let parsed

  try {
    parsed = JSON.parse(source)
  } catch (error) {
    throw new Error(
      `Invalid JSON in gallery manifest ${resolvedPath}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }

  return normalizeGalleryManifest(parsed)
}

export async function writeGalleryManifest(manifestPath, manifest) {
  await writeJsonAtomic(path.resolve(manifestPath), normalizeGalleryManifest(manifest))
}

export function resolveManifestConfigPath(manifestPath, config) {
  const resolvedManifestPath = path.resolve(manifestPath)

  if (config.startsWith('/')) {
    const publicRoot = findPublicRoot(resolvedManifestPath)

    if (publicRoot) {
      return path.join(publicRoot, config.replace(/^\/+/, ''))
    }
  }

  return path.resolve(path.dirname(resolvedManifestPath), config)
}

export async function setGalleryManifestTaxonomy(manifestPath, taxonomyPath) {
  const resolvedManifestPath = path.resolve(manifestPath)
  const resolvedTaxonomyPath = path.resolve(taxonomyPath)
  const manifest = await readGalleryManifest(resolvedManifestPath)
  manifest.taxonomy =
    getPublicAssetSrc(resolvedTaxonomyPath) ??
    toPosixPath(path.relative(path.dirname(resolvedManifestPath), resolvedTaxonomyPath))
  await writeGalleryManifest(resolvedManifestPath, manifest)
  return manifest
}

export async function upsertGalleryManifest(manifestPath, configPath, gallery) {
  const resolvedManifestPath = path.resolve(manifestPath)
  const resolvedConfigPath = path.resolve(configPath)
  const manifest = await readGalleryManifest(resolvedManifestPath)

  if (!manifest.taxonomy) {
    const manifestDirectory = path.dirname(resolvedManifestPath)
    const taxonomyPath =
      path.basename(manifestDirectory).toLowerCase() === 'galleries'
        ? path.join(path.dirname(manifestDirectory), 'gallery-taxonomy.json')
        : path.join(manifestDirectory, 'gallery-taxonomy.json')

    if (!(await pathExists(taxonomyPath))) {
      await writeGalleryTaxonomy(taxonomyPath, defaultGalleryTaxonomy)
    }

    manifest.taxonomy =
      getPublicAssetSrc(taxonomyPath) ??
      toPosixPath(path.relative(manifestDirectory, taxonomyPath))
  }

  const config =
    getPublicAssetSrc(resolvedConfigPath) ??
    toPosixPath(path.relative(path.dirname(resolvedManifestPath), resolvedConfigPath))
  const entry = {
    id: gallery.id,
    title: gallery.title,
    config,
  }
  const index = manifest.galleries.findIndex((item) => item.id === gallery.id)

  if (index === -1) {
    manifest.galleries.push(entry)
  } else {
    manifest.galleries[index] = entry
  }

  await writeGalleryManifest(resolvedManifestPath, manifest)
  return manifest
}

export function validateImageOptions(options) {
  if (!options.input) {
    throw new Error('Missing required option: --input <dir>.')
  }

  if (!options.output) {
    throw new Error('Missing required option: --output <dir>.')
  }

  if (!Number.isInteger(options.size) || options.size <= 0) {
    throw new Error('--size must be a positive integer.')
  }

  if (!Number.isInteger(options.quality) || options.quality < 1 || options.quality > 100) {
    throw new Error('--quality must be an integer from 1 to 100.')
  }

  if (!options.nameFormat || typeof options.nameFormat !== 'string') {
    throw new Error('--name-format must be a non-empty string.')
  }

  if (!['append', 'replace'].includes(options.mode)) {
    throw new Error('--mode must be either append or replace.')
  }
}

export function normalizeImportLocation(location) {
  if (location == null) return undefined
  const latitude = location.latitude === '' || location.latitude == null ? NaN : Number(location.latitude)
  const longitude = location.longitude === '' || location.longitude == null ? NaN : Number(location.longitude)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error('Location requires a latitude from -90 to 90 and longitude from -180 to 180.')
  }
  return {
    label: String(location.label || '').trim() || `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`,
    latitude, longitude,
    country: location.country ? String(location.country) : undefined,
    region: location.region ? String(location.region) : undefined,
  }
}

function getHighestPhotoIndex(photos) {
  return photos.reduce((highest, photo) => {
    const fileName = path.parse(String(photo.image?.src || '')).name
    const match = fileName.match(/^(\d+)/)
    return match ? Math.max(highest, Number(match[1])) : highest
  }, 0)
}

export async function convertImages(userOptions) {
  if (userOptions.dryRun) return convertImagesUnlocked(userOptions)
  const configPath = path.resolve(userOptions.configPath || defaultImageOptions.configPath)
  return withFileLock(configPath, () => convertImagesUnlocked(userOptions))
}

async function convertImagesUnlocked(userOptions) {
  const options = {
    ...defaultImageOptions,
    ...userOptions,
  }

  validateImageOptions(options)
  const importLocation = normalizeImportLocation(options.location)

  const inputDir = path.resolve(options.input)
  const outputDir = path.resolve(options.output)
  const configPath = path.resolve(options.configPath)
  const manifestPath = path.resolve(
    options.manifestPath || path.join(path.dirname(configPath), 'index.json'),
  )

  if (normalizeForCompare(configPath) === normalizeForCompare(manifestPath)) {
    throw new Error('Gallery config and manifest must use different files.')
  }

  await assertDirectory(inputDir, 'Input path')

  if (normalizeForCompare(inputDir) === normalizeForCompare(outputDir)) {
    throw new Error('Input and output directories must be different.')
  }

  if (!options.dryRun) {
    await mkdir(outputDir, { recursive: true })
  }

  const fallbackId = normalizeGalleryId(options.galleryId || deriveGalleryId(configPath))
  const configExists = await pathExists(configPath)
  const currentGallery = await readGalleryConfig(configPath, {
    id: fallbackId,
    title: options.galleryTitle || fallbackId,
  })

  if (
    configExists &&
    options.galleryId &&
    normalizeGalleryId(options.galleryId) !== currentGallery.id
  ) {
    throw new Error(
      `Gallery ID cannot be changed during import: config has ${currentGallery.id}, received ${normalizeGalleryId(options.galleryId)}.`,
    )
  }

  const galleryId = configExists
    ? currentGallery.id
    : normalizeGalleryId(options.galleryId || currentGallery.id)
  const galleryTitle = String(options.galleryTitle || currentGallery.title || galleryId)
  const photos = options.mode === 'replace' ? [] : [...currentGallery.photos]
  const existingHashes = new Set(photos.map((photo) => photo.sourceHash).filter(Boolean))
  const existingSources = new Set(photos.map((photo) => photo.image.src).filter(Boolean))
  const images = await collectImages(inputDir, outputDir, options.recursive)
  const seenOutputs = new Map()
  const operations = []
  const addedPhotoIds = []
  let nextIndex = getHighestPhotoIndex(photos) + 1
  const summary = {
    found: images.length,
    written: 0,
    added: 0,
    skipped: 0,
    failed: 0,
    total: photos.length,
  }

  for (const sourcePath of images) {
    try {
      const sourceHash = await hashFile(sourcePath)

      if (existingHashes.has(sourceHash)) {
        summary.skipped += 1
        operations.push({
          status: 'skipped',
          reason: 'duplicate image content',
          sourcePath,
        })
        continue
      }

      let outputPath = getOutputPath(
        sourcePath,
        inputDir,
        outputDir,
        nextIndex,
        options.nameFormat,
      )

      if (options.nameFormat.includes('{index}')) {
        while (
          seenOutputs.has(normalizeForCompare(outputPath)) ||
          ((!options.overwrite || existingSources.has(getPhotoAssetSrc(outputPath, configPath))) &&
            (await pathExists(outputPath)))
        ) {
          nextIndex += 1
          outputPath = getOutputPath(
            sourcePath,
            inputDir,
            outputDir,
            nextIndex,
            options.nameFormat,
          )
        }
      }

      const outputKey = normalizeForCompare(outputPath)
      const previousSource = seenOutputs.get(outputKey)
      const outputSrc = getPhotoAssetSrc(outputPath, configPath)

      if (previousSource) {
        summary.skipped += 1
        operations.push({
          status: 'skipped',
          reason: 'duplicate destination',
          sourcePath,
          outputPath,
          previousSource,
        })
        continue
      }

      if (existingSources.has(outputSrc)) {
        summary.skipped += 1
        operations.push({
          status: 'skipped',
          reason: 'destination is already registered in this gallery',
          sourcePath,
          outputPath,
        })
        continue
      }

      if ((await pathExists(outputPath)) && !options.overwrite) {
        summary.skipped += 1
        operations.push({
          status: 'skipped',
          reason: 'destination already exists',
          sourcePath,
          outputPath,
        })
        continue
      }

      seenOutputs.set(outputKey, sourcePath)
      await convertImage(sourcePath, outputPath, options)
      summary.written += 1

      const photo = createPhotoEntry(outputPath, configPath, galleryId, sourceHash)
      if (importLocation) {
        photo.location = { ...importLocation }
        if (importLocation.country) photo.tags = [importLocation.country]
      }

      if (!options.dryRun) {
        const metadata = await readImageMetadata(outputPath)
        photo.image.width = metadata.width
        photo.image.height = metadata.height
      }

      photos.push(photo)
      addedPhotoIds.push(photo.id)
      existingHashes.add(sourceHash)
      existingSources.add(outputSrc)
      summary.added += 1
      operations.push({ status: options.dryRun ? 'planned' : 'written', sourcePath, outputPath })
      nextIndex += 1
    } catch (error) {
      summary.failed += 1
      operations.push({
        status: 'failed',
        sourcePath,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  summary.total = photos.length
  const gallery = createGalleryConfig({
    id: galleryId,
    title: galleryTitle,
    photos,
  })

  if (options.writeConfig && !options.dryRun) {
    await writeGalleryConfig(configPath, gallery)

    if (options.writeManifest) {
      await upsertGalleryManifest(manifestPath, configPath, gallery)
    }
  }

  return {
    inputDir,
    outputDir,
    configPath,
    manifestPath,
    options,
    gallery,
    photos: gallery.photos,
    operations,
    addedPhotoIds: options.dryRun ? [] : addedPhotoIds,
    summary,
  }
}
