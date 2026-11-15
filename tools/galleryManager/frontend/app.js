import { mountLocationPicker } from './mapPicker'
import { reviewLocales, hasCompleteReviewTranslations } from '../../../shared/photo-review.mjs'

const state = {
  photos: [],
  galleries: [],
  taxonomy: {
    version: 1,
    defaultLocale: 'zh-CN',
    locales: ['zh-CN', 'en', 'ja'],
    tags: [],
    countries: [],
  },
  saveTimer: null,
  taxonomySaveTimer: null,
  taxonomyRevision: 0,
  previewVersion: Date.now(),
  loadedContext: null,
  photoRevision: 0,
  savedPhotoRevision: 0,
  savePromise: null,
  taxonomySavePromise: null,
  taxonomyDirty: false,
  switching: false,
  importLocation: null,
  locationPicker: null,
  locationTarget: null,
  aiJobs: [],
  aiResultsSignature: '',
}

const storageKey = 'tabi-gallery-manager:preferences-v3'

const fields = {
  configDirectory: document.querySelector('#configDirectory'),
  configList: document.querySelector('#configList'),
  configCount: document.querySelector('#configCount'),
  newGalleryId: document.querySelector('#newGalleryId'),
  newGalleryTitle: document.querySelector('#newGalleryTitle'),
  manifestPath: document.querySelector('#manifestPath'),
  taxonomyPath: document.querySelector('#taxonomyPath'),
  taxonomyLocales: document.querySelector('#taxonomyLocales'),
  taxonomyDefaultLocale: document.querySelector('#taxonomyDefaultLocale'),
  taxonomyEditor: document.querySelector('#taxonomyEditor'),
  newTagId: document.querySelector('#newTagId'),
  newCountryId: document.querySelector('#newCountryId'),
  galleryId: document.querySelector('#galleryId'),
  galleryTitle: document.querySelector('#galleryTitle'),
  inputPath: document.querySelector('#inputPath'),
  outputPath: document.querySelector('#outputPath'),
  configPath: document.querySelector('#configPath'),
  mode: document.querySelector('#mode'),
  nameFormat: document.querySelector('#nameFormat'),
  size: document.querySelector('#size'),
  quality: document.querySelector('#quality'),
  recursive: document.querySelector('#recursive'),
  overwrite: document.querySelector('#overwrite'),
  status: document.querySelector('#status'),
  log: document.querySelector('#log'),
  photoList: document.querySelector('#photoList'),
  locationDialog: document.querySelector('#locationDialog'),
  locationMap: document.querySelector('#locationMap'),
  locationLatitude: document.querySelector('#locationLatitude'),
  locationLongitude: document.querySelector('#locationLongitude'),
  locationLabel: document.querySelector('#locationLabel'),
  locationCountry: document.querySelector('#locationCountry'),
  aiAutoReview: document.querySelector('#aiAutoReview'),
  aiCommand: document.querySelector('#aiCommand'),
  aiModel: document.querySelector('#aiModel'),
  aiTimeout: document.querySelector('#aiTimeout'),
  aiPrompt: document.querySelector('#aiPrompt'),
  aiStatus: document.querySelector('#aiStatus'),
  aiJobs: document.querySelector('#aiJobs'),
}

const persistedFields = [
  'configDirectory',
  'manifestPath',
  'taxonomyPath',
  'galleryId',
  'galleryTitle',
  'inputPath',
  'outputPath',
  'configPath',
  'mode',
  'nameFormat',
  'size',
  'quality',
  'recursive',
  'overwrite',
]

function readPreferences() {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || '{}')
  } catch {
    return {}
  }
}

function writePreferences() {
  const preferences = {}

  for (const key of persistedFields) {
    const field = fields[key]
    preferences[key] = field.type === 'checkbox' ? field.checked : field.value
  }

  localStorage.setItem(storageKey, JSON.stringify(preferences))
}

function applyPreferences() {
  const preferences = readPreferences()
  if (!preferences.configDirectory && preferences.configPath) {
    preferences.configDirectory = preferences.configPath.replace(/[\\/][^\\/]+$/, '')
  }

  for (const key of persistedFields) {
    if (!(key in preferences)) {
      continue
    }

    const field = fields[key]

    if (field.type === 'checkbox') {
      field.checked = Boolean(preferences[key])
    } else {
      field.value = String(preferences[key])
    }
  }
}

function setStatus(message) {
  fields.status.textContent = message
}

