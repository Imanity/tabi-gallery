import type { LatLng, LeafletMouseEvent, Map as LeafletMap, Marker } from 'leaflet'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { useLeafletMap } from '../hooks/useLeafletMap'
import { getTabiMessages, useTabiLocale } from '../i18n'
import type { Photo, PhotoMapOptions, PhotoMapView } from '../types'
import { classNames } from '../utils/classNames'
import { createPhotoHeatLayer } from '../utils/createPhotoHeatLayer'
import {
  formatFootprintDay,
  getFootprintWindow,
  isInFootprintWindow,
  photoFootprintPresets,
  type PhotoFootprintDates,
  type PhotoFootprintRange,
} from '../utils/footprintRange'
import { formatPhotoDateTime, getPhotoTimestamp } from '../utils/formatPhotoDateTime'
import { getHeatSigma } from '../utils/photoHeat'
import { createPhotoMapIndex, getPhotoMapPoints, type PhotoMapMarker } from '../utils/photoMap'
import { sortPhotosByScore } from '../utils/rankPhotos'

export type PhotoFootprintProps = {
  className?: string
  /** Range shown first. Presets count back from today. Defaults to the past year. */
  defaultRange?: PhotoFootprintRange
  /** Restores an earlier view, as reported by `onViewChange`; otherwise all photos are fitted. */
  defaultView?: PhotoMapView
  /** Makes thumbnails link to a photo page. */
  getPhotoHref?: (photo: Photo) => string
  /** Replaces the default title at the start of the toolbar. */
  heading?: ReactNode
  /** Defaults to `<html lang>`; zh-CN, en and ja are built in. */
  locale?: string
  mapOptions?: PhotoMapOptions
  onRangeChange?: (range: PhotoFootprintRange) => void
  onViewChange?: (view: PhotoMapView) => void
  photos: Photo[]
}

type OpenSpot = {
  spot: PhotoMapMarker
  /** Longitude in the world copy the pointer is on. */
  longitude: number
  fromKeyboard: boolean
}

const openDelay = 110
/** Longer than `openDelay`, so the pointer can cross other places on its way to the card. */
const switchDelay = 220
const closeDelay = 300
const collapsedPhotoCount = 6
const cardGap = 18
const cardMargin = 12
const minimumHitRadius = 22

const nearestLongitude = (longitude: number, reference: number) =>
  longitude + 360 * Math.round((reference - longitude) / 360)

