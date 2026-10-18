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
}

const storageKey = 'tabi-gallery-manager:preferences-v3'

const fields = {
  manifestPath: document.querySelector('#manifestPath'),
  taxonomyPath: document.querySelector('#taxonomyPath'),
  taxonomyLocales: document.querySelector('#taxonomyLocales'),
  taxonomyDefaultLocale: document.querySelector('#taxonomyDefaultLocale'),
  taxonomyEditor: document.querySelector('#taxonomyEditor'),
  newTagId: document.querySelector('#newTagId'),
  newCountryId: document.querySelector('#newCountryId'),
  gallerySelect: document.querySelector('#gallerySelect'),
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
}

const persistedFields = [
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
        ? Number(value || 0)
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
  return `<label>${label}<input data-field="${key}" type="${type}" value="${escapeHtml(String(value))}" /></label>`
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

function renderCountrySelect(value) {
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
    <label>
      Country
      <select data-field="location.country">
        <option value="">Not set</option>
        ${items
          .map(
            (item) =>
              `<option value="${escapeHtml(item.id)}"${item.id === currentId ? ' selected' : ''}>${escapeHtml(taxonomyLabel(item))} (${escapeHtml(item.id)})</option>`,
          )
          .join('')}
      </select>
    </label>
  `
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
              ${input('Latitude', 'location.latitude', location.latitude || '', 'number')}
              ${input('Longitude', 'location.longitude', location.longitude || '', 'number')}
              ${renderCountrySelect(location.country || '')}
            </div>
            <div class="actions">
              <button class="danger" data-remove="${index}">Remove</button>
            </div>
          </div>
        </article>
      `
    })
    .join('')
}