function appendLog(message) {
  fields.log.textContent = `${message}\n${fields.log.textContent}`
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'content-type': 'application/json' },
    ...options,
  })
  const payload = await response.json()

  if (!response.ok) {
    throw new Error(payload.error || 'Request failed')
  }

  return payload
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function normalizeTaxonomyId(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function taxonomyItems(kind) {
  return kind === 'tag' ? state.taxonomy.tags : state.taxonomy.countries
}

function findTaxonomyItem(kind, value) {
  const normalizedValue = String(value || '').trim().toLocaleLowerCase()

  if (!normalizedValue) {
    return null
  }

  return (
    taxonomyItems(kind).find(
      (item) =>
        item.id.toLocaleLowerCase() === normalizedValue ||
        Object.values(item.labels || {}).some(
          (label) => String(label).toLocaleLowerCase() === normalizedValue,
        ) ||
        (item.aliases || []).some(
          (alias) => String(alias).toLocaleLowerCase() === normalizedValue,
        ),
    ) || null
  )
}

function taxonomyLabel(item) {
  return (
    item.labels?.[state.taxonomy.defaultLocale] ||
    item.labels?.[state.taxonomy.locales[0]] ||
    Object.values(item.labels || {}).find(Boolean) ||
    item.id
  )
}

function resolvedTaxonomyId(kind, value) {
  return findTaxonomyItem(kind, value)?.id || String(value || '')
}

function syncCountryTag(photo) {
  const country = findTaxonomyItem('country', photo.location?.country)
  const nonCountryTags = (photo.tags || []).filter(
    (tag) => !findTaxonomyItem('country', tag),
  )

  photo.tags = country
    ? [country.id, ...new Set(nonCountryTags)]
    : [...new Set(nonCountryTags)]
}

function ensureImage(photo) {
  photo.image ||= {}
  photo.tags ||= []
  return photo.image
}

function setNestedValue(photo, key, value) {
  if (key === 'width' || key === 'height') {
    ensureImage(photo)[key] = Number(value || 0)
    return
  }

  if (key.startsWith('image.')) {
    ensureImage(photo)[key.replace('image.', '')] = value
    return
  }

  if (key.startsWith('location.')) {
    photo.location ||= {}
    const locationKey = key.replace('location.', '')
    photo.location[locationKey] =
      locationKey === 'latitude' || locationKey === 'longitude'
        ? (value === '' ? null : Number(value))
        : value
    return
  }

  photo[key] = value
}

function getPreviewSrc(src) {
  if (!src) {
    return ''
  }

  if (/^(https?:|data:|blob:)/i.test(src)) {
    return src
  }

  const params = new URLSearchParams({
    configPath: fields.configPath.value || 'public/data/galleries/default.json',
    src,
    v: String(state.previewVersion),
  })

  return `/api/asset?${params.toString()}`
}

function input(label, key, value, type = 'text') {
  const coordinateAttributes = key === 'location.latitude' ? 'min="-90" max="90" step="any"'
    : key === 'location.longitude' ? 'min="-180" max="180" step="any"' : ''
  return `<label>${label}<input data-field="${key}" type="${type}" ${coordinateAttributes} value="${escapeHtml(String(value))}" /></label>`
}

function textarea(label, key, value) {
  return `<label>${label}<textarea data-field="${key}">${escapeHtml(String(value))}</textarea></label>`
}

function renderTagPicker(photo, photoIndex) {
  const automaticCountry =
    findTaxonomyItem('country', photo.location?.country) ||
    (photo.tags || []).map((tag) => findTaxonomyItem('country', tag)).find(Boolean)
  const selected = new Set()

  for (const value of photo.tags || []) {
    const tag = findTaxonomyItem('tag', value)

    if (tag) {
      selected.add(tag.id)
    } else if (!findTaxonomyItem('country', value)) {
      selected.add(String(value))
    }
  }

  const knownIds = new Set(state.taxonomy.tags.map((tag) => tag.id))
  const unknownTags = [...selected]
    .filter((id) => !knownIds.has(id))
    .map((id) => ({ id, labels: { [state.taxonomy.defaultLocale]: id }, aliases: [] }))
  const items = [...state.taxonomy.tags, ...unknownTags]

  return `
    <fieldset class="tag-picker">
      <legend>Tags</legend>
      <div class="tag-options">
        ${
          automaticCountry
            ? `<label class="automatic-tag" title="Country tags follow the Country field automatically">
                <input type="checkbox" checked disabled />
                ${escapeHtml(taxonomyLabel(automaticCountry))} <small>(country)</small>
              </label>`
            : ''
        }
        ${
          items.length > 0
            ? items
                .map(
                  (item) => `
                    <label title="${escapeHtml(item.id)}">
                      <input
                        data-tag-id="${escapeHtml(item.id)}"
                        data-tag-photo-index="${photoIndex}"
                        type="checkbox"
                        ${selected.has(item.id) ? 'checked' : ''}
                      />
                      ${escapeHtml(taxonomyLabel(item))}
                    </label>
                  `,
                )
                .join('')
            : '<span class="status">Add tags in the vocabulary section first.</span>'
        }
      </div>
    </fieldset>
  `
}

function renderCountryOptions(value) {
  const currentId = resolvedTaxonomyId('country', value)
  const knownIds = new Set(state.taxonomy.countries.map((country) => country.id))
  const items = [...state.taxonomy.countries]

  if (currentId && !knownIds.has(currentId)) {
    items.push({
      id: currentId,
      labels: { [state.taxonomy.defaultLocale]: currentId },
      aliases: [],
    })
  }

  return `
        <option value="">Not set</option>
        ${items
          .map(
            (item) =>
              `<option value="${escapeHtml(item.id)}"${item.id === currentId ? ' selected' : ''}>${escapeHtml(taxonomyLabel(item))} (${escapeHtml(item.id)})</option>`,
          )
          .join('')}
  `
}

function renderCountrySelect(value) {
  return `<label>Country<select data-field="location.country">${renderCountryOptions(value)}</select></label>`
}

function reviewMarkup(photo) {
  const job = state.aiJobs.findLast(item => item.photoId === photo.id)
  const review = photo.aiReview
  const labels = { 'zh-CN': '中文', en: 'English', ja: '日本語' }
  const translations = reviewLocales.filter(locale => review?.comments?.[locale]).map(locale =>
    `<div class="ai-review-translation" lang="${locale}"><h4>${labels[locale]}</h4><p>${escapeHtml(review.comments[locale])}</p></div>`,
  ).join('')
  return `
    ${review ? `<details class="ai-review"><summary>AI review · ${escapeHtml(review.score)} / 100</summary>${translations || `<p>${escapeHtml(review.comment || '')}</p>`}${hasCompleteReviewTranslations(review) ? '' : '<p class="status">Translations are incomplete. Re-review this photo to generate Chinese, English and Japanese.</p>'}<small>${escapeHtml(review.model || 'Codex')} · ${escapeHtml(review.evaluatedAt || '')}</small></details>` : '<p class="status">Not reviewed yet.</p>'}
    ${job && job.status !== 'completed' ? `<p class="status ai-task-state">${escapeHtml(job.status)}${job.error ? ` · ${escapeHtml(job.error)}` : ''}</p>` : ''}
    <button data-review="${escapeHtml(photo.id)}" type="button" ${job && ['queued', 'running'].includes(job.status) ? 'disabled' : ''}>${review ? 'Re-review photo' : 'Review photo'}</button>`
}

function renderPhotos() {
  if (state.photos.length === 0) {
    fields.photoList.innerHTML = '<p class="status">No photos in this gallery.</p>'
    return
  }

  fields.photoList.innerHTML = state.photos
    .map((photo, index) => {
      const image = photo.image || {}
      const location = photo.location || {}

      return `
        <article class="photo-row" data-index="${index}">
          <img src="${escapeHtml(getPreviewSrc(image.src || ''))}" alt="" />
          <div class="photo-fields">
            <div class="compact">
              ${input('ID', 'id', photo.id || '')}
              ${input('Title', 'title', photo.title || '')}
              ${input('Taken at', 'takenAt', photo.takenAt || '')}
            </div>
            ${textarea('Description', 'description', photo.description || '')}
            ${renderTagPicker(photo, index)}
            <div class="compact compact-two">
              ${input('Image src', 'image.src', image.src || '')}
              ${input('Alt', 'image.alt', image.alt || '')}
            </div>
            <div class="compact">
              ${input('Width', 'width', image.width || 0, 'number')}
              ${input('Height', 'height', image.height || 0, 'number')}
              ${input('Location', 'location.label', location.label || '')}
            </div>
            <div class="compact">
              ${input('Latitude', 'location.latitude', location.latitude ?? '', 'number')}
              ${input('Longitude', 'location.longitude', location.longitude ?? '', 'number')}
              ${renderCountrySelect(location.country || '')}
            </div>
            <div class="actions">
              <button data-locate="${index}" type="button">Choose location on map</button>
              <button class="danger" data-remove="${index}">Remove</button>
            </div>
            <div class="photo-ai-review" data-review-photo="${escapeHtml(photo.id)}">${reviewMarkup(photo)}</div>
          </div>
        </article>
      `
    })
    .join('')
}

function renderGalleryOptions() {
  fields.configCount.textContent = String(state.galleries.length)
  if (state.galleries.length === 0) {
    fields.configList.innerHTML = '<li class="status">No gallery configurations. Create one in this directory.</li>'
    return
  }

  fields.configList.innerHTML = state.galleries
    .map(
      (gallery, index) => `<li><button class="config-item" type="button" data-config-index="${index}"
          aria-current="${gallery.configPath === state.loadedContext?.configPath}"
          ${gallery.error || state.switching ? 'disabled' : ''}>
          <strong>${escapeHtml(gallery.title || gallery.name)}</strong>
          <small>${escapeHtml(gallery.name)}${gallery.error ? '' : ` · ${gallery.photoCount} photos`}</small>
          ${gallery.error ? `<small>${escapeHtml(gallery.error)}</small>` : ''}
        </button></li>`,
    )
    .join('')
}

function renderTaxonomyGroup(title, kind, items) {
  return `
    <section class="taxonomy-group">
      <h3>${escapeHtml(title)} <span>${items.length}</span></h3>
      <div class="taxonomy-table-wrap">
        <table class="taxonomy-table">
          <thead>
            <tr>
              <th>ID</th>
              ${state.taxonomy.locales
                .map((locale) => `<th>${escapeHtml(locale)}</th>`)
                .join('')}
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${
              items.length > 0
                ? items
                    .map(
                      (item, index) => `
                        <tr>
                          <td><code>${escapeHtml(item.id)}</code></td>
                          ${state.taxonomy.locales
                            .map(
                              (locale) => `
                                <td>
                                  <input
                                    aria-label="${escapeHtml(`${item.id} ${locale}`)}"
                                    data-taxonomy-index="${index}"
                                    data-taxonomy-kind="${kind}"
                                    data-taxonomy-locale="${escapeHtml(locale)}"
                                    value="${escapeHtml(item.labels?.[locale] || '')}"
                                  />
                                </td>
                              `,
                            )
                            .join('')}
                          <td>
                            <button
                              class="danger compact-button"
                              data-taxonomy-remove="${index}"
                              data-taxonomy-kind="${kind}"
                              type="button"
                            >Remove</button>
                          </td>
                        </tr>
                      `,
                    )
                    .join('')
                : `<tr><td colspan="${state.taxonomy.locales.length + 2}" class="status">No ${escapeHtml(title.toLowerCase())}.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </section>
  `
}

function renderTaxonomy() {
  fields.taxonomyLocales.value = state.taxonomy.locales.join(', ')
  fields.taxonomyDefaultLocale.innerHTML = state.taxonomy.locales
    .map(
      (locale) =>
        `<option value="${escapeHtml(locale)}"${locale === state.taxonomy.defaultLocale ? ' selected' : ''}>${escapeHtml(locale)}</option>`,
    )
    .join('')
  fields.taxonomyEditor.innerHTML = [
    renderTaxonomyGroup('Tags', 'tag', state.taxonomy.tags),
    renderTaxonomyGroup('Countries', 'country', state.taxonomy.countries),
  ].join('')
}

function getExportOptions() {
  return {
    input: fields.inputPath.value,
    output: fields.outputPath.value,
    configPath: fields.configPath.value || 'public/data/galleries/default.json',
    manifestPath: fields.manifestPath.value || 'public/data/galleries/index.json',
    galleryId: fields.galleryId.value,
    galleryTitle: fields.galleryTitle.value,
    taxonomyPath: fields.taxonomyPath.value,
    location: state.importLocation,
    mode: fields.mode.value,
    nameFormat: fields.nameFormat.value || '{index}',
    size: Number(fields.size.value || 1920),
    quality: Number(fields.quality.value || 85),
    recursive: fields.recursive.checked,
    overwrite: fields.overwrite.checked,
  }
}

async function saveTaxonomy({ refreshEditor = false } = {}) {
  if (state.taxonomySavePromise) await state.taxonomySavePromise
  const revision = state.taxonomyRevision
  const job = requestJson('/api/taxonomy', {
    method: 'POST',
    body: JSON.stringify({
      taxonomyPath: fields.taxonomyPath.value,
      manifestPath: fields.manifestPath.value,
      taxonomy: state.taxonomy,
    }),
  })
  state.taxonomySavePromise = job
  let result
  try { result = await job } finally { state.taxonomySavePromise = null }
  fields.taxonomyPath.value = result.taxonomyPath

  if (revision === state.taxonomyRevision) {
    state.taxonomyDirty = false
    state.taxonomy = result.taxonomy

    if (refreshEditor) {
      renderTaxonomy()
    }

    renderPhotos()
    setStatus('Tag and country vocabulary saved.')
  }

  writePreferences()
}

function scheduleTaxonomySave() {
  state.taxonomyRevision += 1
  state.taxonomyDirty = true
  clearTimeout(state.taxonomySaveTimer)
  state.taxonomySaveTimer = setTimeout(() => {
    saveTaxonomy().catch((error) => setStatus(error.message))
  }, 500)
}

function updateControls() {
  for (const id of ['exportButton', 'loadConfigButton', 'saveConfigButton', 'addPhotoButton', 'pickImportLocationButton', 'reviewMissingButton', 'reviewAllButton', 'retryAiButton', 'cancelAiButton']) {
    document.getElementById(id).disabled = state.switching || !state.loadedContext
  }
  for (const field of [fields.configDirectory, fields.newGalleryId, fields.newGalleryTitle]) {
    field.disabled = state.switching
  }
  for (const id of ['createGalleryButton', 'loadManifestButton', 'saveTaxonomyButton']) {
    document.getElementById(id).disabled = state.switching
  }
  fields.galleryTitle.disabled = state.switching || !state.loadedContext
  fields.photoList.inert = state.switching
  fields.taxonomyEditor.inert = state.switching
  fields.configList.setAttribute('aria-busy', String(state.switching))
  renderGalleryOptions()
}

async function flushPendingChanges() {
  clearTimeout(state.saveTimer)
  clearTimeout(state.taxonomySaveTimer)
  if (state.taxonomySavePromise) await state.taxonomySavePromise
  if (state.taxonomyDirty) await saveTaxonomy()
  if (state.savePromise) await state.savePromise
  if (state.photoRevision !== state.savedPhotoRevision) await saveConfig()
}

async function switchGalleryContext(action) {
  if (state.switching) return
  state.switching = true
  updateControls()
  try {
    await flushPendingChanges()
    await action()
  } finally {
    state.switching = false
    updateControls()
  }
}

function applyLoadedGallery(result, outputPath = '') {
  if (state.loadedContext?.configPath !== result.configPath) {
    state.importLocation = null
    renderImportLocation()
  }
  state.loadedContext = {
    configPath: result.configPath,
    galleryId: result.gallery.id,
    manifestPath: fields.manifestPath.value,
    taxonomyPath: fields.taxonomyPath.value,
  }
  fields.configPath.value = result.configPath
  fields.galleryId.value = result.gallery.id
  fields.galleryTitle.value = result.gallery.title
  if (outputPath) fields.outputPath.value = outputPath
  state.photos = result.gallery.photos
  state.aiJobs = []
  state.aiResultsSignature = ''
  state.photoRevision = 0
  state.savedPhotoRevision = 0
  state.previewVersion = Date.now()
  renderPhotos()
  renderGalleryOptions()
  writePreferences()
}

async function loadManifest(preferredPath = '') {
  const directory = fields.configDirectory.value || 'public/data/galleries'
  const result = await requestJson(`/api/configs?directory=${encodeURIComponent(directory)}`)
  const selectedPath = preferredPath || state.loadedContext?.configPath || fields.configPath.value
  const selected = result.configs.find((gallery) => !gallery.error && gallery.configPath === selectedPath) ||
    result.configs.find((gallery) => !gallery.error)
  const taxonomy = await requestJson(`/api/taxonomy?path=${encodeURIComponent(result.taxonomyPath)}`)
  const config = selected
    ? await requestJson(`/api/config?path=${encodeURIComponent(selected.configPath)}`) : null
  fields.configDirectory.value = result.directory
  fields.manifestPath.value = result.manifestPath
  fields.taxonomyPath.value = result.taxonomyPath
  state.galleries = result.configs
  state.taxonomy = taxonomy.taxonomy
  state.taxonomyRevision += 1
  state.taxonomyDirty = false
  renderTaxonomy()
  if (config) {
    applyLoadedGallery(config, selected.outputPath)
  } else {
    state.loadedContext = null
    state.photos = []
    state.photoRevision = state.savedPhotoRevision = 0
    state.importLocation = null
    fields.configPath.value = fields.galleryId.value = fields.galleryTitle.value = ''
    renderPhotos()
    renderImportLocation()
  }
  renderGalleryOptions()
  setStatus(`Loaded ${state.galleries.length} gallery configuration(s).`)
  writePreferences()
}

async function createGallery() {
  const result = await requestJson('/api/gallery', {
    method: 'POST',
    body: JSON.stringify({
      directory: fields.configDirectory.value,
      id: fields.newGalleryId.value,
      title: fields.newGalleryTitle.value,
    }),
  })
  await loadManifest(result.configPath)
  fields.newGalleryId.value = ''
  fields.newGalleryTitle.value = ''
  setStatus(`Created gallery: ${result.gallery.title}.`)
}

async function saveConfig() {
  clearTimeout(state.saveTimer)
  if (state.savePromise) await state.savePromise
  const context = state.loadedContext
  const configPath = context?.configPath

  if (!configPath) {
    setStatus('Set a config file path before saving.')
    return
  }

  state.photos.forEach(syncCountryTag)
  const revision = state.photoRevision
  const job = requestJson('/api/config', {
    method: 'POST',
    body: JSON.stringify({
      configPath,
      manifestPath: context.manifestPath,
      taxonomyPath: context.taxonomyPath,
      galleryId: context.galleryId,
      galleryTitle: fields.galleryTitle.value,
      photos: state.photos,
    }),
  })
  state.savePromise = job
  let result
  try { result = await job } finally { state.savePromise = null }
  if (state.loadedContext === context) {
    state.savedPhotoRevision = revision
    if (revision === state.photoRevision) state.photos = result.gallery.photos
    const gallery = state.galleries.find((item) => item.configPath === configPath)
    if (gallery) {
      gallery.title = result.gallery.title
      gallery.photoCount = result.gallery.photos.length
    }
    renderGalleryOptions()
  }
  writePreferences()
  setStatus('Gallery config saved.')
}

function scheduleSave() {
  state.photoRevision += 1
  clearTimeout(state.saveTimer)
  state.saveTimer = setTimeout(() => {
    saveConfig().catch((error) => setStatus(error.message))
  }, 500)
}

async function loadConfig() {
  const configPath = state.loadedContext?.configPath
  if (!configPath) return
  const result = await requestJson(`/api/config?path=${encodeURIComponent(configPath)}`)
  applyLoadedGallery(result)
  setStatus(`Loaded ${state.photos.length} photo(s).`)
}

async function exportImages() {
  if (!state.loadedContext) throw new Error('Select or create a gallery configuration first.')
  if (state.switching) return
  if (fields.mode.value === 'replace') {
    const confirmed = window.confirm(
      'Replace mode removes all current photo records from this gallery config. Continue?',
    )

    if (!confirmed) {
      return
    }
  }

  state.switching = true
  updateControls()
  try {
    await flushPendingChanges()
    await saveAiSettings(true)
    setStatus('Importing...')
    const result = await requestJson('/api/export', {
      method: 'POST',
      body: JSON.stringify(getExportOptions()),
    })
    await loadManifest(result.configPath)
    writePreferences()
    setStatus(
      `Done. Added: ${result.summary.added}, skipped: ${result.summary.skipped}, failed: ${result.summary.failed}, total: ${result.summary.total}.`,
    )
    appendLog(
      result.operations
        .map(
          (item) =>
            `${item.status}: ${item.sourcePath}${item.outputPath ? ` -> ${item.outputPath}` : ''}${item.reason ? ` (${item.reason})` : ''}`,
        )
        .join('\n'),
    )
    if (result.reviewQueue?.error) appendLog(`Photos imported, but AI tasks could not be queued: ${result.reviewQueue.error}`)
  } finally {
    state.switching = false
    updateControls()
  }
  await refreshAiStatus()
}

async function loadAiSettings() {
  const { settings } = await requestJson('/api/ai/settings')
  fields.aiAutoReview.checked = settings.autoReview
  fields.aiCommand.value = settings.command
  fields.aiModel.value = settings.model
  fields.aiTimeout.value = settings.timeoutSeconds
  fields.aiPrompt.value = settings.prompt
  fields.aiStatus.textContent = 'AI settings loaded. New imports follow the automatic review setting.'
}

async function saveAiSettings(quiet = false) {
  await requestJson('/api/ai/settings', {
    method: 'POST', body: JSON.stringify({
      autoReview: fields.aiAutoReview.checked, command: fields.aiCommand.value,
      model: fields.aiModel.value, timeoutSeconds: Number(fields.aiTimeout.value), prompt: fields.aiPrompt.value,
    }),
  })
  if (!quiet) fields.aiStatus.textContent = 'AI settings saved locally.'
}

async function refreshAiStatus() {
  const context = state.loadedContext
  if (!context || state.switching) return
  const result = await requestJson(`/api/ai/status?configPath=${encodeURIComponent(context.configPath)}`)
  if (state.loadedContext !== context) return
  state.aiJobs = result.jobs
  const counts = Object.fromEntries(['queued', 'running', 'completed', 'failed'].map(status => [status, result.jobs.filter(job => job.status === status).length]))
  const summary = `${counts.running} running · ${counts.queued} queued · ${counts.completed} completed · ${counts.failed} failed`
  fields.aiJobs.innerHTML = `<p class="status">${escapeHtml(summary)}</p>${result.error ? `<p class="ai-error">${escapeHtml(result.error)}</p>` : ''}` +
    result.jobs.filter(job => ['running', 'queued', 'failed'].includes(job.status)).slice(-12).reverse().map(job =>
      `<p class="ai-job"><strong>${escapeHtml(job.title)}</strong> · ${escapeHtml(job.status)}${job.error ? `<br /><small>${escapeHtml(job.error)}</small>` : ''}</p>`,
    ).join('')
  const signature = `${context.configPath}:${result.jobs.filter(job => job.status === 'completed').map(job => job.id).join(',')}`
  if (signature !== state.aiResultsSignature) {
    const latest = await requestJson(`/api/config?path=${encodeURIComponent(context.configPath)}`)
    if (state.loadedContext !== context) return
    const byId = new Map(latest.gallery.photos.map(photo => [photo.id, photo]))
    for (const photo of state.photos) {
      const saved = byId.get(photo.id)
      if (saved?.image.src === photo.image.src && saved?.sourceHash === photo.sourceHash) photo.aiReview = saved?.aiReview
    }
    state.aiResultsSignature = signature
  }
  for (const element of fields.photoList.querySelectorAll('[data-review-photo]')) {
    const photo = state.photos.find(item => item.id === element.dataset.reviewPhoto)
    if (!photo) continue
    const markup = reviewMarkup(photo)
    if (element.dataset.markup !== markup) {
      const open = element.querySelector('details')?.open
      element.innerHTML = markup
      if (open && element.querySelector('details')) element.querySelector('details').open = true
      element.dataset.markup = markup
    }
  }
}

async function queueReviews({ photoIds, force = false } = {}) {
  if (!state.loadedContext || state.switching) throw new Error('Select a gallery first.')
  const context = state.loadedContext
  await flushPendingChanges()
  await saveAiSettings(true)
  if (state.loadedContext !== context) throw new Error('Gallery changed; start the review from the selected gallery.')
  const result = await requestJson('/api/ai/review', {
    method: 'POST', body: JSON.stringify({ configPath: context.configPath, photoIds, force }),
  })
  fields.aiStatus.textContent = `Queued ${result.added} photo(s); skipped ${result.skipped}.`
  await refreshAiStatus()
}

function aiAction(action) {
  return async event => {
    const button = event.currentTarget
    button.disabled = true
    try { await action() } catch (error) { fields.aiStatus.textContent = error.message }
    finally { button.disabled = false; updateControls() }
  }
}

document.querySelector('#saveAiButton').addEventListener('click', aiAction(() => saveAiSettings()))
document.querySelector('#checkAiButton').addEventListener('click', aiAction(async () => {
  await saveAiSettings(true)
  const result = await requestJson('/api/ai/check', { method: 'POST' })
  fields.aiStatus.textContent = `${result.version} · ${result.login}${result.executable ? ` · ${result.executable}` : ''}`
}))
document.querySelector('#reviewMissingButton').addEventListener('click', aiAction(() => queueReviews()))
document.querySelector('#reviewAllButton').addEventListener('click', aiAction(() => queueReviews({ force: true })))
for (const [id, route] of [['retryAiButton', 'retry'], ['cancelAiButton', 'cancel']]) {
  document.querySelector(`#${id}`).addEventListener('click', aiAction(async () => {
    if (!state.loadedContext) throw new Error('Select a gallery first.')
    await requestJson(`/api/ai/${route}`, { method: 'POST', body: JSON.stringify({ configPath: state.loadedContext.configPath }) })
    await refreshAiStatus()
  }))
}