const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function PhotoFootprint({
  className,
  defaultRange = '1y',
  defaultView,
  getPhotoHref,
  heading,
  locale,
  mapOptions,
  onRangeChange,
  onViewChange,
  photos,
}: PhotoFootprintProps) {
  const resolvedLocale = useTabiLocale(locale)
  const t = getTabiMessages(resolvedLocale)
  const { nearbyPlaces, listSeparator, footprintSpot } = t
  const { canvasRef, instance, mapRef, maxZoom, status } = useLeafletMap({
    mapOptions,
    worldCopyJump: false,
  })
  const [now] = useState(() => new Date())
  const [range, setRange] = useState(defaultRange)
  const [openSpot, setOpenSpot] = useState<OpenSpot | null>(null)

  const visiblePhotos = useMemo(() => {
    const timeWindow = getFootprintWindow(range, now)
    return photos.filter((photo) =>
      photo.location && isInFootprintWindow(getPhotoTimestamp(photo.takenAt), timeWindow))
  }, [now, photos, range])
  // Group by distance alone: a heat spot can span a border.
  const points = useMemo(
    () => getPhotoMapPoints(visiblePhotos).map((point) => ({ ...point, country: undefined })),
    [visiblePhotos],
  )
  const placeCount = useMemo(
    () => new Set(visiblePhotos.map((photo) => photo.location?.label)).size,
    [visiblePhotos],
  )
  const getSpots = useMemo(
    () => createPhotoMapIndex(points, maxZoom, { nearbyPlaces, listSeparator }),
    [listSeparator, maxZoom, nearbyPlaces, points],
  )

  const cardRef = useRef<HTMLDivElement>(null)
  const heatRef = useRef<ReturnType<typeof createPhotoHeatLayer> | null>(null)
  const spotElementsRef = useRef(new Map<string, Marker>())
  const openSpotRef = useRef<OpenSpot | null>(null)
  const fittedRef = useRef<{ map: LeafletMap; places: string } | null>(null)
  const defaultViewRef = useRef(defaultView)
  const onViewChangeRef = useRef(onViewChange)
  const timerRef = useRef<{ id: number; target: string } | null>(null)

  useEffect(() => {
    onViewChangeRef.current = onViewChange
  }, [onViewChange])

  const cancelTimer = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current.id)
    timerRef.current = null
  }, [])

  /** Restarts only when the target changes, so moving within one place does not postpone it. */
  const schedule = useCallback((target: string, delay: number, action: () => void) => {
    if (timerRef.current?.target === target) return
    cancelTimer()
    const id = window.setTimeout(() => {
      timerRef.current = null
      action()
    }, delay)
    timerRef.current = { id, target }
  }, [cancelTimer])

  const showSpot = useCallback((next: OpenSpot | null) => {
    cancelTimer()
    openSpotRef.current = next
    setOpenSpot(next)
  }, [cancelTimer])

  const scheduleClose = useCallback(() => {
    if (openSpotRef.current) schedule('', closeDelay, () => showSpot(null))
    else cancelTimer()
  }, [cancelTimer, schedule, showSpot])

  useEffect(() => cancelTimer, [cancelTimer])

  // The heat surface lives as long as the map; its points and colors are updated in place.
  useEffect(() => {
    if (!instance || instance.map !== mapRef.current) return
    const heat = createPhotoHeatLayer(instance.leaflet, instance.map)
    heatRef.current = heat
    const refresh = () => heat.refreshPalette()
    const observer = new MutationObserver(refresh)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'style'],
    })
    const colorScheme = window.matchMedia?.('(prefers-color-scheme: dark)')
    colorScheme?.addEventListener('change', refresh)
    return () => {
      observer.disconnect()
      colorScheme?.removeEventListener('change', refresh)
      heat.remove()
      if (heatRef.current === heat) heatRef.current = null
    }
  }, [instance, mapRef])

  useEffect(() => {
    if (!instance || instance.map !== mapRef.current) return
    const { leaflet, map } = instance
    const isFirstView = fittedRef.current?.map !== map
    heatRef.current?.setPoints(points, !isFirstView && !prefersReducedMotion())
    showSpot(null)

    // Switching the language rebuilds the points but should not move the map.
    const places = points.map((point) => `${point.latitude},${point.longitude}`).sort().join(' ')
    if (!isFirstView && fittedRef.current?.places === places) return
    fittedRef.current = { map, places }

    const view = defaultViewRef.current
    if (isFirstView && view) {
      map.setView([view.latitude, view.longitude], view.zoom)
    } else if (points.length > 0) {
      const bounds = leaflet.latLngBounds(points.map((point) => [point.latitude, point.longitude]))
      map.fitBounds(bounds, { animate: !isFirstView, maxZoom: 10, padding: [56, 56] })
    } else if (isFirstView) {
      map.setView([20, 0], 2)
    }
  }, [instance, mapRef, points, showSpot])

  useEffect(() => {
    if (!instance || instance.map !== mapRef.current) return
    const { map } = instance
    const reportView = () => {
      const { lat, lng } = map.getCenter().wrap()
      onViewChangeRef.current?.({ latitude: lat, longitude: lng, zoom: map.getZoom() })
    }
    map.on('moveend', reportView)
    return () => { map.off('moveend', reportView) }
  }, [instance, mapRef])

  // Pointer interaction follows the visible heat instead of separate markers.
  useEffect(() => {
    if (!instance || instance.map !== mapRef.current) return
    const { leaflet, map } = instance
    const container = map.getContainer()
    let dragging = false
    let spotCache: { zoom: number; byPhoto: Map<string, PhotoMapMarker> } | null = null

    const findSpot = (position: LatLng): OpenSpot | null => {
      const zoom = map.getZoom()
      const worldSize = map.options.crs!.scale(zoom)
      const pointer = map.project(position, zoom)
      let nearest: { photoId: string; distance: number } | null = null
      for (const point of points) {
        const pixel = map.project([point.latitude, point.longitude], zoom)
        const offset = pointer.x - pixel.x
        const x = offset - worldSize * Math.round(offset / worldSize)
        const distance = Math.hypot(x, pointer.y - pixel.y)
        if (distance <= Math.max(minimumHitRadius, getHeatSigma(zoom) * 2) && distance < (nearest?.distance ?? Infinity)) {
          nearest = { photoId: point.photoIds[0], distance }
        }
      }
      if (!nearest) return null

      if (spotCache?.zoom !== zoom) {
        const byPhoto = new Map<string, PhotoMapMarker>()
        for (const spot of getSpots(zoom)) {
          for (const id of spot.photoIds) byPhoto.set(id, spot)
        }
        spotCache = { zoom, byPhoto }
      }
      const spot = spotCache.byPhoto.get(nearest.photoId)
      return spot
        ? { spot, longitude: nearestLongitude(spot.longitude, position.lng), fromKeyboard: false }
        : null
    }

    const handleMove = (event: LeafletMouseEvent) => {
      if (dragging) return
      const hit = findSpot(event.latlng)
      const openKey = openSpotRef.current?.spot.key
      container.classList.toggle('tg-footprint-over', Boolean(hit))
      if (!hit) scheduleClose()
      else if (hit.spot.key === openKey) cancelTimer()
      else schedule(hit.spot.key, openKey ? switchDelay : openDelay, () => showSpot(hit))
    }

    const handleClick = (event: LeafletMouseEvent) => {
      const hit = findSpot(event.latlng)
      // Without hover (touch), the first tap shows the photos and the second one acts.
      if (!hit || hit.spot.key !== openSpotRef.current?.spot.key) {
        showSpot(hit)
        return
      }
      if (hit.spot.photoIds.length === 1) {
        cardRef.current?.querySelector('a')?.click()
        return
      }
      const ids = new Set(hit.spot.photoIds)
      const members = points.filter((point) => ids.has(point.photoIds[0]))
      if (members.length < 2 || map.getZoom() >= maxZoom) return
      const bounds = leaflet.latLngBounds(members.map((point) => [
        point.latitude, nearestLongitude(point.longitude, event.latlng.lng),
      ]))
      const zoom = map.getBoundsZoom(bounds, false, leaflet.point(80, 80))
      map.setView(bounds.getCenter(), Math.min(maxZoom, 16, Math.max(map.getZoom() + 1, zoom)))
    }

    const handleLeave = () => {
      container.classList.remove('tg-footprint-over')
      scheduleClose()
    }
    const close = () => showSpot(null)
    const startDrag = () => { dragging = true }
    const endDrag = () => { dragging = false }

    map.on('mousemove', handleMove)
    map.on('click', handleClick)
    map.on('mouseout', handleLeave)
    map.on('movestart resize', close)
    map.on('dragstart', startDrag)
    map.on('dragend', endDrag)
    return () => {
      map.off('mousemove', handleMove)
      map.off('click', handleClick)
      map.off('mouseout', handleLeave)
      map.off('movestart resize', close)
      map.off('dragstart', startDrag)
      map.off('dragend', endDrag)
    }
  }, [cancelTimer, getSpots, instance, mapRef, maxZoom, points, schedule, scheduleClose, showSpot])

  // Places in view stay reachable by keyboard through targets that only show when focused.
  useEffect(() => {
    if (!instance || instance.map !== mapRef.current) return
    const { leaflet, map } = instance
    const layer = leaflet.layerGroup().addTo(map)
    const elements = new Map<string, Marker>()
    spotElementsRef.current = elements

    const update = () => {
      const bounds = map.getBounds()
      const reference = map.getCenter().lng
      const visible = new Map(getSpots(map.getZoom()).flatMap((spot) => {
        const longitude = nearestLongitude(spot.longitude, reference)
        return bounds.contains([spot.latitude, longitude]) ? [[spot.key, { spot, longitude }]] : []
      }))
      for (const [key, marker] of elements) {
        if (visible.has(key)) continue
        layer.removeLayer(marker)
        elements.delete(key)
      }
      for (const [key, { spot, longitude }] of visible) {
        const existing = elements.get(key)
        if (existing) {
          existing.setLatLng([spot.latitude, longitude])
          continue
        }
        const marker = leaflet.marker([spot.latitude, longitude], {
          icon: leaflet.divIcon({ className: 'tg-footprint-spot', iconSize: [44, 44] }),
          interactive: false,
          keyboard: false,
        }).addTo(layer)
        const element = marker.getElement()
        element?.setAttribute('role', 'button')
        element?.setAttribute('tabindex', '0')
        element?.setAttribute('aria-label', footprintSpot(spot.label, spot.photoIds.length))
        element?.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          showSpot({ spot, longitude: marker.getLatLng().lng, fromKeyboard: true })
        })
        elements.set(key, marker)
      }
    }

    if (fittedRef.current?.map === map) update()
    map.on('moveend', update)
    return () => {
      map.off('moveend', update)
      layer.remove()
    }
  }, [footprintSpot, getSpots, instance, mapRef, showSpot])

  const changeRange = (next: PhotoFootprintRange) => {
    setRange(next)
    onRangeChange?.(next)
  }

  const startCustomRange = () => {
    const start = getFootprintWindow(range, now)?.start
    const timestamps = photos.flatMap((photo) => getPhotoTimestamp(photo.takenAt) ?? [])
    const first = start ?? (timestamps.length > 0 ? Math.min(...timestamps) : now.getTime())
    changeRange({ from: formatFootprintDay(new Date(first)), to: formatFootprintDay(now) })
  }

  const dates: PhotoFootprintDates | null = typeof range === 'string' ? null : range

  const handleCardKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !openSpot) return
    event.stopPropagation()
    showSpot(null)
    spotElementsRef.current.get(openSpot.spot.key)?.getElement()?.focus({ preventScroll: true })
  }

  const handleCardBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget
    if (next && !event.currentTarget.contains(next)) showSpot(null)
  }

  return (
    <section className={classNames('tg-footprint', className)}>
      <header className="tg-footprint-bar">
        <div className="tg-footprint-heading">
          {heading ?? <h2>{t.footprintTitle}</h2>}
          <p aria-live="polite">{t.footprintSummary(visiblePhotos.length, placeCount)}</p>
        </div>

        <div aria-label={t.footprintRange} className="tg-footprint-range" role="group">
          {dates ? (
            <div className="tg-footprint-dates">
              <input
                aria-label={t.footprintFrom}
                max={dates.to || undefined}
                onChange={(event) => changeRange({ ...dates, from: event.target.value })}
                type="date"
                value={dates.from}
              />
              <span aria-hidden="true">–</span>
              <input
                aria-label={t.footprintTo}
                min={dates.from || undefined}
                onChange={(event) => changeRange({ ...dates, to: event.target.value })}
                type="date"
                value={dates.to}
              />
            </div>
          ) : null}
          <div className="tg-footprint-presets">
            {photoFootprintPresets.map((preset) => (
              <button
                aria-pressed={range === preset}
                key={preset}
                onClick={() => changeRange(preset)}
                type="button"
              >
                {t.footprintPresets[preset]}
              </button>
            ))}
            <button
              aria-pressed={Boolean(dates)}
              onClick={() => { if (!dates) startCustomRange() }}
              type="button"
            >
              {t.footprintCustom}
            </button>
          </div>
        </div>
      </header>

      <div className="tg-leaflet-map-shell tg-footprint-map">
        <div
          aria-label={t.photoLocations}
          className="tg-leaflet-map-canvas"
          ref={canvasRef}
          role="region"
        />
        {openSpot && instance ? (
          <PhotoFootprintCard
            cardRef={cardRef}
            getPhotoHref={getPhotoHref}
            key={openSpot.spot.key}
            locale={resolvedLocale}
            map={instance.map}
            onBlur={handleCardBlur}
            onKeyDown={handleCardKeyDown}
            onMouseEnter={cancelTimer}
            onMouseLeave={scheduleClose}
            openSpot={openSpot}
            photos={visiblePhotos}
          />
        ) : null}
        {points.length > 0 ? (
          <div className="tg-footprint-legend">
            <span>{t.footprintFewer}</span>
            <i aria-hidden="true" />
            <span>{t.footprintMore}</span>
          </div>
        ) : (
          <p className="tg-footprint-empty" role="status">{t.footprintEmpty}</p>
        )}
        {status === 'error' ? (
          <div className="tg-map-notice" role="alert">{t.mapError}</div>
        ) : null}
      </div>
    </section>
  )
}

