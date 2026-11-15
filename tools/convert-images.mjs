#!/usr/bin/env node

import process from 'node:process'
import path from 'node:path'
import { convertImages, defaultImageOptions, findPublicRoot } from './image-tool-core.mjs'
import { createPhotoReviewService } from './photo-review-service.mjs'

function printHelp() {
  console.log(`Usage:
  npm run tools:images -- --input <dir> --output <dir> [options]

Options:
  -i, --input <dir>       Source image directory. Required.
  -o, --output <dir>      Export directory. Required.
  -c, --config <file>     Gallery JSON. Default: ${defaultImageOptions.configPath}.
  --manifest <file>       Gallery manifest. Default: index.json beside the config.
  --gallery <id>          Stable gallery ID. Default: config filename.
  --title <title>         Gallery title. Default: gallery ID.
  --mode <mode>           append (default) or replace.
  -s, --size <px>         Max width or height. Default: ${defaultImageOptions.size}.
  -q, --quality <1-100>   JPEG quality. Default: ${defaultImageOptions.quality}.
  --name-format <format>  Output filename format. Default: {index}.
  --recursive             Scan subdirectories. Default.
  --no-recursive          Only scan the top-level input directory.
  --overwrite             Replace unregistered exported files.
  --no-config             Do not write a gallery config.
  --no-manifest           Do not add the gallery to index.json.
  --dry-run               Show what would be written without writing files.
  --no-ai                 Import without automatically evaluating new photos.
  -h, --help              Show this help.

Examples:
  npm run tools:images -- --input ./photos/raw --output ./public/assets/photos/default
  npm run tools:images -- -i D:\\Photos\\raw -o .\\public\\assets\\photos\\tokyo --config .\\public\\data\\galleries\\tokyo.json --gallery tokyo --title "Tokyo"
  npm run tools:images -- --input ./more --output ./public/assets/photos/tokyo --config ./public/data/galleries/tokyo.json
  npm run tools:images -- --input ./raw --output ./public/assets/photos/default --name-format "{name}"

Name format tokens:
  {index}                 Sequence number padded to 5 digits; append continues after existing photos.
  {name}                  Original filename without extension.
  {dir}                   Source relative directory.
`)
}

function readValue(args, index, name) {
  const value = args[index + 1]

  if (!value || value.startsWith('-')) {
    throw new Error(`Missing value for ${name}.`)
  }

  return value
}

function parseArgs(args) {
  const options = {
    ...defaultImageOptions,
    dryRun: false,
    input: '',
    output: '',
  }

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    const [name, inlineValue] = arg.includes('=') ? arg.split(/=(.*)/s, 2) : [arg]

    switch (name) {
      case '-h':
      case '--help':
        options.help = true
        break
      case '-i':
      case '--input':
        options.input = inlineValue ?? readValue(args, index, name)
        if (!inlineValue) index += 1
        break
      case '-o':
      case '--output':
        options.output = inlineValue ?? readValue(args, index, name)
        if (!inlineValue) index += 1
        break
      case '-c':
      case '--config':
      case '--config-output':
        options.configPath = inlineValue ?? readValue(args, index, name)
        if (!inlineValue) index += 1
        break
      case '--manifest':
        options.manifestPath = inlineValue ?? readValue(args, index, name)
        if (!inlineValue) index += 1
        break
      case '--gallery':
        options.galleryId = inlineValue ?? readValue(args, index, name)
        if (!inlineValue) index += 1
        break
      case '--title':
        options.galleryTitle = inlineValue ?? readValue(args, index, name)
        if (!inlineValue) index += 1
        break
      case '--mode':
        options.mode = inlineValue ?? readValue(args, index, name)
        if (!inlineValue) index += 1
        break
      case '-s':
      case '--size':
        options.size = Number(inlineValue ?? readValue(args, index, name))
        if (!inlineValue) index += 1
        break
      case '-q':
      case '--quality':
        options.quality = Number(inlineValue ?? readValue(args, index, name))
        if (!inlineValue) index += 1
        break
      case '--name-format':
        options.nameFormat = inlineValue ?? readValue(args, index, name)
        if (!inlineValue) index += 1
        break
      case '--recursive':
        options.recursive = true
        break
      case '--no-recursive':
        options.recursive = false
        break
      case '--overwrite':
        options.overwrite = true
        break
      case '--no-config':
        options.writeConfig = false
        break
      case '--no-manifest':
        options.writeManifest = false
        break
      case '--dry-run':
        options.dryRun = true
        break
      case '--no-ai':
        options.autoReview = false
        break
      default:
        throw new Error(`Unknown option: ${arg}`)
    }
  }

  return options
}

async function main() {
  const options = parseArgs(process.argv.slice(2))

  if (options.help) {
    printHelp()
    return
  }

  const result = await convertImages(options)

  console.log(`Input: ${result.inputDir}`)
  console.log(`Output: ${result.outputDir}`)
  console.log(`Config: ${options.writeConfig ? result.configPath : 'disabled'}`)
  console.log(
    `Manifest: ${options.writeConfig && options.writeManifest ? result.manifestPath : 'disabled'}`,
  )
  console.log(`Gallery: ${result.gallery.title} (${result.gallery.id})`)
  console.log(`Import mode: ${options.mode}`)
  console.log(`Resize: max ${options.size}px, JPEG quality ${options.quality}`)
  console.log(`Name format: ${options.nameFormat}`)
  console.log(options.dryRun ? 'Mode: dry run' : 'Mode: write files')
  console.log('')

  for (const operation of result.operations) {
    if (operation.status === 'failed') {
      console.error(`FAIL ${operation.sourcePath}`)
      console.error(`  ${operation.error}`)
      continue
    }

    if (operation.status === 'skipped') {
      console.warn(`SKIP ${operation.sourcePath}`)
      console.warn(`  ${operation.reason}${operation.outputPath ? `: ${operation.outputPath}` : ''}`)
      continue
    }

    console.log(`${options.dryRun ? 'PLAN' : 'OK'} ${operation.sourcePath} -> ${operation.outputPath}`)
  }

  console.log('')
  console.log(
    `Done. Found: ${result.summary.found}, added: ${result.summary.added}, skipped: ${result.summary.skipped}, failed: ${result.summary.failed}, total: ${result.summary.total}.`,
  )

  if (result.summary.failed > 0) {
    process.exitCode = 1
  }

  if (options.autoReview !== false && !options.dryRun && options.writeConfig && result.addedPhotoIds.length) {
    const publicRoot = findPublicRoot(result.configPath)
    const reviews = createPhotoReviewService({ projectRoot: publicRoot ? path.dirname(publicRoot) : process.cwd() })
    try {
      const queued = await reviews.enqueueImported(result)
      if (queued.added) {
        console.log(`AI reviews queued: ${queued.added}. Waiting for Codex…`)
        await reviews.waitForIdle()
        const { jobs } = await reviews.status(result.configPath)
        const failed = jobs.filter(job => result.addedPhotoIds.includes(job.photoId) && job.status === 'failed')
        console.log(`AI reviews finished. Failed: ${failed.length}. Photos remain imported.`)
        for (const job of failed) console.error(`${job.photoId}: ${job.error}`)
        if (failed.length) process.exitCode = 1
      }
    } finally { await reviews.stop() }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  console.error('')
  printHelp()
  process.exitCode = 1
})