function renderGalleryOptions(selectedId = '') {
  if (state.galleries.length === 0) {
    fields.gallerySelect.innerHTML = '<option value="">No galleries</option>'
    return
  }

  fields.gallerySelect.innerHTML = state.galleries
    .map(
      (gallery) =>
        `<option value="${escapeHtml(gallery.id)}"${gallery.id === selectedId ? ' selected' : ''}>${escapeHtml(gallery.title)} (${escapeHtml(gallery.id)})</option>`,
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

function applyGallerySelection(gallery) {
  if (!gallery) {
    return
  }

  fields.galleryId.value = gallery.id
  fields.galleryTitle.value = gallery.title
  fields.configPath.value = gallery.configPath

  if (gallery.outputPath) {
    fields.outputPath.value = gallery.outputPath
  }

  fields.gallerySelect.value = gallery.id
  writePreferences()
}

function getExportOptions() {
  return {
    input: fields.inputPath.value,
    output: fields.outputPath.value,
    configPath: fields.configPath.value || 'public/data/galleries/default.json',
    manifestPath: fields.manifestPath.value || 'public/data/galleries/index.json',
    galleryId: fields.galleryId.value,
    galleryTitle: fields.galleryTitle.value,
    mode: fields.mode.value,
    nameFormat: fields.nameFormat.value || '{index}',
    size: Number(fields.size.value || 1920),
    quality: Number(fields.quality.value || 85),
    recursive: fields.recursive.checked,
    overwrite: fields.overwrite.checked,
  }
}

async function loadTaxonomy() {
  const taxonomyPath = fields.taxonomyPath.value || 'public/data/gallery-taxonomy.json'
  const result = await requestJson(`/api/taxonomy?path=${encodeURIComponent(taxonomyPath)}`)
  fields.taxonomyPath.value = result.taxonomyPath
  state.taxonomy = result.taxonomy
  state.taxonomyRevision += 1
  renderTaxonomy()
  renderPhotos()
  writePreferences()
}

async function saveTaxonomy({ refreshEditor = false } = {}) {
  const revision = state.taxonomyRevision
  const result = await requestJson('/api/taxonomy', {
    method: 'POST',
    body: JSON.stringify({
      taxonomyPath: fields.taxonomyPath.value,
      manifestPath: fields.manifestPath.value,
      taxonomy: state.taxonomy,
    }),
  })
  fields.taxonomyPath.value = result.taxonomyPath

  if (revision === state.taxonomyRevision) {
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
  clearTimeout(state.taxonomySaveTimer)
  state.taxonomySaveTimer = setTimeout(() => {
    saveTaxonomy().catch((error) => setStatus(error.message))
  }, 500)
}

async function loadManifest() {
  const manifestPath = fields.manifestPath.value || 'public/data/galleries/index.json'
  const result = await requestJson(`/api/manifest?path=${encodeURIComponent(manifestPath)}`)
  fields.manifestPath.value = result.manifestPath
  fields.taxonomyPath.value = result.taxonomyPath
  state.galleries = result.galleries
  await loadTaxonomy()
  const selected =
    state.galleries.find((gallery) => gallery.id === fields.galleryId.value) ||
    state.galleries[0]
  renderGalleryOptions(selected?.id)

  if (selected) {
    applyGallerySelection(selected)
    await loadConfig()
  }

  setStatus(`Loaded ${state.galleries.length} gallery configuration(s).`)
  writePreferences()
  return selected
}

async function createGallery() {
  const result = await requestJson('/api/gallery', {
    method: 'POST',
    body: JSON.stringify({
      manifestPath: fields.manifestPath.value,
      id: fields.galleryId.value,
      title: fields.galleryTitle.value,
    }),
  })
  fields.manifestPath.value = result.manifestPath
  fields.configPath.value = result.configPath
  fields.outputPath.value = result.outputPath
  state.galleries = result.galleries
  state.photos = []
  renderGalleryOptions(result.gallery.id)
  applyGallerySelection({
    ...result.gallery,
    configPath: result.configPath,
    outputPath: result.outputPath,
  })
  renderPhotos()
  setStatus(`Created gallery: ${result.gallery.title}.`)
}

async function saveConfig() {
  const configPath = fields.configPath.value

  if (!configPath) {
    setStatus('Set a config file path before saving.')
    return
  }

  state.photos.forEach(syncCountryTag)

  const result = await requestJson('/api/config', {
    method: 'POST',
    body: JSON.stringify({
      configPath,
      manifestPath: fields.manifestPath.value,
      taxonomyPath: fields.taxonomyPath.value,
      galleryId: fields.galleryId.value,
      galleryTitle: fields.galleryTitle.value,
      photos: state.photos,
    }),
  })
  fields.galleryId.value = result.gallery.id
  fields.galleryTitle.value = result.gallery.title
  state.photos = result.gallery.photos
  writePreferences()
  setStatus('Gallery config saved.')
}

function scheduleSave() {
  clearTimeout(state.saveTimer)
  state.saveTimer = setTimeout(() => {
    saveConfig().catch((error) => setStatus(error.message))
  }, 500)
}

async function loadConfig() {
  const configPath = fields.configPath.value || 'public/data/galleries/default.json'
  const result = await requestJson(`/api/config?path=${encodeURIComponent(configPath)}`)
  fields.configPath.value = result.configPath
  fields.galleryId.value = result.gallery.id
  fields.galleryTitle.value = result.gallery.title
  fields.gallerySelect.value = result.gallery.id
  state.photos = result.gallery.photos
  state.previewVersion = Date.now()
  renderPhotos()
  writePreferences()
  setStatus(`Loaded ${state.photos.length} photo(s).`)
}

async function exportImages() {
  if (fields.mode.value === 'replace') {
    const confirmed = window.confirm(
      'Replace mode removes all current photo records from this gallery config. Continue?',
    )

    if (!confirmed) {
      return
    }
  }

  setStatus('Importing...')
  const result = await requestJson('/api/export', {
    method: 'POST',
    body: JSON.stringify(getExportOptions()),
  })
  state.photos = result.gallery.photos
  fields.configPath.value = result.configPath
  fields.manifestPath.value = result.manifestPath
  fields.galleryId.value = result.gallery.id
  fields.galleryTitle.value = result.gallery.title
  state.previewVersion = Date.now()
  renderPhotos()
  await loadManifest()
  fields.gallerySelect.value = result.gallery.id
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
    writePreferences()
  }
}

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
  exportImages().catch((error) => setStatus(error.message))
})

document.querySelector('#loadManifestButton').addEventListener('click', () => {
  loadManifest().catch((error) => setStatus(error.message))
})

document.querySelector('#createGalleryButton').addEventListener('click', () => {
  createGallery().catch((error) => setStatus(error.message))
})

document.querySelector('#loadConfigButton').addEventListener('click', () => {
  loadConfig().catch((error) => setStatus(error.message))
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

fields.gallerySelect.addEventListener('change', () => {
  const gallery = state.galleries.find((item) => item.id === fields.gallerySelect.value)
  applyGallerySelection(gallery)
  loadConfig().catch((error) => setStatus(error.message))
})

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
loadManifest().catch((error) => setStatus(error.message))
