import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { readGalleryConfig } from '../../image-tool-core.mjs'

export async function listGalleryConfigs(directoryPath) {
  const directory = path.resolve(directoryPath)
  if (!(await stat(directory)).isDirectory()) {
    throw new Error(`Config directory is not a directory: ${directory}`)
  }
  const entries = await readdir(directory, { withFileTypes: true })
  const configs = []
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
    if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== '.json') continue
    const configPath = path.join(directory, entry.name)
    try {
      const value = JSON.parse(await readFile(configPath, 'utf8'))
      // Manifests and vocabularies can live alongside gallery configs.
      if (!Array.isArray(value?.photos)) continue
      const gallery = await readGalleryConfig(configPath)
      configs.push({
        name: entry.name, configPath, id: gallery.id, title: gallery.title,
        photoCount: gallery.photos.length,
      })
    } catch (error) {
      configs.push({ name: entry.name, configPath, error: error.message })
    }
  }
  return { directory, configs }
}