async function pickPath(button) {
  const target = fields[button.dataset.pick]
  const result = await requestJson('/api/pick', {
    method: 'POST',
    body: JSON.stringify({
      kind: button.dataset.kind,
      save: button.dataset.save === 'true',
      defaultPath: target.value,
      title: `Select ${button.dataset.pick}`,
    }),
  })

  if (result.path) {
    target.value = result.path
    if (target === fields.configDirectory) {
      await switchGalleryContext(() => loadManifest())
    }
    writePreferences()
  }
}

function renderImportLocation() {
  const location = state.importLocation
  document.querySelector('#importLocationSummary').textContent = location
    ? `${location.label} · ${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}`
    : 'No default location.'
  document.querySelector('#clearImportLocationButton').hidden = !location
}

function readPickerCoordinates() {
  const latitude = fields.locationLatitude.value === '' ? NaN : Number(fields.locationLatitude.value)
  const longitude = fields.locationLongitude.value === '' ? NaN : Number(fields.locationLongitude.value)
  return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
    ? { latitude, longitude } : undefined
}

function updateLocationPicker() {
  const value = readPickerCoordinates()
  document.querySelector('#applyLocationButton').disabled = !value
  state.locationPicker?.update({ value, label: fields.locationLabel.value.trim() || 'Photo location' })
}

