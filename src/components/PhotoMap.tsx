import { useMemo } from 'react'
import type { Photo, PhotoMapOptions } from '../types'
import { classNames } from '../utils/classNames'
import { getPhotoMapPoints } from '../utils/photoMap'
import { LeafletMapCanvas } from './LeafletMapCanvas'

export type PhotoMapProps = {
  mapOptions?: PhotoMapOptions
  className?: string
  photos: Photo[]
}

export function PhotoMap({ className, mapOptions, photos }: PhotoMapProps) {
  const locatedPhotos = useMemo(
    () => photos.filter((photo) => photo.location),
    [photos],
  )
  const mapPoints = useMemo(() => getPhotoMapPoints(locatedPhotos), [locatedPhotos])

  if (locatedPhotos.length === 0) {
    return <p className="tg-empty">当前结果没有可显示在地图上的位置信息。</p>
  }

  return (
    <div className={classNames('tg-map-shell', className)}>
      <LeafletMapCanvas
        mapOptions={mapOptions}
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
