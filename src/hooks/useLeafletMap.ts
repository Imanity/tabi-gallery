import type { Map as LeafletMap } from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import type { PhotoMapOptions } from '../types'

export type LeafletInstance = {
  leaflet: typeof import('leaflet')
  map: LeafletMap
}

type LeafletMapSettings = {
  mapOptions?: PhotoMapOptions
  /** Jump back to the original world copy after panning past the date line. */
  worldCopyJump?: boolean
}

const defaultTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const defaultAttribution =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

/** Creates a tiled Leaflet map in `canvasRef`; the caller sets the first view. */
export function useLeafletMap({ mapOptions, worldCopyJump = true }: LeafletMapSettings) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const [instance, setInstance] = useState<LeafletInstance | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const tileUrl = mapOptions?.tileUrl ?? defaultTileUrl
  const attribution = mapOptions?.attribution ?? defaultAttribution
  const maxZoom = mapOptions?.maxZoom ?? 19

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
          worldCopyJump,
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
  }, [attribution, maxZoom, tileUrl, worldCopyJump])

  return { canvasRef, instance, mapRef, maxZoom, status }
}