function openLocationPicker(target) {
  if (!state.loadedContext || state.switching) return
  const location = target === 'import' ? state.importLocation : state.photos[target]?.location
  state.locationTarget = target
  fields.locationLabel.value = location?.label || ''
  fields.locationLatitude.value = location?.latitude ?? ''
  fields.locationLongitude.value = location?.longitude ?? ''
  fields.locationCountry.innerHTML = renderCountryOptions(location?.country || '')
  fields.locationDialog.showModal()
  state.locationPicker = mountLocationPicker(fields.locationMap, {
    value: readPickerCoordinates(),
    label: fields.locationLabel.value.trim() || 'Photo location',
    onChange(position) {
      fields.locationLatitude.value = String(Number(position.latitude.toFixed(7)))
      fields.locationLongitude.value = String(Number(position.longitude.toFixed(7)))
      updateLocationPicker()
    },
  })
  updateLocationPicker()
}

fields.locationDialog.addEventListener('close', () => {
  state.locationPicker?.destroy()
  state.locationPicker = null
  state.locationTarget = null
})
for (const field of [fields.locationLatitude, fields.locationLongitude, fields.locationLabel]) {
  field.addEventListener('input', updateLocationPicker)
}
for (const id of ['closeLocationButton', 'cancelLocationButton']) {
  document.getElementById(id).addEventListener('click', () => fields.locationDialog.close())
}
document.querySelector('#locationForm').addEventListener('submit', (event) => {
  event.preventDefault()
  const coordinates = readPickerCoordinates()
  if (!coordinates) return
  const location = {
    ...coordinates,
    label: fields.locationLabel.value.trim() || `${coordinates.latitude.toFixed(6)}, ${coordinates.longitude.toFixed(6)}`,
    country: fields.locationCountry.value || undefined,
  }
  if (state.locationTarget === 'import') {
    state.importLocation = location
    renderImportLocation()
  } else {
    const photo = state.photos[state.locationTarget]
    if (!photo) return
    photo.location = { ...photo.location, ...location }
    syncCountryTag(photo)
    renderPhotos()
    scheduleSave()
  }
  fields.locationDialog.close()
})
document.querySelector('#pickImportLocationButton').addEventListener('click', () => openLocationPicker('import'))
document.querySelector('#clearImportLocationButton').addEventListener('click', () => {
  state.importLocation = null
  renderImportLocation()
})

