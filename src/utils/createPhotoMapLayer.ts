import type { LatLng, Map as LeafletMap, Marker } from 'leaflet'
import type { PhotoMapMarker } from './photoMap'
import type { PhotoCoordinates } from '../types'

type RenderedMarker = {
  marker: Marker
  point: PhotoMapMarker
  retiring: boolean
  removalTimer?: number
}

type LayerOptions = {
  getMarkers: (zoom: number, bounds: [number, number, number, number]) => PhotoMapMarker[]
  getSelection: () => string[]
  onSelect?: (photoIds: string[]) => void
  onMove?: (position: PhotoCoordinates) => void
}

const transitionDuration = 260
const markerSize = 24

function createMarkerContent(photoCount: number) {
  const dot = document.createElement('span')
  dot.className = 'tg-map-dot'
  dot.setAttribute('aria-hidden', 'true')
  if (photoCount > 1) {
    dot.textContent = String(photoCount)
    dot.style.fontSize = `${Math.min(12, 30 / String(photoCount).length)}px`
  } else {
    const svgNamespace = 'http://www.w3.org/2000/svg'
    const icon = document.createElementNS(svgNamespace, 'svg')
    icon.setAttribute('viewBox', '0 0 24 24')
    icon.setAttribute('class', 'tg-map-single-icon')
    icon.setAttribute('fill', 'none')
    icon.setAttribute('stroke', 'currentColor')
    icon.setAttribute('stroke-width', '1.8')
    icon.setAttribute('stroke-linejoin', 'round')
    icon.setAttribute('aria-hidden', 'true')
    const body = document.createElementNS(svgNamespace, 'path')
    body.setAttribute('d', 'M8 7l2-3h4l2 3h4v13H4V7Z')
    const lens = document.createElementNS(svgNamespace, 'circle')
    lens.setAttribute('cx', '12')
    lens.setAttribute('cy', '13')
    lens.setAttribute('r', '3.25')
    icon.append(body, lens)
    dot.append(icon)
  }
  return dot
}

