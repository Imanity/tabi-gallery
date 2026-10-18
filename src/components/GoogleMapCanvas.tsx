import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import { useEffect, useMemo, useRef, useState } from 'react'
import { classNames } from '../utils/classNames'

export type GoogleMapPoint = {
  key: string
  label: string
  latitude: number
  longitude: number
}

type GoogleMapCanvasProps = {
  apiKey?: string
  ariaLabel: string
  circleRadius?: number
  className?: string
  onSelect?: (key: string) => void
  points: GoogleMapPoint[]
  selectedKeys?: string[]
  zoom?: number
}

let configuredApiKey: string | undefined
let mapsLibraryPromise:
  | Promise<{
      core: google.maps.CoreLibrary
      maps: google.maps.MapsLibrary
    }>
  | undefined

function loadMapsLibrary(apiKey: string) {
  if (configuredApiKey && configuredApiKey !== apiKey) {
    return Promise.reject(
      new Error('Google Maps has already been configured with a different API key.'),
    )
  }

  if (!mapsLibraryPromise) {
    configuredApiKey = apiKey
    setOptions({
      authReferrerPolicy: 'origin',
      key: apiKey,
      v: 'weekly',
    })
    mapsLibraryPromise = Promise.all([
      importLibrary('maps'),
      importLibrary('core'),
    ]).then(([maps, core]) => ({ core, maps }))
  }

  return mapsLibraryPromise
}

const mapStyles: google.maps.MapTypeStyle[] = [
  {
    featureType: 'poi',
    elementType: 'labels',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'transit',
    elementType: 'labels',
    stylers: [{ visibility: 'off' }],
  },
]

export function GoogleMapCanvas({
  apiKey,
  ariaLabel,
  circleRadius = 65000,
  className,
  onSelect,
  points,
  selectedKeys = [],
  zoom = 5,
}: GoogleMapCanvasProps) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const circlesRef = useRef(new Map<string, google.maps.Circle>())
  const onSelectRef = useRef(onSelect)
  const selectedKeysRef = useRef(selectedKeys)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const stablePoints = useMemo(
    () =>
      points.map((point) => ({ ...point })).sort((a, b) => a.key.localeCompare(b.key)),
    [points],
  )

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    selectedKeysRef.current = selectedKeys

    for (const [key, circle] of circlesRef.current) {
      const selected = selectedKeys.includes(key)
      circle.setOptions({
        fillColor: selected ? '#173f4f' : '#e85d4f',
        fillOpacity: selected ? 0.92 : 0.82,
        radius: selected ? circleRadius * 1.3 : circleRadius,
        strokeColor: '#ffffff',
        strokeOpacity: 1,
        strokeWeight: selected ? 3 : 2,
      })
    }
  }, [circleRadius, selectedKeys])

  useEffect(() => {
    if (!apiKey || stablePoints.length === 0 || !canvasRef.current) {
      setStatus('idle')
      return
    }

    let disposed = false
    const listeners: google.maps.MapsEventListener[] = []
    const circles: google.maps.Circle[] = []
    setStatus('loading')

    loadMapsLibrary(apiKey)
      .then(({ core, maps }) => {
        if (disposed || !canvasRef.current) {
          return
        }

        const { LatLngBounds } = core
        const { Circle, Map } = maps
        const firstPoint = stablePoints[0]
        const map = new Map(canvasRef.current, {
          center: {
            lat: firstPoint.latitude,
            lng: firstPoint.longitude,
          },
          clickableIcons: false,
          fullscreenControl: false,
          gestureHandling: 'cooperative',
          mapTypeControl: false,
          streetViewControl: false,
          styles: mapStyles,
          zoom,
          zoomControl: true,
        })
        const bounds = new LatLngBounds()
        circlesRef.current.clear()

        for (const point of stablePoints) {
          const selected = selectedKeysRef.current.includes(point.key)
          const center = {
            lat: point.latitude,
            lng: point.longitude,
          }
          const circle = new Circle({
            center,
            clickable: Boolean(onSelectRef.current),
            fillColor: selected ? '#173f4f' : '#e85d4f',
            fillOpacity: selected ? 0.92 : 0.82,
            map,
            radius: selected ? circleRadius * 1.3 : circleRadius,
            strokeColor: '#ffffff',
            strokeOpacity: 1,
            strokeWeight: selected ? 3 : 2,
            zIndex: selected ? 2 : 1,
          })

          if (onSelectRef.current) {
            listeners.push(
              circle.addListener('click', () => onSelectRef.current?.(point.key)),
            )
          }

          bounds.extend(center)
          circles.push(circle)
          circlesRef.current.set(point.key, circle)
        }

        if (stablePoints.length > 1) {
          map.fitBounds(bounds, 30)
        }

        setStatus('ready')
      })
      .catch(() => {
        if (!disposed) {
          setStatus('error')
        }
      })

    return () => {
      disposed = true
      listeners.forEach((listener) => listener.remove())
      circles.forEach((circle) => circle.setMap(null))
      circlesRef.current.clear()
    }
  }, [apiKey, circleRadius, stablePoints, zoom])

  if (!apiKey) {
    return (
      <div className={classNames('tg-map-status', className)} role="status">
        <strong>地图尚未配置</strong>
        <span>请设置 Google Maps API key。</span>
      </div>
    )
  }

  return (
    <div className="tg-google-map-shell">
      <div
        aria-label={ariaLabel}
        className={classNames('tg-google-map-canvas', className)}
        ref={canvasRef}
        role="region"
      />
      {status === 'loading' ? (
        <div className="tg-map-status tg-map-status-overlay" role="status">
          正在加载地图…
        </div>
      ) : null}
      {status === 'error' ? (
        <div className="tg-map-status tg-map-status-overlay" role="alert">
          <strong>Google 地图加载失败</strong>
          <span>请检查 API key、网站限制和网络连接。</span>
        </div>
      ) : null}
    </div>
  )
}