function addTaxonomyItem(kind) {
  const inputField = kind === 'tag' ? fields.newTagId : fields.newCountryId
  const id = normalizeTaxonomyId(inputField.value)

  if (!id) {
    setStatus('Enter an ID using letters, numbers, dashes, or underscores.')
    return
  }

  const items = taxonomyItems(kind)

  if (items.some((item) => item.id === id)) {
    setStatus(`${kind === 'tag' ? 'Tag' : 'Country'} already exists: ${id}`)
    return
  }

  items.push({ id, labels: {}, aliases: [] })
  inputField.value = ''
  renderTaxonomy()
  renderPhotos()
  scheduleTaxonomySave()
}

for (const key of persistedFields) {
  const field = fields[key]
  field.addEventListener('input', writePreferences)
  field.addEventListener('change', writePreferences)
}

document.querySelector('#exportButton').addEventListener('click', () => {
  switchGalleryContext(exportImages).catch((error) => setStatus(error.message))
})

document.querySelector('#loadManifestButton').addEventListener('click', () => {
  switchGalleryContext(() => loadManifest()).catch((error) => setStatus(error.message))
})

document.querySelector('#createGalleryForm').addEventListener('submit', (event) => {
  event.preventDefault()
  switchGalleryContext(createGallery).catch((error) => setStatus(error.message))
})

