#!/usr/bin/env node

import process from 'node:process'
import { convertImages, defaultImageOptions } from './image-tool-core.mjs'

function printHelp() {
  console.log(`Usage:
  npm run tools:images -- --input <dir> --output <dir> [options]

Options:
  -i, --input <dir>       Source image directory. Required.
  -o, --output <dir>      Export directory. Required.
  -c, --config <file>     Photos config output. Default: src/content/photos.ts.
  -s, --size <px>         Max width or height. Default: ${defaultImageOptions.size}.
  -q, --quality <1-100>   JPEG quality. Default: ${defaultImageOptions.quality}.
  --name-format <format>  Output filename format. Default: {index}.
  --recursive             Scan subdirectories. Default.
  --no-recursive          Only scan the top-level input directory.
  --overwrite             Replace existing exported files.
  --no-config             Do not write a photos config file.
  --dry-run               Show what would be written without writing files.
  -h, --help              Show this help.

Examples:
  npm run tools:images -- --input ./photos/raw --output ./public/assets/photos
  npm run tools:images -- -i D:\\Photos\\raw -o D:\\Photos\\export --config ./src/content/photos.ts
  npm run tools:images -- --input ./raw --output ./public/assets/photos --name-format "{name}"
  npm run tools:images -- --input ./raw --output ./public/assets/photos --name-format "{dir}/{index}-{name}"

Name format tokens:
  {index}                 1-based sequence number padded to 5 digits.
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
      case '--dry-run':
        options.dryRun = true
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
      console.warn(`  ${operation.reason}: ${operation.outputPath}`)
      continue
    }

    const label = operation.status === 'exists' ? 'SKIP exists' : options.dryRun ? 'PLAN' : 'OK'
    console.log(`${label} ${operation.sourcePath} -> ${operation.outputPath}`)
  }

  console.log('')
  console.log(
    `Done. Found: ${result.summary.found}, written: ${result.summary.written}, skipped: ${result.summary.skipped}, failed: ${result.summary.failed}.`,
  )

  if (result.summary.failed > 0) {
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  console.error('')
  printHelp()
  process.exitCode = 1
})
