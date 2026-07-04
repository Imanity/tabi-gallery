const state = {
  photos: [],
  saveTimer: null,
  previewVersion: Date.now(),
}

const storageKey = 'tabi-gallery-manager:preferences'

const fields = {
  inputPath: document.querySelector('#inputPath'),
  outputPath: document.querySelector('#outputPath'),
  configPath: document.querySelector('#configPath'),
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
  'inputPath',
  'outputPath',
  'configPath',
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

function ensureImage(photo) {
  photo.image ||= {}
  photo.tags ||= []
  return photo.image
}

function setNestedValue(photo, key, value) {
  if (key === 'tags') {
    photo.tags = value
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
    return
  }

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
    configPath: fields.configPath.value || 'src/content/photos.ts',
    src,
    v: String(state.previewVersion),
  })

  return `/api/asset?${params.toString()}`
}

function renderPhotos() {
  if (state.photos.length === 0) {
    fields.photoList.innerHTML = '<p class="status">No photos loaded.</p>'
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
            <div class="compact">
              ${input('Tags', 'tags', (photo.tags || []).join(', '))}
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
              ${input('Country', 'location.country', location.country || '')}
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

function input(label, key, value, type = 'text') {
  return `<label>${label}<input data-field="${key}" type="${type}" value="${escapeHtml(String(value))}" /></label>`
}

function textarea(label, key, value) {
  return `<label>${label}<textarea data-field="${key}">${escapeHtml(String(value))}</textarea></label>`
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function getExportOptions() {
  return {
    input: fields.inputPath.value,
    output: fields.outputPath.value,
    configPath: fields.configPath.value || 'src/content/photos.ts',
    nameFormat: fields.nameFormat.value || '{index}',
    size: Number(fields.size.value || 1920),
    quality: Number(fields.quality.value || 85),
    recursive: fields.recursive.checked,
    overwrite: fields.overwrite.checked,
  }
}

async function saveConfig() {
  const configPath = fields.configPath.value

  if (!configPath) {
    setStatus('Set a config file path before saving.')
    return
  }

  await requestJson('/api/config', {
    method: 'POST',
    body: JSON.stringify({ configPath, photos: state.photos }),
  })
  writePreferences()
  setStatus('Config saved.')
}

function scheduleSave() {
  clearTimeout(state.saveTimer)
  state.saveTimer = setTimeout(() => {
    saveConfig().catch((error) => setStatus(error.message))
  }, 500)
}

async function loadConfig() {
  const configPath = fields.configPath.value || 'src/content/photos.ts'
  const result = await requestJson(`/api/config?path=${encodeURIComponent(configPath)}`)
  fields.configPath.value = result.configPath
  state.photos = result.photos
  state.previewVersion = Date.now()
  renderPhotos()
  writePreferences()
  setStatus('Config loaded.')
}

async function exportImages() {
  setStatus('Exporting...')
  const result = await requestJson('/api/export', {
    method: 'POST',
    body: JSON.stringify(getExportOptions()),
  })
  state.photos = result.photos
  fields.configPath.value = result.configPath
  state.previewVersion = Date.now()
  renderPhotos()
  writePreferences()
  setStatus(
    `Done. Found: ${result.summary.found}, written: ${result.summary.written}, skipped: ${result.summary.skipped}, failed: ${result.summary.failed}.`,
  )
  appendLog(
    result.operations
      .map((item) => `${item.status}: ${item.sourcePath} -> ${item.outputPath}`)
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

for (const key of persistedFields) {
  const field = fields[key]
  field.addEventListener('input', writePreferences)
  field.addEventListener('change', writePreferences)
}

document.querySelector('#exportButton').addEventListener('click', () => {
  exportImages().catch((error) => setStatus(error.message))
})

document.querySelector('#loadConfigButton').addEventListener('click', () => {
  loadConfig().catch((error) => setStatus(error.message))
})

document.querySelector('#saveConfigButton').addEventListener('click', () => {
  saveConfig().catch((error) => setStatus(error.message))
})

document.querySelector('#addPhotoButton').addEventListener('click', () => {
  state.photos.push({
    id: 'new-photo',
    title: 'New photo',
    description: '',
    tags: [],
    image: { src: '', width: 0, height: 0, alt: 'New photo' },
  })
  renderPhotos()
  scheduleSave()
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

  setNestedValue(state.photos[Number(row.dataset.index)], field, event.target.value)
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
renderPhotos()