document.querySelector('#loadConfigButton').addEventListener('click', () => {
  switchGalleryContext(loadConfig).catch((error) => setStatus(error.message))
})

document.querySelector('#saveConfigButton').addEventListener('click', () => {
  saveConfig().catch((error) => setStatus(error.message))
})

document.querySelector('#saveTaxonomyButton').addEventListener('click', () => {
  clearTimeout(state.taxonomySaveTimer)
  saveTaxonomy({ refreshEditor: true }).catch((error) => setStatus(error.message))
})

document.querySelector('#addTagButton').addEventListener('click', () => {
  addTaxonomyItem('tag')
})

document.querySelector('#addCountryButton').addEventListener('click', () => {
  addTaxonomyItem('country')
})

document.querySelector('#addPhotoButton').addEventListener('click', () => {
  if (!state.loadedContext || state.switching) return
  const id = `${fields.galleryId.value || 'gallery'}-${Date.now().toString(36)}`
  state.photos.push({
    id,
    title: 'New photo',
    description: '',
    tags: [],
    image: { src: '', width: 0, height: 0, alt: 'New photo' },
  })
  renderPhotos()
  scheduleSave()
})

fields.configList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-config-index]')
  if (!button || button.disabled) return
  const gallery = state.galleries[Number(button.dataset.configIndex)]
  if (!gallery || gallery.configPath === state.loadedContext?.configPath) return
  switchGalleryContext(async () => {
    const result = await requestJson(`/api/config?path=${encodeURIComponent(gallery.configPath)}`)
    applyLoadedGallery(result, gallery.outputPath)
    setStatus(`Loaded ${state.photos.length} photo(s).`)
  }).catch((error) => setStatus(error.message))
})

