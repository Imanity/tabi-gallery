import { constants as fsConstants } from 'node:fs'
import { access, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import sharp from 'sharp'

export const imageExtensions = new Set([
  '.avif',
  '.jpeg',
  '.jpg',
  '.png',
  '.tif',
  '.tiff',
  '.webp',
])

export const defaultImageOptions = {
  size: 1920,
  quality: 85,
  recursive: true,
  overwrite: false,
  nameFormat: '{index}',
  configPath: 'src/content/photos.ts',
  writeConfig: true,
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

export function getPhotoAssetSrc(outputPath, configPath) {
  const publicRoot = findPublicRoot(outputPath)

  if (publicRoot) {
    return `/${toPosixPath(path.relative(publicRoot, outputPath))}`
  }

  return toPosixPath(path.relative(path.dirname(configPath), outputPath))
}

export async function readImageMetadata(filePath) {
  const metadata = await sharp(filePath).metadata()

  return {
    width: metadata.width ?? 0,
    height: metadata.height ?? 0,
  }
}

export async function convertImage(sourcePath, outputPath, options) {
  await mkdir(path.dirname(outputPath), { recursive: true })

  if (options.dryRun) {
    return
  }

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

export function createPhotoEntry(outputPath, configPath) {
  const parsed = path.parse(outputPath)
  const id = parsed.name

  return {
    id,
    title: id,
    description: '',
    tags: [],
    image: {
      src: getPhotoAssetSrc(outputPath, configPath),
      width: 0,
      height: 0,
      alt: id,
    },
  }
}

export function formatPhotosConfig(photos) {
  return `import type { Photo } from '@imanity/tabi-gallery'

export const photos: Photo[] = ${JSON.stringify(photos, null, 2)}
`
}

function findArrayEnd(source, startIndex) {
  let depth = 0
  let quote = ''
  let escaped = false
  let lineComment = false
  let blockComment = false

  for (let index = startIndex; index < source.length; index += 1) {
    const char = source[index]
    const next = source[index + 1]

    if (lineComment) {
      if (char === '\n') {
        lineComment = false
      }
      continue
    }

    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false
        index += 1
      }
      continue
    }

    if (quote) {
      if (escaped) {
        escaped = false
        continue
      }

      if (char === '\\') {
        escaped = true
        continue
      }

      if (char === quote) {
        quote = ''
      }
      continue
    }

    if (char === '/' && next === '/') {
      lineComment = true
      index += 1
      continue
    }

    if (char === '/' && next === '*') {
      blockComment = true
      index += 1
      continue
    }

    if (char === '"' || char === "'" || char === '`') {
      quote = char
      continue
    }

    if (char === '[') {
      depth += 1
    }

    if (char === ']') {
      depth -= 1

      if (depth === 0) {
        return index
      }
    }
  }

  return -1
}

export function extractPhotosArraySource(source) {
  const exportIndex = source.indexOf('export const photos')
  const searchIndex = exportIndex === -1 ? 0 : exportIndex
  const assignmentIndex = source.indexOf('=', searchIndex)
  const startIndex = source.indexOf('[', assignmentIndex === -1 ? searchIndex : assignmentIndex)

  if (startIndex === -1) {
    return '[]'
  }

  const endIndex = findArrayEnd(source, startIndex)

  if (endIndex === -1) {
    throw new Error('Could not parse photos array from config file.')
  }

  return source.slice(startIndex, endIndex + 1)
}

export function normalizePhoto(photo) {
  const id = String(photo.id ?? photo.title ?? '')

  return {
    id,
    title: String(photo.title ?? id),
    description: photo.description ? String(photo.description) : '',
    takenAt: photo.takenAt ? String(photo.takenAt) : undefined,
    tags: Array.isArray(photo.tags) ? photo.tags.map(String) : [],
    location: photo.location,
    image: {
      src: String(photo.image?.src ?? ''),
      srcSet: photo.image?.srcSet ? String(photo.image.srcSet) : undefined,
      width: Number(photo.image?.width ?? 0),
      height: Number(photo.image?.height ?? 0),
      alt: String(photo.image?.alt ?? photo.title ?? id),
    },
  }
}

export async function readPhotosConfig(configPath) {
  if (!(await pathExists(configPath))) {
    return []
  }

  const source = await readFile(configPath, 'utf8')
  const arraySource = extractPhotosArraySource(source)
  const photos = Function(`"use strict"; return (${arraySource});`)()

  if (!Array.isArray(photos)) {
    throw new Error('Config file photos export is not an array.')
  }

  return photos.map(normalizePhoto)
}

export async function writePhotosConfig(configPath, photos) {
  await mkdir(path.dirname(configPath), { recursive: true })
  await writeFile(configPath, formatPhotosConfig(photos.map(normalizePhoto)), 'utf8')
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
}

export async function convertImages(userOptions) {
  const options = {
    ...defaultImageOptions,
    ...userOptions,
  }

  validateImageOptions(options)

  const inputDir = path.resolve(options.input)
  const outputDir = path.resolve(options.output)
  const configPath = path.resolve(options.configPath)

  await assertDirectory(inputDir, 'Input path')

  if (normalizeForCompare(inputDir) === normalizeForCompare(outputDir)) {
    throw new Error('Input and output directories must be different.')
  }

  await mkdir(outputDir, { recursive: true })

  const images = await collectImages(inputDir, outputDir, options.recursive)
  const seenOutputs = new Map()
  const operations = []
  const photos = []
  const summary = {
    found: images.length,
    written: 0,
    skipped: 0,
    failed: 0,
  }

  for (const [imageIndex, sourcePath] of images.entries()) {
    const outputPath = getOutputPath(
      sourcePath,
      inputDir,
      outputDir,
      imageIndex + 1,
      options.nameFormat,
    )
    const previousSource = seenOutputs.get(outputPath)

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

    seenOutputs.set(outputPath, sourcePath)

    try {
      const exists = await pathExists(outputPath)
      let status = 'written'

      if (exists && !options.overwrite) {
        summary.skipped += 1
        status = 'exists'
      } else {
        await convertImage(sourcePath, outputPath, options)
        summary.written += 1
      }

      const photo = createPhotoEntry(outputPath, configPath)

      if (!options.dryRun && (await pathExists(outputPath))) {
        const metadata = await readImageMetadata(outputPath)
        photo.image.width = metadata.width
        photo.image.height = metadata.height
      }

      photos.push(photo)
      operations.push({ status, sourcePath, outputPath })
    } catch (error) {
      summary.failed += 1
      operations.push({
        status: 'failed',
        sourcePath,
        outputPath,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  if (options.writeConfig && !options.dryRun) {
    await writePhotosConfig(configPath, photos)
  }

  return {
    inputDir,
    outputDir,
    configPath,
    options,
    photos,
    operations,
    summary,
  }
}
