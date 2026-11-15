import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { hashFile, readGalleryConfig, writeGalleryConfig, writeJsonAtomic } from './image-tool-core.mjs'
import { withFileLock, isProcessAlive } from './file-lock.mjs'
import { checkCodex, runCodexReview } from './codex-review.mjs'
import { defaultReviewPrompt, normalizeAiReview, reviewVersion, reviewLocales, hasCompleteReviewTranslations } from './photo-review-data.mjs'
import { resolvePhotoAssetPath } from './galleryManager/backend/assets.mjs'

const hash = value => createHash('sha256').update(value).digest('hex')
const promptFingerprint = prompt => hash(JSON.stringify({ version: reviewVersion, locales: reviewLocales, prompt }))
const active = job => ['queued', 'running'].includes(job.status)
const defaults = {
  autoReview: true, command: 'codex', model: '', prompt: defaultReviewPrompt, timeoutSeconds: 180,
}

async function readLocalJson(filePath, fallback) {
  try { return JSON.parse(await readFile(filePath, 'utf8')) } catch (error) {
    if (error.code === 'ENOENT') return fallback
    throw error
  }
}

function normalizeSettings(value) {
  const settings = { ...defaults, ...value }
  for (const key of ['command', 'model', 'prompt']) {
    if (typeof settings[key] !== 'string') throw new Error(`Invalid AI setting: ${key}`)
    settings[key] = settings[key].trim()
  }
  if (!settings.command || !settings.prompt || settings.prompt.length > 8000 ||
      settings.command.length > 1000 || settings.model.length > 200 ||
      typeof settings.autoReview !== 'boolean' || !Number.isInteger(settings.timeoutSeconds) ||
      settings.timeoutSeconds < 15 || settings.timeoutSeconds > 600) {
    throw new Error('Enter a CLI executable, a prompt (up to 8000 characters), and a timeout of 15–600 seconds.')
  }
  return Object.fromEntries(Object.keys(defaults).map(key => [key, settings[key]]))
}

