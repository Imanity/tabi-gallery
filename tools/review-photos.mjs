#!/usr/bin/env node
import path from 'node:path'
import { findPublicRoot } from './image-tool-core.mjs'
import { createPhotoReviewService } from './photo-review-service.mjs'

const args = process.argv.slice(2)
if (!args.length || args.includes('--help')) {
  console.log('Usage: node tools/review-photos.mjs <gallery.json> [--force | --retry-failed]\nUses local manager AI settings and saved Codex authentication. Existing matching reviews are skipped.')
} else {
  const configPath = path.resolve(args[0])
  for (const arg of args.slice(1)) {
    if (!['--force', '--retry-failed'].includes(arg)) throw new Error(`Unknown option: ${arg}`)
  }
  const publicRoot = findPublicRoot(configPath)
  const reviews = createPhotoReviewService({ projectRoot: publicRoot ? path.dirname(publicRoot) : process.cwd() })
  try {
    const queued = args.includes('--retry-failed')
      ? await reviews.retryFailed(configPath)
      : await reviews.enqueueGallery(configPath, { force: args.includes('--force') })
    console.log(`Queued ${queued.added} AI review(s).`)
    await reviews.waitForIdle()
    const { jobs } = await reviews.status(configPath)
    const failed = jobs.filter(job => job.status === 'failed')
    for (const job of failed) console.error(`${job.photoId}: ${job.error}`)
    if (failed.length) process.exitCode = 1
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  } finally { await reviews.stop() }
}
