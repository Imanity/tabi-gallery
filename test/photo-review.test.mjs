import assert from 'node:assert/strict'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import sharp from 'sharp'
import { createPhotoReviewService } from '../tools/photo-review-service.mjs'
import { createApiHandler } from '../tools/galleryManager/backend/api.mjs'
import { convertImages, readGalleryConfig, writeGalleryConfig } from '../tools/image-tool-core.mjs'
import { runCommand } from '../tools/codex-review.mjs'

function trilingual(score, comment = '清晰的主体，光线柔和。') {
  return { score, comments: { 'zh-CN': comment, en: 'A clear subject with soft light.', ja: '被写体が明確で、光が柔らかい。' } }
}

async function fixture(t, runner = async () => trilingual(83)) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tabi-review-test-'))
  const directory = path.join(root, 'public', 'data', 'galleries')
  const input = path.join(root, 'input')
  const output = path.join(root, 'public', 'assets', 'photos', 'trip')
  await mkdir(input, { recursive: true })
  await sharp({ create: { width: 40, height: 30, channels: 3, background: '#286a91' } }).jpeg().toFile(path.join(input, 'photo.jpg'))
  const options = { input, output, configPath: path.join(directory, 'trip.json'), galleryId: 'trip' }
  const imported = await convertImages(options)
  const service = createPhotoReviewService({ projectRoot: root, runner })
  const services = [service]
  t.after(async () => { for (const worker of services) await worker.stop(); await rm(root, { recursive: true, force: true }) })
  return { root, directory, options, imported, service, services, configPath: options.configPath }
}