export function createPhotoMapLayer(
  leaflet: typeof import('leaflet'),
  map: LeafletMap,
  { getMarkers, getSelection, onSelect, onMove }: LayerOptions,
) {
  const layers = leaflet.layerGroup().addTo(map)
  const rendered = new Map<string, RenderedMarker>()
  const failedPreviews = new Set<string>()
  let animationFrame: number | undefined
  let disposed = false
  let dragging = false

  const cancelFrame = () => {
    if (animationFrame !== undefined) window.cancelAnimationFrame(animationFrame)
    animationFrame = undefined
  }

  const position = (point: PhotoMapMarker) => leaflet.latLng(
    point.latitude,
    point.longitude + 360 * Math.round((map.getCenter().lng - point.longitude) / 360),
  )

  const updateSelection = (photoIds: string[]) => {
    const selectedIds = new Set(photoIds)
    for (const record of rendered.values()) {
      if (record.retiring) continue
      const selectedCount = record.point.photoIds.filter((id) => selectedIds.has(id)).length
      const element = record.marker.getElement()
      element?.classList.toggle('tg-map-marker-selected', selectedCount > 0)
      record.marker.setZIndexOffset(selectedCount > 0 ? 1000 : 0)
      if (onSelect) {
        element?.setAttribute('aria-pressed', selectedCount === 0
          ? 'false' : selectedCount === record.point.photoIds.length ? 'true' : 'mixed')
      }
    }
  }

  const removeRecord = (key: string, record: RenderedMarker) => {
    if (record.removalTimer !== undefined) window.clearTimeout(record.removalTimer)
    layers.removeLayer(record.marker)
    rendered.delete(key)
  }

  const createTooltipContent = (point: PhotoMapMarker, marker: Marker) => {
    const content = document.createElement('div')
    content.className = 'tg-map-tooltip-content'
    const label = document.createElement('span')
    label.textContent = point.label
    content.append(label)

    const preview = point.preview
    if (point.photoIds.length === 1 && preview && !failedPreviews.has(preview.src)) {
      // Keep the preview inside the map on either automatic tooltip side.
      const x = map.latLngToContainerPoint(marker.getLatLng()).x
      const availableWidth = Math.max(x, map.getSize().x - x) - markerSize / 2 - 30
      content.style.width = `${Math.min(160, Math.max(48, availableWidth))}px`
      const image = document.createElement('img')
      image.className = 'tg-map-tooltip-preview'
      image.alt = preview.alt
      image.decoding = 'async'
      image.sizes = content.style.width
      if (preview.srcSet) image.srcset = preview.srcSet
      image.addEventListener('error', () => {
        failedPreviews.add(preview.src)
        marker.getTooltip()?.update()
      }, { once: true })
      image.src = preview.src
      content.append(image)
    }
    return content
  }

  const createMarker = (point: PhotoMapMarker, start: LatLng): RenderedMarker => {
    const marker = leaflet.marker(start, {
      icon: leaflet.divIcon({
        html: createMarkerContent(point.photoIds.length),
        className: 'tg-map-marker',
        iconSize: [markerSize, markerSize],
        iconAnchor: [markerSize / 2, markerSize / 2],
      }),
      // Handle Enter and Space together, without Leaflet's extra Enter keypress handler.
      keyboard: false,
      draggable: Boolean(onMove),
      autoPan: Boolean(onMove),
    })
    const record: RenderedMarker = { marker, point, retiring: false }
    // Build images on hover, so hidden tooltips do not download every photo.
    marker.bindTooltip(() => createTooltipContent(record.point, marker), {
      className: 'tg-map-location-tooltip',
      offset: [markerSize / 2 + 6, 0],
    }).addTo(layers)
    const element = marker.getElement()
    element?.setAttribute('aria-label', point.label)
    element?.setAttribute('role', onSelect ? 'button' : 'img')

    if (onMove) {
      marker.on('dragstart', () => {
        dragging = true
        marker.closeTooltip()
      })
      marker.on('dragend', () => {
        dragging = false
        if (record.retiring || disposed) return
        const position = marker.getLatLng().wrap()
        onMove({ latitude: position.lat, longitude: position.lng })
      })
    }

    if (onSelect) {
      const select = () => {
        if (record.retiring) return
        const selection = new Set(getSelection())
        const alreadySelected = selection.size === record.point.photoIds.length &&
          record.point.photoIds.every((id) => selection.has(id))
        onSelect(alreadySelected ? [] : [...record.point.photoIds])
      }
      marker.on('click', select)
      element?.setAttribute('tabindex', '0')
      element?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          select()
        }
      })
    }
    return record
  }

  const redraw = () => {
    if (disposed || dragging) return
    cancelFrame()
    const animate = !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
    const previous = [...rendered.values()].filter((record) => !record.retiring)
    const previousByPhoto = new Map<string, RenderedMarker>()
    for (const record of previous) {
      for (const id of record.point.photoIds) previousByPhoto.set(id, record)
    }

    const bounds = map.getBounds().pad(0.2)
    const points = getMarkers(map.getZoom(), [
      bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth(),
    ])
    const nextByPhoto = new Map<string, PhotoMapMarker>()
    const nextKeys = new Set(points.map((point) => point.key))
    const arrivals: { record: RenderedMarker; target: LatLng }[] = []

    for (const point of points) {
      for (const id of point.photoIds) nextByPhoto.set(id, point)
      const target = position(point)
      let record = rendered.get(point.key)
      if (!record) {
        const parent = point.photoIds.map((id) => previousByPhoto.get(id)).find(Boolean)
        const start = animate && parent && parent.point.photoIds.length > point.photoIds.length
          ? parent.marker.getLatLng() : target
        record = createMarker(point, start)
        rendered.set(point.key, record)
        if (animate && previous.length > 0) {
          record.marker.setOpacity(0)
          arrivals.push({ record, target })
        }
      } else {
        if (record.removalTimer !== undefined) window.clearTimeout(record.removalTimer)
        record.removalTimer = undefined
        record.retiring = false
        const element = record.marker.getElement()
        element?.removeAttribute('aria-hidden')
        if (element) element.style.pointerEvents = ''
        if (onSelect) element?.setAttribute('tabindex', '0')
        const tooltipChanged = record.point.label !== point.label ||
          record.point.preview !== point.preview ||
          record.point.photoIds.length !== point.photoIds.length
        if (record.point.photoIds.length !== point.photoIds.length) {
          element?.replaceChildren(createMarkerContent(point.photoIds.length))
        }
        record.point = point
        element?.setAttribute('aria-label', point.label)
        if (tooltipChanged && record.marker.isTooltipOpen()) record.marker.getTooltip()?.update()
        record.marker.setLatLng(target).setOpacity(1)
      }
    }

    for (const [key, record] of rendered) {
      if (nextKeys.has(key)) continue
      if (!animate) {
        removeRecord(key, record)
        continue
      }
      if (record.retiring) continue
      record.retiring = true
      const element = record.marker.getElement()
      element?.setAttribute('aria-hidden', 'true')
      element?.setAttribute('tabindex', '-1')
      if (element) element.style.pointerEvents = 'none'
      record.marker.closeTooltip()
      const parent = record.point.photoIds.map((id) => nextByPhoto.get(id)).find(Boolean)
      if (parent) record.marker.setLatLng(position(parent))
      record.marker.setOpacity(0)
      record.removalTimer = window.setTimeout(() => removeRecord(key, record), transitionDuration)
    }

    if (arrivals.length > 0) {
      // Commit the parent position first, then let CSS move the children into place.
      animationFrame = window.requestAnimationFrame(() => {
        animationFrame = window.requestAnimationFrame(() => {
          animationFrame = undefined
          if (disposed) return
          for (const { record, target } of arrivals) {
            if (!record.retiring) record.marker.setLatLng(target).setOpacity(1)
          }
        })
      })
    }
    updateSelection(getSelection())
  }

  return {
    redraw,
    updateSelection,
    remove() {
      disposed = true
      cancelFrame()
      for (const record of rendered.values()) {
        if (record.removalTimer !== undefined) window.clearTimeout(record.removalTimer)
      }
      layers.remove()
      rendered.clear()
    },
  }
}
