import { useMemo } from 'react'
import type { Photo } from '../types'
import { classNames } from '../utils/classNames'
import { GoogleMapCanvas } from './GoogleMapCanvas'

export type PhotoMapProps = {
  apiKey?: string
  className?: string
  photos: Photo[]
}

export function PhotoMap({ apiKey, className, photos }: PhotoMapProps) {
  const locatedPhotos = useMemo(
    () => photos.filter((photo) => photo.location),
    [photos],
  )
  const mapPoints = useMemo(() => {
    const locations = new Map<string, (typeof locatedPhotos)[number]>()

    for (const photo of locatedPhotos) {
      if (photo.location && !locations.has(photo.location.label)) {
        locations.set(photo.location.label, photo)
      }
    }

    return Array.from(locations.values()).map((photo) => ({
      key: photo.location!.label,
      label: photo.location!.label,
      latitude: photo.location!.latitude,
      longitude: photo.location!.longitude,
    }))
  }, [locatedPhotos])

  if (locatedPhotos.length === 0) {
    return <p className="tg-empty">当前结果没有可显示在地图上的位置信息。</p>
  }

  return (
    <div className={classNames('tg-map-shell', className)}>
      <GoogleMapCanvas
        apiKey={apiKey}
        ariaLabel="照片地点分布"
        className="tg-map-canvas"
        points={mapPoints}
      />

      <div className="tg-map-list">
        {locatedPhotos.map((photo) => (
          <article key={photo.id}>
            <h3>{photo.title}</h3>
            <p>{photo.location?.label}</p>
            <small>
              {photo.location?.latitude.toFixed(4)}, {photo.location?.longitude.toFixed(4)}
            </small>
          </article>
        ))}
      </div>
    </div>
  )
}
