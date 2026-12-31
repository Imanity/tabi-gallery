import type { LatLng, Map as LeafletMap, Point, ZoomAnimEvent } from 'leaflet'
import type { PhotoMapPoint } from './photoMap'
import {
  accumulateHeat,
  getHeatLevel,
  getHeatOpacity,
  getHeatReach,
  getHeatSigma,
  getPeakHeat,
  heatGlowSpread,
  type HeatPoint,
} from './photoHeat'

/** The view the canvas was last laid out for; panning and zooming only move the canvas. */
type HeatFrame = {
  center: LatLng
  zoom: number
  halfView: Point
  /** Canvas corner in world pixels at `zoom`. */
  origin: Point
  worldSize: number
}

type HeatSource = {
  latitude: number
  longitude: number
  from: number
  to: number
}

const paneName = 'tg-heat'
/** Drawn at a third of the resolution; the browser's smoothing hides it in a blurred image. */
const cellSize = 3
/** Extra canvas around the view, so a drag does not immediately reveal an unpainted edge. */
const viewPadding = 0.3
const transitionDuration = 520
const paletteSize = 256
const rampProperties = ['--tg-heat-1', '--tg-heat-2', '--tg-heat-3', '--tg-heat-4']
const fallbackRamp = ['#e8895c', '#d24d28', '#a53015', '#6f1a09']

function readPalette(element: HTMLElement) {
  const styles = getComputedStyle(element)
  const canvas = document.createElement('canvas')
  canvas.width = paletteSize
  canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  const gradient = context.createLinearGradient(0, 0, paletteSize, 0)
  rampProperties.forEach((property, index) => {
    const offset = index / (rampProperties.length - 1)
    try {
      gradient.addColorStop(offset, styles.getPropertyValue(property).trim() || fallbackRamp[index])
    } catch {
      gradient.addColorStop(offset, fallbackRamp[index])
    }
  })
  context.fillStyle = gradient
  context.fillRect(0, 0, paletteSize, 1)
  return context.getImageData(0, 0, paletteSize, 1).data
}