async function apiFixture(t, fixture) {
  const api = createApiHandler({ projectRoot: fixture.root, reviewService: fixture.service })
  const server = http.createServer((request, response) => api(request, response, new URL(request.url, 'http://localhost')))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`
  return async (route, body, headers = {}) => {
    const response = await fetch(base + route, body === undefined ? { headers } : {
      method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
    })
    return { status: response.status, ...await response.json() }
  }
}

test('new imports queue only new photos; reviews survive normalisation and duplicates do not evaluate twice', async t => {
  let calls = 0
  const f = await fixture(t, async () => { calls += 1; return trilingual(82.25, '有层次的光线。') })
  assert.equal((await f.service.enqueueImported(f.imported)).added, 1)
  await f.service.waitForIdle()
  const photo = (await readGalleryConfig(f.configPath)).photos[0]
  assert.equal(photo.aiReview.score, 82.3)
  assert.equal(photo.aiReview.provider, 'codex-cli')
  assert.deepEqual(photo.aiReview.comments, trilingual(82.25, '有层次的光线。').comments)
  assert.equal(photo.aiReview.version, 2)
  assert.match(photo.aiReview.imageHash, /^[a-f0-9]{64}$/)
  assert.ok(photo.aiReview.evaluatedAt)
  assert.equal((await f.service.enqueueGallery(f.configPath)).added, 0)
  const duplicate = await convertImages(f.options)
  assert.deepEqual(duplicate.addedPhotoIds, [])
  assert.equal((await f.service.enqueueImported(duplicate)).added, 0)
  assert.equal(calls, 1)
  await f.service.saveSettings({ prompt: '专注构图，用中文评价。' })
  assert.equal((await f.service.enqueueGallery(f.configPath)).added, 1)
  await f.service.waitForIdle()
  assert.equal(calls, 2)
})

test('automatic reviews respect the local setting and never queue dry runs or unsaved configs', async t => {
  const f = await fixture(t)
  await f.service.saveSettings({ autoReview: false })
  assert.equal((await f.service.enqueueImported(f.imported)).added, 0)
  await f.service.saveSettings({ autoReview: true })
  assert.equal((await f.service.enqueueImported({ ...f.imported, options: { dryRun: true, writeConfig: true } })).added, 0)
  assert.equal((await f.service.enqueueImported({ ...f.imported, options: { writeConfig: false } })).added, 0)
  assert.equal((await f.service.status()).jobs.length, 0)
})

test('invalid scores fail after bounded retries, leave photos intact and can be retried explicitly', async t => {
  let valid = false, calls = 0
  const f = await fixture(t, async () => { calls += 1; return trilingual(valid ? 88 : 101) })
  await f.service.enqueueImported(f.imported)
  await f.service.waitForIdle()
  assert.equal(calls, 2)
  assert.equal((await f.service.status()).jobs[0].status, 'failed')
  assert.equal((await readGalleryConfig(f.configPath)).photos[0].aiReview, undefined)
  valid = true
  await f.service.retryFailed(f.configPath)
  await f.service.waitForIdle()
  assert.equal((await readGalleryConfig(f.configPath)).photos[0].aiReview.score, 88)
})

test('background commits preserve edits and a stale editor cannot erase a completed review', async t => {
  let release, started
  const ready = new Promise(resolve => { started = resolve })
  const gate = new Promise(resolve => { release = resolve })
  const f = await fixture(t, async () => { started(); await gate; return trilingual(87, '主体突出。') })
  const request = await apiFixture(t, f)
  const stale = structuredClone(f.imported.gallery.photos)
  await f.service.enqueueImported(f.imported)
  await ready
  stale[0].title = 'Edited while evaluating'
  const body = { configPath: f.configPath, photos: stale, taxonomyPath: path.join(f.root, 'taxonomy.json') }
  assert.equal((await request('/api/config', body)).status, 200)
  release()
  await f.service.waitForIdle()
  assert.equal((await readGalleryConfig(f.configPath)).photos[0].title, 'Edited while evaluating')
  const saved = await request('/api/config', body)
  assert.equal(saved.gallery.photos[0].aiReview.score, 87)
  assert.deepEqual(saved.gallery.photos[0].aiReview.comments, trilingual(87, '主体突出。').comments)
  body.photos[0].image.src = '/different.jpg'
  assert.equal((await request('/api/config', body)).gallery.photos[0].aiReview, undefined)
})

test('changed or deleted photos reject late AI results', async t => {
  let release, started
  const ready = new Promise(resolve => { started = resolve })
  const gate = new Promise(resolve => { release = resolve })
  const f = await fixture(t, async () => { started(); await gate; return trilingual(91) })
  await f.service.enqueueImported(f.imported)
  await ready
  await writeFile(f.imported.operations[0].outputPath, 'replacement image bytes')
  release()
  await f.service.waitForIdle()
  assert.equal((await f.service.status()).jobs[0].status, 'cancelled')
  assert.equal((await readGalleryConfig(f.configPath)).photos[0].aiReview, undefined)
})

test('interrupted tasks resume on restart and task snapshots do not expose the prompt', async t => {
  const f = await fixture(t)
  await f.service.stop()
  await f.service.enqueueGallery(f.configPath)
  const jobsPath = path.join(f.root, '.tabi-gallery', 'review-jobs.json')
  const jobs = JSON.parse(await readFile(jobsPath, 'utf8'))
  jobs[0].status = 'running'
  jobs[0].pid = 2147483647
  delete jobs[0].version
  jobs[0].promptHash = 'previous-single-language-contract'
  await writeFile(jobsPath, JSON.stringify(jobs))
  const resumed = createPhotoReviewService({ projectRoot: f.root, runner: async () => trilingual(70, '重启后评价。') })
  f.services.push(resumed)
  await resumed.start()
  await resumed.waitForIdle()
  const snapshot = await resumed.status()
  assert.equal(snapshot.jobs[0].status, 'completed')
  assert.equal(snapshot.jobs[0].settings, undefined)
  assert.equal(snapshot.jobs[0].version, 2)
  assert.notEqual(snapshot.jobs[0].promptHash, 'previous-single-language-contract')
})

test('manager import automatically queues reviews and rejects cross-origin execution requests', async t => {
  const f = await fixture(t)
  const request = await apiFixture(t, f)
  await sharp({ create: { width: 40, height: 30, channels: 3, background: '#a35124' } }).jpeg().toFile(path.join(f.options.input, 'second.jpg'))
  const result = await request('/api/export', f.options)
  assert.equal(result.status, 200)
  assert.equal(result.reviewQueue.added, 1)
  await f.service.waitForIdle()
  const photos = (await readGalleryConfig(f.configPath)).photos
  assert.equal(photos[0].aiReview, undefined)
  assert.equal(photos[1].aiReview.score, 83)
  assert.equal((await request('/api/ai/settings', { command: 'other' }, { origin: 'https://unrelated.example' })).status, 403)
})

test('CLI runner passes multiline input literally, reports errors, and enforces a timeout', async () => {
  const input = 'a\n$(not a command) `also literal` "quotes"'
  const result = await runCommand(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], { input })
  assert.equal(result.stdout, input)
  await assert.rejects(runCommand(process.execPath, ['-e', 'process.stderr.write("fixture failure"); process.exit(2)']), /fixture failure/)
  await assert.rejects(runCommand(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 50 }), /timed out/)
})

test('a new request supersedes an in-flight result instead of publishing the old prompt result', async t => {
  let release, started, calls = 0
  const ready = new Promise(resolve => { started = resolve })
  const gate = new Promise(resolve => { release = resolve })
  t.after(() => release())
  const f = await fixture(t, async () => {
    calls += 1
    if (calls === 1) { started(); await gate; return trilingual(10, 'Old prompt') }
    return trilingual(90, 'New prompt')
  })
  await f.service.enqueueImported(f.imported)
  await ready
  await f.service.saveSettings({ prompt: 'New critique preference' })
  await f.service.enqueueGallery(f.configPath, { force: true })
  release()
  await f.service.waitForIdle()
  assert.equal((await readGalleryConfig(f.configPath)).photos[0].aiReview.comments['zh-CN'], 'New prompt')
  assert.deepEqual((await f.service.status()).jobs.map(job => job.status), ['cancelled', 'completed'])
})

test('two workers sharing a project deduplicate jobs and evaluate serially', async t => {
  let calls = 0, active = 0, maximum = 0
  const runner = async () => {
    calls += 1; active += 1; maximum = Math.max(maximum, active)
    await new Promise(resolve => setTimeout(resolve, 15))
    active -= 1
    return trilingual(80)
  }
  const f = await fixture(t, runner)
  const gallery = await readGalleryConfig(f.configPath)
  gallery.photos.push({ ...gallery.photos[0], id: 'second-photo' })
  await writeGalleryConfig(f.configPath, gallery)
  const second = createPhotoReviewService({ projectRoot: f.root, runner })
  f.services.push(second)
  const enqueued = await Promise.all([f.service.enqueueGallery(f.configPath), second.enqueueGallery(f.configPath)])
  assert.equal(enqueued.reduce((count, result) => count + result.added, 0), 2)
  await Promise.all([f.service.waitForIdle(), second.waitForIdle()])
  assert.equal(calls, 2)
  assert.equal(maximum, 1)
})

test('dry-run imports do not create config directories, locks, or AI tasks', async t => {
  const f = await fixture(t)
  const untouched = path.join(f.root, 'dry-run-only')
  const result = await convertImages({ ...f.options, configPath: path.join(untouched, 'public/data/galleries/trip.json'), output: path.join(untouched, 'public/assets/photos/trip'), dryRun: true })
  assert.deepEqual(result.addedPhotoIds, [])
  assert.equal((await f.service.enqueueImported(result)).added, 0)
  await assert.rejects(access(untouched), { code: 'ENOENT' })
})

test('missing/outdated review backfills a legacy result even with otherwise matching cache metadata', async t => {
  let calls = 0
  const f = await fixture(t, async () => { calls += 1; return trilingual(84) })
  await f.service.enqueueImported(f.imported)
  await f.service.waitForIdle()
  const gallery = await readGalleryConfig(f.configPath)
  gallery.photos[0].aiReview.comment = '旧的单语评价。'
  delete gallery.photos[0].aiReview.comments
  await writeGalleryConfig(f.configPath, gallery)
  assert.equal((await readGalleryConfig(f.configPath)).photos[0].aiReview.comment, '旧的单语评价。')
  assert.equal((await f.service.enqueueGallery(f.configPath)).added, 1)
  await f.service.waitForIdle()
  assert.equal(calls, 2)
  assert.deepEqual((await readGalleryConfig(f.configPath)).photos[0].aiReview.comments, trilingual(84).comments)
})

test('an incomplete translation response fails without overwriting the previous valid result', async t => {
  const f = await fixture(t, async () => ({ score: 65, comments: { 'zh-CN': '新评价', en: 'New critique' } }))
  const gallery = await readGalleryConfig(f.configPath)
  gallery.photos[0].aiReview = { score: 90, comment: '原来的评价。', version: 1 }
  await writeGalleryConfig(f.configPath, gallery)
  await f.service.enqueueGallery(f.configPath)
  await f.service.waitForIdle()
  assert.deepEqual((await readGalleryConfig(f.configPath)).photos[0].aiReview, gallery.photos[0].aiReview)
  const job = (await f.service.status()).jobs[0]
  assert.equal(job.status, 'failed')
  assert.match(job.error, /zh-CN, en and ja/)
})
