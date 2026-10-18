import { useMemo } from 'react'
import type { Photo, PhotoLocation } from '../types'
import { classNames } from '../utils/classNames'
import { GoogleMapCanvas } from './GoogleMapCanvas'

type LocationGroup = {
  count: number
  location: PhotoLocation
}

export type PhotoMapFilterProps = {
  apiKey?: string
  className?: string
  emptyMessage?: string
  onClear?: () => void
  onToggleLocation: (location: string) => void
  photos: Photo[]
  selectedLocations: string[]
  title?: string
}

function getLocationGroups(photos: Photo[]) {
  const groups = new Map<string, LocationGroup>()

  for (const photo of photos) {
    if (!photo.location) {
      continue
    }

    const current = groups.get(photo.location.label)

    if (current) {
      current.count += 1
    } else {
      groups.set(photo.location.label, {
        count: 1,
        location: photo.location,
      })
    }
  }

  return Array.from(groups.values()).sort((a, b) =>
    a.location.label.localeCompare(b.location.label),
  )
}

export function PhotoMapFilter({
  apiKey,
  className,
  emptyMessage = '暂无带位置信息的照片',
  onClear,
  onToggleLocation,
  photos,
  selectedLocations,
  title = '按地点浏览',
}: PhotoMapFilterProps) {
  const groups = useMemo(() => getLocationGroups(photos), [photos])
  const mapPoints = useMemo(
    () =>
      groups.map(({ location }) => ({
        key: location.label,
        label: location.label,
        latitude: location.latitude,
        longitude: location.longitude,
      })),
    [groups],
  )

  return (
    <section className={classNames('tg-filter-panel', 'tg-map-filter', className)}>
      <header className="tg-filter-heading">
        <div>
          <p>Map</p>
          <h2>{title}</h2>
        </div>
        {onClear && selectedLocations.length > 0 ? (
          <button className="tg-text-button" onClick={onClear} type="button">
            清除
          </button>
        ) : null}
      </header>

      {groups.length > 0 ? (
        <>
          <GoogleMapCanvas
            apiKey={apiKey}
            ariaLabel="照片地点分布"
            className="tg-map-filter-canvas"
            onSelect={onToggleLocation}
            points={mapPoints}
            selectedKeys={selectedLocations}
          />

          <div className="tg-location-options">
            {groups.map(({ count, location }) => (
              <button
                aria-pressed={selectedLocations.includes(location.label)}
                key={location.label}
                onClick={() => onToggleLocation(location.label)}
                type="button"
              >
                <span>
                  <strong>{location.label}</strong>
                  {location.country ? <small>{location.country}</small> : null}
                </span>
                <span>{count}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="tg-empty tg-filter-empty">{emptyMessage}</p>
      )}
    </section>
  )
}