/** A continuous density surface: opacity shows where photos were taken, color shows how many. */
export function createPhotoHeatLayer(leaflet: typeof import('leaflet'), map: LeafletMap) {
  const pane = map.getPane(paneName) ?? map.createPane(paneName)
  // Above the tiles, below markers and controls.
  pane.style.zIndex = '350'
  pane.style.pointerEvents = 'none'
  const canvas = leaflet.DomUtil.create('canvas', 'tg-heat-canvas leaflet-zoom-animated', pane)
  canvas.setAttribute('aria-hidden', 'true')
  const context = canvas.getContext('2d')

  let frame: HeatFrame | null = null
  let sources = new Map<string, HeatSource>()
  let palette = readPalette(map.getContainer())
  let peak = { from: 0, to: 0 }
  let progress = 1
  let animationFrame: number | undefined

  const mix = (from: number, to: number) => from + (to - from) * progress

  /** Points in canvas pixels, repeated for every copy of the world that is in view. */
  const project = ({ origin, worldSize, zoom }: HeatFrame, scale: number, repeat: boolean) => {
    const points: HeatPoint[] = []
    const width = canvas.width * cellSize
    const reach = getHeatReach(getHeatSigma(zoom) * heatGlowSpread, peak.to)
    for (const source of sources.values()) {
      const weight = repeat ? mix(source.from, source.to) : source.to
      if (weight <= 0) continue
      const position = map.project([source.latitude, source.longitude], zoom).subtract(origin)
      if (!repeat) {
        points.push({ x: position.x / scale, y: position.y / scale, weight })
        continue
      }
      const first = position.x - worldSize * Math.floor((position.x + reach) / worldSize)
      for (let x = first; x <= width + reach; x += worldSize) {
        points.push({ x: x / scale, y: position.y / scale, weight })
      }
    }
    return points
  }

  const paint = () => {
    if (!context || !frame || !palette) return
    const { width, height } = canvas
    context.clearRect(0, 0, width, height)
    if (width === 0 || height === 0) return
    const points = project(frame, cellSize, true)
    if (points.length === 0) return

    const currentPeak = mix(peak.from, peak.to)
    const sigma = getHeatSigma(frame.zoom) / cellSize
    const heat = new Float32Array(width * height)
    const glow = new Float32Array(width * height)
    accumulateHeat(heat, width, height, points, sigma, getHeatReach(sigma, currentPeak))
    const glowSigma = sigma * heatGlowSpread
    accumulateHeat(glow, width, height, points, glowSigma, getHeatReach(glowSigma, currentPeak))
    const image = context.createImageData(width, height)
    for (let index = 0; index < heat.length; index += 1) {
      if (glow[index] === 0) continue
      const density = heat[index]
      const color = Math.round(getHeatLevel(density, currentPeak) * (paletteSize - 1)) * 4
      const pixel = index * 4
      image.data[pixel] = palette[color]
      image.data[pixel + 1] = palette[color + 1]
      image.data[pixel + 2] = palette[color + 2]
      image.data[pixel + 3] = getHeatOpacity(density, glow[index]) * 255
    }
    context.putImageData(image, 0, 0)
  }

  const measurePeak = (current: HeatFrame) =>
    getPeakHeat(project(current, 1, false), getHeatSigma(current.zoom))

  /** Lays the canvas out for the current view, then paints it. */
  const redraw = () => {
    const size = map.getSize()
    const zoom = map.getZoom()
    const padding = size.multiplyBy(viewPadding).round()
    const halfView = size.divideBy(2).add(padding)
    const center = map.getCenter()
    const zoomChanged = frame?.zoom !== zoom
    frame = {
      center,
      zoom,
      halfView,
      origin: map.project(center, zoom).subtract(halfView),
      worldSize: map.options.crs!.scale(zoom),
    }
    canvas.width = Math.ceil((halfView.x * 2) / cellSize)
    canvas.height = Math.ceil((halfView.y * 2) / cellSize)
    canvas.style.width = `${canvas.width * cellSize}px`
    canvas.style.height = `${canvas.height * cellSize}px`
    leaflet.DomUtil.setPosition(
      canvas,
      map.containerPointToLayerPoint(leaflet.point(-padding.x, -padding.y)),
    )
    if (zoomChanged) {
      const next = measurePeak(frame)
      peak = { from: next, to: next }
    }
    paint()
  }

  /** Scales the existing image along with the tiles until the next redraw. */
  const transform = (center: LatLng, zoom: number) => {
    if (!frame) return
    const scale = map.getZoomScale(zoom, frame.zoom)
    const panePosition = leaflet.DomUtil.getPosition(map.getPane('mapPane')!)
    const pixelOrigin = map
      .project(center, zoom)
      .subtract(map.getSize().divideBy(2))
      .add(panePosition)
      .round()
    const corner = map
      .project(frame.center, zoom)
      .subtract(frame.halfView.multiplyBy(scale))
      .subtract(pixelOrigin)
    leaflet.DomUtil.setTransform(canvas, corner, scale)
  }

  const handleZoomAnimation = (event: ZoomAnimEvent) => transform(event.center, event.zoom)
  // Pinch zooming reports intermediate levels without an animation event.
  const handleZoom = () => transform(map.getCenter(), map.getZoom())

  const cancelTransition = () => {
    if (animationFrame !== undefined) window.cancelAnimationFrame(animationFrame)
    animationFrame = undefined
  }

  map.on('moveend', redraw)
  map.on('zoomanim', handleZoomAnimation)
  map.on('zoom', handleZoom)

  return {
    redraw,
    /** Fades photos in and out when the selection changes. */
    setPoints(points: PhotoMapPoint[], animate: boolean) {
      cancelTransition()
      const next = new Map<string, HeatSource>()
      for (const [key, source] of sources) {
        const weight = mix(source.from, source.to)
        if (animate && weight > 0) next.set(key, { ...source, from: weight, to: 0 })
      }
      for (const { latitude, longitude, photoIds } of points) {
        const key = `${latitude},${longitude}`
        const existing = next.get(key)
        next.set(key, {
          latitude,
          longitude,
          from: existing?.from ?? 0,
          to: (existing?.to ?? 0) + photoIds.length,
        })
      }
      const previousPeak = mix(peak.from, peak.to)
      sources = next
      progress = animate ? 0 : 1
      if (!frame) return
      const nextPeak = measurePeak(frame)
      peak = { from: previousPeak || nextPeak, to: nextPeak }
      paint()
      if (!animate) return

      const startedAt = performance.now()
      const step = (time: number) => {
        const elapsed = Math.min(1, Math.max(0, (time - startedAt) / transitionDuration))
        progress = 1 - (1 - elapsed) ** 3
        paint()
        animationFrame = elapsed < 1 ? window.requestAnimationFrame(step) : undefined
      }
      animationFrame = window.requestAnimationFrame(step)
    },
    /** Re-reads the `--tg-heat-*` colors, for example after a theme switch. */
    refreshPalette() {
      palette = readPalette(map.getContainer())
      paint()
    },
    remove() {
      cancelTransition()
      map.off('moveend', redraw)
      map.off('zoomanim', handleZoomAnimation)
      map.off('zoom', handleZoom)
      canvas.remove()
    },
  }
}