type PhotoFootprintCardProps = {
  cardRef: RefObject<HTMLDivElement | null>
  getPhotoHref?: (photo: Photo) => string
  locale: string
  map: LeafletMap
  onBlur: (event: FocusEvent<HTMLDivElement>) => void
  onKeyDown: (event: KeyboardEvent) => void
  onMouseEnter: () => void
  onMouseLeave: () => void
  openSpot: OpenSpot
  photos: Photo[]
}

function PhotoFootprintCard({
  cardRef,
  getPhotoHref,
  locale,
  map,
  onBlur,
  onKeyDown,
  onMouseEnter,
  onMouseLeave,
  openSpot,
  photos,
}: PhotoFootprintCardProps) {
  const t = getTabiMessages(locale)
  const { spot, longitude, fromKeyboard } = openSpot
  const [expanded, setExpanded] = useState(false)
  const sideRef = useRef<'above' | 'below' | null>(null)
  const members = useMemo(() => {
    const ids = new Set(spot.photoIds)
    return sortPhotosByScore(photos.filter((photo) => ids.has(photo.id)))
  }, [photos, spot])
  const period = useMemo(() => {
    const timestamps = members.flatMap((photo) => getPhotoTimestamp(photo.takenAt) ?? [])
    if (timestamps.length === 0) return null
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
      .formatRange(Math.min(...timestamps), Math.max(...timestamps))
  }, [locale, members])

  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) return
    const size = map.getSize()
    const anchor = map.latLngToContainerPoint([spot.latitude, longitude])
    const above = anchor.y - cardGap - card.offsetHeight
    // Keep the side while expanding, so the card does not jump away from the pointer.
    sideRef.current ??= above >= cardMargin || anchor.y > size.y / 2 ? 'above' : 'below'
    const top = sideRef.current === 'above' ? above : anchor.y + cardGap
    const clamp = (value: number, length: number, available: number) =>
      Math.max(cardMargin, Math.min(value, available - length - cardMargin))
    card.style.left = `${clamp(anchor.x - card.offsetWidth / 2, card.offsetWidth, size.x)}px`
    card.style.top = `${clamp(top, card.offsetHeight, size.y)}px`
  }, [cardRef, expanded, longitude, map, spot])

  useEffect(() => {
    if (fromKeyboard) cardRef.current?.querySelector('a')?.focus({ preventScroll: true })
  }, [cardRef, fromKeyboard])

  useEffect(() => {
    if (!expanded) return
    // The button that had focus is gone; continue at the first photo it revealed.
    cardRef.current?.querySelectorAll('a')[collapsedPhotoCount - 1]?.focus({ preventScroll: true })
  }, [cardRef, expanded])

  const renderPhoto = (photo: Photo, content: ReactNode, photoClassName: string) =>
    getPhotoHref ? (
      <a className={photoClassName} href={getPhotoHref(photo)} key={photo.id} title={photo.title}>
        {content}
      </a>
    ) : (
      <div className={photoClassName} key={photo.id} title={photo.title}>{content}</div>
    )

  const single = members.length === 1 ? members[0] : null
  const takenAt = single ? formatPhotoDateTime(single.takenAt, locale) : null
  const shown = expanded || members.length <= collapsedPhotoCount
    ? members
    : members.slice(0, collapsedPhotoCount - 1)

  return (
    <div
      aria-label={t.footprintSpot(spot.label, members.length)}
      className={classNames('tg-footprint-card', single ? 'tg-footprint-card-single' : undefined)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      ref={cardRef}
      role="group"
    >
      {single ? renderPhoto(single, (
        <>
          <img
            alt={single.image.alt}
            decoding="async"
            sizes="240px"
            src={single.image.src}
            srcSet={single.image.srcSet}
            style={{ aspectRatio: `${single.image.width || 3} / ${single.image.height || 2}` }}
          />
          <strong>{single.title}</strong>
          <small>
            <span>{spot.label}</span>
            {takenAt ? <time dateTime={takenAt.dateTime}>{takenAt.display}</time> : null}
          </small>
        </>
      ), 'tg-footprint-photo') : (
        <>
          <header>
            <strong>{spot.label}</strong>
            {period ? <small>{period}</small> : null}
          </header>
          <div
            className={classNames(
              'tg-footprint-grid',
              // Two or four photos fill two columns; three would leave a gap.
              members.length === 2 || members.length === 4 ? 'tg-footprint-grid-pairs' : undefined,
            )}
          >
            {shown.map((photo) => renderPhoto(photo, (
              <img
                alt={photo.image.alt}
                decoding="async"
                loading="lazy"
                sizes="96px"
                src={photo.image.src}
                srcSet={photo.image.srcSet}
              />
            ), 'tg-footprint-thumb'))}
            {shown.length < members.length ? (
              <button
                aria-label={t.footprintShowAll(members.length - shown.length)}
                className="tg-footprint-thumb"
                onClick={() => setExpanded(true)}
                type="button"
              >
                +{members.length - shown.length}
              </button>
            ) : null}
          </div>
        </>
      )}
    </div>
  )
}