fields.configDirectory.addEventListener('change', () => {
  switchGalleryContext(() => loadManifest()).catch((error) => setStatus(error.message))
})
fields.galleryTitle.addEventListener('input', scheduleSave)

fields.taxonomyLocales.addEventListener('change', () => {
  const previousLocales = state.taxonomy.locales
  const locales = [
    ...new Set(
      fields.taxonomyLocales.value
        .split(',')
        .map((locale) => locale.trim())
        .filter(Boolean),
    ),
  ]

  if (locales.length === 0) {
    setStatus('At least one locale is required.')
    renderTaxonomy()
    return
  }

  const removedLocales = previousLocales.filter((locale) => !locales.includes(locale))

  for (const item of [...state.taxonomy.tags, ...state.taxonomy.countries]) {
    for (const locale of removedLocales) {
      delete item.labels?.[locale]
    }
  }

  state.taxonomy.locales = locales

  if (!locales.includes(state.taxonomy.defaultLocale)) {
    state.taxonomy.defaultLocale = locales[0]
  }

  renderTaxonomy()
  renderPhotos()
  scheduleTaxonomySave()
})

fields.taxonomyDefaultLocale.addEventListener('change', () => {
  state.taxonomy.defaultLocale = fields.taxonomyDefaultLocale.value
  renderTaxonomy()
  renderPhotos()
  scheduleTaxonomySave()
})