export function createPhotoReviewService({ projectRoot = process.cwd(), runner = runCodexReview, checker = checkCodex } = {}) {
  const stateDirectory = path.join(path.resolve(projectRoot), '.tabi-gallery')
  const settingsPath = path.join(stateDirectory, 'ai-settings.json')
  const jobsPath = path.join(stateDirectory, 'review-jobs.json')
  let pump = null
  let stopped = false
  let queueError = ''
  let wakeRequested = false

  async function getSettings() {
    return normalizeSettings(await readLocalJson(settingsPath, {}))
  }

  async function saveSettings(value) {
    return withFileLock(settingsPath, async () => {
      const settings = normalizeSettings({ ...await getSettings(), ...value })
      await writeJsonAtomic(settingsPath, settings)
      return settings
    })
  }

  async function updateJobs(action) {
    return withFileLock(jobsPath, async () => {
      const jobs = await readLocalJson(jobsPath, [])
      if (!Array.isArray(jobs)) throw new Error('Invalid local AI task file.')
      for (const job of jobs) {
        if (job.status === 'running' && !isProcessAlive(job.pid)) {
          job.status = 'queued'
          job.error = 'Previous worker stopped; resuming this task.'
        }
        if (job.status === 'queued' && job.version !== reviewVersion) {
          job.version = reviewVersion
          job.promptHash = promptFingerprint(job.settings.prompt)
        }
      }
      const result = await action(jobs)
      await writeJsonAtomic(jobsPath, jobs)
      return result
    })
  }

  async function finish(job, review) {
    // Keep the task lock until the gallery commit so superseded tasks cannot publish late results.
    await updateJobs(async jobs => {
      const current = jobs.find(item => item.id === job.id)
      if (current?.status !== 'running') return
      await withFileLock(job.configPath, async () => {
        const gallery = await readGalleryConfig(job.configPath)
        const photo = gallery.photos.find(item => item.id === job.photoId)
        const asset = photo && await resolvePhotoAssetPath(job.configPath, photo.image.src)
        if (!photo || photo.image.src !== job.imageSrc || !asset || await hashFile(asset) !== job.imageHash) {
          current.status = 'cancelled'
          current.error = 'Photo was removed or changed while its review was running.'
          return
        }
        photo.aiReview = normalizeAiReview({
          ...review, version: reviewVersion, provider: 'codex-cli', model: job.settings.model || 'default',
          promptHash: job.promptHash, imageHash: job.imageHash, evaluatedAt: new Date().toISOString(),
        })
        await writeGalleryConfig(job.configPath, gallery)
        current.status = 'completed'
        current.error = ''
        current.completedAt = new Date().toISOString()
      })
    })
  }

  async function work() {
    while (!stopped) {
      // One evaluation at a time, including across a manager and a separate importer process.
      const worked = await withFileLock(path.join(stateDirectory, 'review-worker'), async () => {
        const job = await updateJobs(jobs => {
          const next = jobs.find(item => item.status === 'queued')
          if (!next) return null
          next.status = 'running'
          next.pid = process.pid
          next.attempts += 1
          next.startedAt = new Date().toISOString()
          return structuredClone(next)
        })
        if (!job) return false
        try {
          const gallery = await readGalleryConfig(job.configPath)
          const photo = gallery.photos.find(item => item.id === job.photoId)
          const imagePath = photo && await resolvePhotoAssetPath(job.configPath, photo.image.src)
          if (!imagePath || photo.image.src !== job.imageSrc || await hashFile(imagePath) !== job.imageHash) {
            await updateJobs(jobs => {
              const current = jobs.find(item => item.id === job.id)
              if (current?.status === 'running') {
                current.status = 'cancelled'
                current.error = 'Photo was removed or changed before evaluation.'
              }
            })
            return true
          }
          const review = normalizeAiReview(await runner({ imagePath, settings: job.settings }), { requireAllLanguages: true })
          await finish(job, review)
        } catch (error) {
          await updateJobs(jobs => {
            const current = jobs.find(item => item.id === job.id)
            if (current?.status === 'running') {
              current.status = current.attempts < 2 ? 'queued' : 'failed'
              current.error = error instanceof Error ? error.message : String(error)
            }
          })
        }
        return true
      }, 660_000)
      if (!worked) break
    }
  }

  function kick() {
    if (stopped) return
    if (pump) { wakeRequested = true; return }
    wakeRequested = false
    queueError = ''
    pump = work().catch(error => { queueError = error.message }).finally(() => {
      pump = null
      if (wakeRequested && !queueError) kick()
    })
  }

  async function enqueueGallery(configPath, { photoIds, force = false } = {}) {
    configPath = path.resolve(configPath)
    const settings = await getSettings()
    const gallery = await readGalleryConfig(configPath)
    const promptHash = promptFingerprint(settings.prompt)
    const candidates = []
    let skipped = 0
    for (const photo of gallery.photos) {
      if (photoIds && !photoIds.includes(photo.id)) continue
      const asset = await resolvePhotoAssetPath(configPath, photo.image.src)
      if (!asset) { skipped += 1; continue }
      const imageHash = await hashFile(asset)
      const review = photo.aiReview
      if (!force && review?.provider === 'codex-cli' && review.version === reviewVersion && hasCompleteReviewTranslations(review) &&
          review.imageHash === imageHash && review.promptHash === promptHash &&
          review.model === (settings.model || 'default')) { skipped += 1; continue }
      candidates.push({
        id: randomUUID(), configPath, photoId: photo.id, title: photo.title,
        imageSrc: photo.image.src, imageHash, promptHash, settings, version: reviewVersion,
        status: 'queued', attempts: 0, error: '', createdAt: new Date().toISOString(),
      })
    }
    const added = await updateJobs(jobs => {
      let count = 0
      for (const candidate of candidates) {
        const samePhoto = job => job.configPath === configPath && job.photoId === candidate.photoId
        if (jobs.some(job => samePhoto(job) && active(job) && job.imageHash === candidate.imageHash &&
            job.promptHash === promptHash && job.settings.model === settings.model)) { skipped += 1; continue }
        for (const job of jobs.filter(job => samePhoto(job) && (active(job) || job.status === 'failed'))) {
          job.status = 'cancelled'
          job.error = 'Superseded by a newer evaluation request.'
        }
        jobs.push(candidate)
        count += 1
      }
      return count
    })
    kick()
    return { added, skipped }
  }

  async function enqueueImported(result) {
    if (!result.options.writeConfig || result.options.dryRun || !result.addedPhotoIds?.length ||
        !(await getSettings()).autoReview) return { added: 0, skipped: 0 }
    return enqueueGallery(result.configPath, { photoIds: result.addedPhotoIds })
  }

  async function status(configPath) {
    const jobs = await updateJobs(items => items
      .filter(job => !configPath || job.configPath === path.resolve(configPath))
      .map(({ settings, ...job }) => job))
    const error = queueError
    if (jobs.some(active)) kick()
    return { jobs, error }
  }

  return {
    getSettings, saveSettings, enqueueGallery, enqueueImported, status,
    async check() { return checker((await getSettings()).command) },
    async start() { await mkdir(stateDirectory, { recursive: true }); kick() },
    async retryFailed(configPath) {
      const groups = await updateJobs(jobs => {
        const latest = new Map()
        for (const job of jobs) latest.set(`${job.configPath}\0${job.photoId}`, job)
        const groups = new Map()
        for (const job of latest.values()) {
          if (job.status !== 'failed' || (configPath && job.configPath !== path.resolve(configPath))) continue
          if (!groups.has(job.configPath)) groups.set(job.configPath, [])
          groups.get(job.configPath).push(job.photoId)
        }
        return groups
      })
      let count = 0
      for (const [galleryPath, photoIds] of groups) {
        count += (await enqueueGallery(galleryPath, { photoIds, force: true })).added
      }
      return { added: count }
    },
    async cancelQueued(configPath) {
      await updateJobs(jobs => {
        for (const job of jobs) {
          if (job.status === 'queued' && (!configPath || job.configPath === path.resolve(configPath))) {
            job.status = 'cancelled'; job.error = 'Stopped by user.'
          }
        }
      })
    },
    async waitForIdle() {
      let remaining
      do {
        kick()
        await pump
        if (queueError) break
        remaining = await updateJobs(jobs => jobs.some(active))
      } while (remaining)
      if (queueError) throw new Error(queueError)
    },
    async stop() { stopped = true; await pump },
  }
}
