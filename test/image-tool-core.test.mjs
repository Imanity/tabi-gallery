import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import sharp from 'sharp'
import { formatPhotoDateTime } from '../src/utils/formatPhotoDateTime.ts'
import {
  convertImages,
  normalizeGalleryTaxonomy,
  normalizePhotoTaxonomy,
  writeGalleryConfig,
} from '../tools/image-tool-core.mjs'

test('photo dates are normalized from common date and date-time formats', () => {
  assert.deepEqual(formatPhotoDateTime('25.12.30', 'zh-CN'), {
    dateTime: '2025-12-30',
    display: '2025年12月30日',
  })
  assert.equal(
    formatPhotoDateTime('2026-01-02T15:04:05', 'zh-CN')?.display,
    '2026年1月2日 15:04:05',
  )
  assert.equal(formatPhotoDateTime('30/12/2025', 'zh-CN')?.dateTime, '2025-12-30')
  assert.equal(
    formatPhotoDateTime('2025年12月30日 14時05分', 'zh-CN')?.dateTime,
    '2025-12-30T14:05',
  )
  assert.equal(
    formatPhotoDateTime('2025:12:30 14:05:06', 'zh-CN')?.dateTime,
    '2025-12-30T14:05:06',
  )
  assert.equal(formatPhotoDateTime('20251230', 'zh-CN')?.dateTime, '2025-12-30')
})

test('taxonomy maps existing localized values to stable IDs without changing other fields', () => {
  const taxonomy = normalizeGalleryTaxonomy({
    defaultLocale: 'zh-CN',
    locales: ['zh-CN', 'en'],
    tags: [
      {
        id: 'terraces',
        labels: { 'zh-CN': '梯田', en: 'Terraces' },
        aliases: ['梯田'],
      },
    ],
    countries: [
      {
        id: 'china',
        labels: { 'zh-CN': '中国', en: 'China' },
        aliases: ['中国'],
      },
    ],
  })
  const [photo] = normalizePhotoTaxonomy(
    [
      {
        id: 'photo-1',
        title: 'Photo 1',
        description: 'kept',
        tags: ['梯田'],
        location: {
          label: '云南',
          latitude: 25,
          longitude: 102,
          country: '中国',
        },
        image: { src: '/photo.jpg', width: 10, height: 8, alt: 'Photo 1' },
      },
    ],
    taxonomy,
  )

  assert.deepEqual(photo.tags, ['china', 'terraces'])
  assert.equal(photo.location.country, 'china')
  assert.equal(photo.description, 'kept')
  assert.equal(photo.location.label, '云南')
})

test('country is kept as an automatic tag and replaces a stale country tag', () => {
  const taxonomy = normalizeGalleryTaxonomy({
    tags: [{ id: 'panorama', labels: { en: 'Panorama' } }],
    countries: [
      { id: 'china', labels: { en: 'China' } },
      { id: 'japan', labels: { en: 'Japan' } },
    ],
  })
  const [photo, photoWithoutCountry] = normalizePhotoTaxonomy(
    [
      {
        id: 'photo-1',
        tags: ['china', 'panorama'],
        location: { country: 'japan' },
        image: {},
      },
      {
        id: 'photo-2',
        tags: ['china', 'panorama'],
        image: {},
      },
    ],
    taxonomy,
  )

  assert.deepEqual(photo.tags, ['japan', 'panorama'])
  assert.equal(photo.location.country, 'japan')
  assert.deepEqual(photoWithoutCountry.tags, ['panorama'])
})

test('append mode preserves existing photos, continues numbering, and skips duplicates', async () => {
  const testRoot = await mkdtemp(path.join(os.tmpdir(), 'tabi-gallery-'))

  try {
    const firstInput = path.join(testRoot, 'input-first')
    const secondInput = path.join(testRoot, 'input-second')
    const duplicateInput = path.join(testRoot, 'input-duplicate')
    const output = path.join(testRoot, 'public', 'assets', 'photos', 'travel')
    const configPath = path.join(
      testRoot,
      'public',
      'data',
      'galleries',
      'travel.json',
    )
    const manifestPath = path.join(
      testRoot,
      'public',
      'data',
      'galleries',
      'index.json',
    )

    await Promise.all([
      mkdir(firstInput, { recursive: true }),
      mkdir(secondInput, { recursive: true }),
      mkdir(duplicateInput, { recursive: true }),
    ])
    const firstSource = path.join(firstInput, 'red.png')
    await sharp({
      create: { width: 12, height: 8, channels: 3, background: '#cc3322' },
    })
      .png()
      .toFile(firstSource)
    await sharp({
      create: { width: 8, height: 12, channels: 3, background: '#2255cc' },
    })
      .png()
      .toFile(path.join(secondInput, 'blue.png'))
    await copyFile(firstSource, path.join(duplicateInput, 'same-content.png'))

    const options = {
      output,
      configPath,
      manifestPath,
      galleryId: 'travel',
      galleryTitle: 'Travel',
      mode: 'append',
    }
    const first = await convertImages({ ...options, input: firstInput })
    first.gallery.photos[0].title = 'Edited title'
    const existingLocation = { label: 'Original place', latitude: 1, longitude: 2 }
    first.gallery.photos[0].location = existingLocation
    await writeGalleryConfig(configPath, first.gallery)
    const importLocation = { label: 'Tokyo', latitude: 35.1234567, longitude: 139.7654321, country: 'japan' }
    const second = await convertImages({ ...options, input: secondInput, location: importLocation })
    const duplicate = await convertImages({ ...options, input: duplicateInput })

    assert.equal(first.summary.added, 1)
    assert.equal(second.summary.added, 1)
    assert.equal(second.summary.total, 2)
    assert.equal(second.photos[0].title, 'Edited title')
    assert.deepEqual(JSON.parse(JSON.stringify(second.photos[0].location)), existingLocation)
    assert.deepEqual(JSON.parse(JSON.stringify(second.photos[1].location)), importLocation)
    assert.deepEqual(second.photos[1].tags, ['japan'])
    assert.match(second.photos[0].image.src, /00001\.jpg$/)
    assert.match(second.photos[1].image.src, /00002\.jpg$/)
    assert.equal(duplicate.summary.added, 0)
    assert.equal(duplicate.summary.skipped, 1)
    assert.equal(duplicate.summary.total, 2)

    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    const gallery = JSON.parse(await readFile(configPath, 'utf8'))
    assert.equal(manifest.galleries.length, 1)
    assert.equal(manifest.galleries[0].id, 'travel')
    assert.equal(manifest.taxonomy, '/data/gallery-taxonomy.json')
    assert.equal(gallery.photos.length, 2)
    assert.equal(new Set(gallery.photos.map((photo) => photo.id)).size, 2)
  } finally {
    await rm(testRoot, { recursive: true, force: true })
  }
})