fields.taxonomyEditor.addEventListener('input', (event) => {
  const input = event.target.closest('[data-taxonomy-locale]')

  if (!input) {
    return
  }

  const items = taxonomyItems(input.dataset.taxonomyKind)
  const item = items[Number(input.dataset.taxonomyIndex)]

  if (!item) {
    return
  }

  item.labels ||= {}
  item.labels[input.dataset.taxonomyLocale] = input.value
  scheduleTaxonomySave()
})

fields.taxonomyEditor.addEventListener('change', (event) => {
  if (event.target.closest('[data-taxonomy-locale]')) {
    renderPhotos()
  }
})

fields.taxonomyEditor.addEventListener('click', (event) => {
  const button = event.target.closest('[data-taxonomy-remove]')

  if (!button) {
    return
  }

  const kind = button.dataset.taxonomyKind
  const item = taxonomyItems(kind)[Number(button.dataset.taxonomyRemove)]

  if (!item) {
    return
  }

  const isUsed = state.photos.some((photo) =>
    kind === 'tag'
      ? (photo.tags || []).some((tag) => resolvedTaxonomyId('tag', tag) === item.id)
      : resolvedTaxonomyId('country', photo.location?.country) === item.id,
  )

  if (isUsed) {
    setStatus(`Cannot remove ${item.id}; it is used by the current gallery.`)
    return
  }

  taxonomyItems(kind).splice(Number(button.dataset.taxonomyRemove), 1)
  renderTaxonomy()
  renderPhotos()
  scheduleTaxonomySave()
})

document.querySelectorAll('[data-pick]').forEach((button) => {
  button.addEventListener('click', () => {
    pickPath(button).catch((error) => setStatus(error.message))
  })
})

fields.photoList.addEventListener('input', (event) => {
  const field = event.target.dataset.field
  const row = event.target.closest('.photo-row')

  if (!field || !row) {
    return
  }

  const photo = state.photos[Number(row.dataset.index)]
  setNestedValue(photo, field, event.target.value)

  if (field === 'location.country') {
    syncCountryTag(photo)
    renderPhotos()
  }

  scheduleSave()
})

fields.photoList.addEventListener('change', (event) => {
  const checkbox = event.target.closest('[data-tag-id]')

  if (!checkbox) {
    return
  }

  const photo = state.photos[Number(checkbox.dataset.tagPhotoIndex)]
  const selected = new Set()

  for (const value of photo.tags || []) {
    const tag = findTaxonomyItem('tag', value)

    if (tag) {
      selected.add(tag.id)
    } else if (!findTaxonomyItem('country', value)) {
      selected.add(String(value))
    }
  }

  if (checkbox.checked) {
    selected.add(checkbox.dataset.tagId)
  } else {
    selected.delete(checkbox.dataset.tagId)
  }

  photo.tags = [...selected]
  syncCountryTag(photo)
  renderPhotos()
  scheduleSave()
})

fields.photoList.addEventListener('click', (event) => {
  const reviewButton = event.target.closest('[data-review]')
  if (reviewButton && !reviewButton.disabled) {
    reviewButton.disabled = true
    queueReviews({ photoIds: [reviewButton.dataset.review], force: true })
      .catch(error => { fields.aiStatus.textContent = error.message; reviewButton.disabled = false })
    return
  }
  const locationButton = event.target.closest('[data-locate]')
  if (locationButton) {
    openLocationPicker(Number(locationButton.dataset.locate))
    return
  }
  const button = event.target.closest('[data-remove]')

  if (!button) {
    return
  }

  state.photos.splice(Number(button.dataset.remove), 1)
  renderPhotos()
  scheduleSave()
})

applyPreferences()
renderTaxonomy()
renderPhotos()
renderImportLocation()
switchGalleryContext(() => loadManifest()).catch((error) => setStatus(error.message))
loadAiSettings().catch(error => { fields.aiStatus.textContent = error.message })
async function pollAi() {
  try { await refreshAiStatus() } catch (error) { fields.aiStatus.textContent = error.message }
  setTimeout(pollAi, 2000)
}
pollAi()
