import type { LeafletMouseEvent, Map as LeafletMap } from 'leaflet'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getTabiMessages, useTabiLocale } from '../i18n'
import type { PhotoCoordinates, PhotoMapOptions } from '../types'
import { classNames } from '../utils/classNames'
import { createPhotoMapLayer } from '../utils/createPhotoMapLayer'
import { createPhotoMapIndex, type PhotoMapPoint } from '../utils/photoMap'

type LeafletMapCanvasProps = {
  ariaLabel: string
  className?: string
  cluster?: boolean
  locale?: string
  mapOptions?: PhotoMapOptions
  onSelect?: (photoIds: string[]) => void
  onPositionChange?: (position: PhotoCoordinates) => void
  points: PhotoMapPoint[]
  selectedPhotoIds?: string[]
  zoom?: number
}

type MapInstance = {
  leaflet: typeof import('leaflet')
  map: LeafletMap
}

const defaultTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const defaultAttribution =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

export function LeafletMapCanvas({
  ariaLabel,
  className,
  cluster = true,
  locale,
  mapOptions,
  onSelect,
  onPositionChange,
  points,
  selectedPhotoIds = [],
  zoom = 5,
}: LeafletMapCanvasProps) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const markerLayerRef = useRef<ReturnType<typeof createPhotoMapLayer> | null>(null)
  const onSelectRef = useRef(onSelect)
  const onPositionChangeRef = useRef(onPositionChange)
  const initializedViewRef = useRef<LeafletMap | null>(null)
  const selectionRef = useRef(selectedPhotoIds)
  const [instance, setInstance] = useState<MapInstance | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const tileUrl = mapOptions?.tileUrl ?? defaultTileUrl
  const attribution = mapOptions?.attribution ?? defaultAttribution
  const maxZoom = mapOptions?.maxZoom ?? 19
  const interactive = Boolean(onSelect)
  const picking = Boolean(onPositionChange)
  const t = getTabiMessages(useTabiLocale(locale))
  const { nearbyPlaces, listSeparator } = t
  const getMarkers = useMemo(
    () => createPhotoMapIndex(points, maxZoom, { nearbyPlaces, listSeparator }),
    [listSeparator, maxZoom, nearbyPlaces, points],
  )

  useEffect(() => {
    onSelectRef.current = onSelect
    onPositionChangeRef.current = onPositionChange
    selectionRef.current = selectedPhotoIds
  }, [onSelect, onPositionChange, selectedPhotoIds])

  useEffect(() => {
    if (!canvasRef.current) return

    let disposed = false
    let map: LeafletMap | undefined
    let resizeObserver: ResizeObserver | undefined
    setInstance(null)
    setStatus('loading')

    // Load Leaflet only in the browser, after React has mounted the canvas.
    import('leaflet')
      .then((leaflet) => {
        if (disposed || !canvasRef.current) return

        const canvas = canvasRef.current
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
        map = leaflet.map(canvas, {
          maxZoom,
          scrollWheelZoom: true,
          worldCopyJump: true,
          zoomAnimation: !reduceMotion,
          markerZoomAnimation: !reduceMotion,
          fadeAnimation: !reduceMotion,
        })
        mapRef.current = map
        map.attributionControl?.setPrefix('<a href="https://leafletjs.com">Leaflet</a>')

        let tileError = false
        leaflet
          .tileLayer(tileUrl, { attribution, maxZoom })
          .on('loading', () => {
            tileError = false
            setStatus('loading')
          })
          .on('tileerror', () => {
            tileError = true
            setStatus('error')
          })
          .on('load', () => setStatus(tileError ? 'error' : 'ready'))
          .addTo(map)

        const currentMap = map
        resizeObserver = new ResizeObserver(() => {
          currentMap.invalidateSize({ pan: false })
        })
        resizeObserver.observe(canvas)
        setInstance({ leaflet, map })
      })
      .catch(() => {
        if (!disposed) setStatus('error')
      })

    return () => {
      disposed = true
      resizeObserver?.disconnect()
      if (mapRef.current === map) mapRef.current = null
      map?.remove()
    }
  }, [attribution, maxZoom, tileUrl])

  useEffect(() => {
    if (!instance || instance.map !== mapRef.current) return
    const { leaflet, map } = instance
    const bounds = leaflet.latLngBounds(points.map((point) => [point.latitude, point.longitude]))
    if (picking && initializedViewRef.current === map) {
      if (points.length === 1 && !map.getBounds().contains(bounds.getCenter())) {
        map.panTo(bounds.getCenter())
      }
      return
    }
    if (points.length > 1) {
      map.fitBounds(bounds, { maxZoom: zoom, padding: [30, 30] })
    } else if (points.length === 1) {
      map.setView(bounds.getCenter(), zoom)
    } else {
      map.setView([20, 0], 2)
    }
    initializedViewRef.current = map
  }, [instance, picking, points, zoom])

  useEffect(() => {
    if (!instance || instance.map !== mapRef.current || !picking) return
    const pick = (event: LeafletMouseEvent) => {
      const position = event.latlng.wrap()
      onPositionChangeRef.current?.({ latitude: position.lat, longitude: position.lng })
    }
    instance.map.on('click', pick)
    return () => { instance.map.off('click', pick) }
  }, [instance, picking])

  useEffect(() => {
    if (!instance || instance.map !== mapRef.current) return
    const { leaflet, map } = instance
    const markerLayer = createPhotoMapLayer(leaflet, map, {
      getMarkers: (zoom, bounds) => getMarkers(cluster ? zoom : maxZoom, bounds),
      getSelection: () => selectionRef.current,
      onSelect: interactive ? (photoIds) => onSelectRef.current?.(photoIds) : undefined,
      onMove: picking ? (position) => onPositionChangeRef.current?.(position) : undefined,
    })
    markerLayerRef.current = markerLayer
    markerLayer.redraw()
    map.on('moveend', markerLayer.redraw)
    return () => {
      map.off('moveend', markerLayer.redraw)
      markerLayer.remove()
      if (markerLayerRef.current === markerLayer) markerLayerRef.current = null
    }
  }, [cluster, getMarkers, instance, interactive, maxZoom, picking])

  useEffect(() => {
    markerLayerRef.current?.updateSelection(selectedPhotoIds)
  }, [instance, interactive, selectedPhotoIds])

  return (
    <div className="tg-leaflet-map-shell">
      <div
        aria-label={ariaLabel}
        className={classNames('tg-leaflet-map-canvas', className)}
        ref={canvasRef}
        role="region"
      />
      {status === 'loading' ? (
        <div className="tg-map-notice" role="status">{t.mapLoading}</div>
      ) : null}
      {status === 'error' ? (
        <div className="tg-map-notice" role="alert">
          {t.mapError}
        </div>
      ) : null}
    </div>
  )
}
