import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createApiHandler } from '../tools/galleryManager/backend/api.mjs'
import { listGalleryConfigs } from '../tools/galleryManager/backend/configs.mjs'
import { normalizeImportLocation, writeGalleryConfig, writeGalleryTaxonomy } from '../tools/image-tool-core.mjs'

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tabi-manager-'))
  const directory = path.join(root, 'public', 'data', 'galleries')
  await mkdir(directory, { recursive: true })
  const api = createApiHandler()
  const server = http.createServer((request, response) => api(request, response, new URL(request.url, 'http://localhost')))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  })
  const base = `http://127.0.0.1:${server.address().port}`
  return {
    root, directory,
    async request(route, body) {
      const response = await fetch(`${base}${route}`, body === undefined ? {} : {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      })
      return { status: response.status, ...await response.json() }
    },
  }
}

test('config directory lists unregistered galleries, skips other JSON schemas and reports broken JSON', async t => {
  const { directory, request } = await fixture(t)
  await writeGalleryConfig(path.join(directory, 'trip.json'), { id: 'trip', title: 'Trip', photos: [{ id: 'one' }] })
  await writeFile(path.join(directory, 'index.json'), JSON.stringify({ galleries: [] }))
  await writeFile(path.join(directory, 'taxonomy.json'), JSON.stringify({ tags: [], countries: [] }))
  await writeFile(path.join(directory, 'broken.json'), '{ broken')
  await mkdir(path.join(directory, 'nested.json'))
  const listing = await request(`/api/configs?directory=${encodeURIComponent(directory)}`)
  assert.equal(listing.status, 200)
  assert.deepEqual(listing.configs.map(config => config.name), ['broken.json', 'trip.json'])
  assert.ok(listing.configs[0].error)
  assert.equal(listing.configs[1].photoCount, 1)
  assert.equal(listing.configs[1].configPath, path.join(directory, 'trip.json'))
  assert.equal(listing.manifestPath, path.join(directory, 'index.json'))
})

test('new configs are created in the selected directory, registered, and never overwrite existing files or IDs', async t => {
  const { directory, request } = await fixture(t)
  const reserved = await request('/api/gallery', { directory, id: 'index' })
  assert.equal(reserved.status, 500)
  assert.equal((await listGalleryConfigs(directory)).configs.length, 0)
  const created = await request('/api/gallery', { directory, id: 'tokyo', title: 'Tokyo trip' })
  assert.equal(created.status, 201)
  assert.equal(created.configPath, path.join(directory, 'tokyo.json'))
  const before = await readFile(created.configPath, 'utf8')
  assert.equal(JSON.parse(before).title, 'Tokyo trip')
  const manifest = JSON.parse(await readFile(path.join(directory, 'index.json'), 'utf8'))
  assert.equal(manifest.galleries[0].id, 'tokyo')
  assert.equal((await request('/api/gallery', { directory, id: 'tokyo', title: 'Overwrite' })).status, 500)
  assert.equal(await readFile(created.configPath, 'utf8'), before)
  await writeGalleryConfig(path.join(directory, 'unregistered.json'), { id: 'kyoto', title: 'Kyoto', photos: [] })
  assert.equal((await request('/api/gallery', { directory, id: 'kyoto' })).status, 500)
  await writeFile(path.join(directory, 'occupied.json'), '{ broken')
  assert.equal((await request('/api/gallery', { directory, id: 'occupied' })).status, 500)
  assert.equal(await readFile(path.join(directory, 'occupied.json'), 'utf8'), '{ broken')
})

test('editing locations saves precise coordinates and country tags, while rejecting invalid coordinates without rewriting the config', async t => {
  const { root, directory, request } = await fixture(t)
  const created = await request('/api/gallery', { directory, id: 'trip' })
  const taxonomyPath = path.join(root, 'public', 'data', 'gallery-taxonomy.json')
  await writeGalleryTaxonomy(taxonomyPath, { countries: [{ id: 'japan', labels: { en: 'Japan' } }] })
  const photo = {
    id: 'one', title: 'Photo', tags: [], image: { src: '/one.jpg', width: 10, height: 10, alt: 'Photo' },
    location: { label: 'Tokyo', latitude: 35.1234567, longitude: 139.7654321, country: 'japan' },
  }
  const body = { configPath: created.configPath, manifestPath: created.manifestPath, taxonomyPath, photos: [photo] }
  const saved = await request('/api/config', body)
  assert.equal(saved.status, 200)
  assert.deepEqual(saved.gallery.photos[0].location, photo.location)
  assert.deepEqual(saved.gallery.photos[0].tags, ['japan'])
  const before = await readFile(created.configPath, 'utf8')
  const invalid = await request('/api/config', { ...body, photos: [{ ...photo, location: { ...photo.location, latitude: 91 } }] })
  assert.equal(invalid.status, 500)
  assert.equal(await readFile(created.configPath, 'utf8'), before)
})

test('location validation preserves zero coordinates and rejects empty, nonfinite or out-of-range values', () => {
  assert.equal(normalizeImportLocation(null), undefined)
  assert.deepEqual(normalizeImportLocation({ latitude: 0, longitude: 0 }), {
    label: '0.000000, 0.000000', latitude: 0, longitude: 0, country: undefined, region: undefined,
  })
  for (const location of [
    { latitude: '', longitude: 0 }, { latitude: null, longitude: 0 },
    { latitude: 0, longitude: 181 }, { latitude: NaN, longitude: 0 }, { latitude: 91, longitude: 0 },
  ]) assert.throws(() => normalizeImportLocation(location), /latitude/)
})

test('vocabulary changes also check photos in unregistered configs from the selected directory', async t => {
  const { root, directory, request } = await fixture(t)
  const taxonomyPath = path.join(root, 'public', 'data', 'gallery-taxonomy.json')
  await writeGalleryTaxonomy(taxonomyPath, { countries: [{ id: 'japan', labels: { en: 'Japan' } }] })
  await writeGalleryConfig(path.join(directory, 'unregistered.json'), {
    id: 'trip', title: 'Trip', photos: [{
      id: 'one', tags: ['japan'], location: { label: 'Tokyo', latitude: 35, longitude: 139, country: 'japan' },
    }],
  })
  const before = await readFile(taxonomyPath, 'utf8')
  const result = await request('/api/taxonomy', {
    taxonomyPath, manifestPath: path.join(directory, 'index.json'), taxonomy: { tags: [], countries: [] },
  })
  assert.equal(result.status, 500)
  assert.match(result.error, /japan/)
  assert.equal(await readFile(taxonomyPath, 'utf8'), before)
})
