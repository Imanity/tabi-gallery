import { useMemo } from 'react'
import { getTabiMessages, useTabiLocale } from '../i18n'
import type { Photo, PhotoMapOptions } from '../types'
import { classNames } from '../utils/classNames'
import { getPhotoMapPoints } from '../utils/photoMap'
import { LeafletMapCanvas } from './LeafletMapCanvas'

export type PhotoMapProps = {
  mapOptions?: PhotoMapOptions
  className?: string
  locale?: string
  photos: Photo[]
}

export function PhotoMap({ className, locale, mapOptions, photos }: PhotoMapProps) {
  const resolvedLocale = useTabiLocale(locale)
  const t = getTabiMessages(resolvedLocale)
  const locatedPhotos = useMemo(
    () => photos.filter((photo) => photo.location),
    [photos],
  )
  const mapPoints = useMemo(() => getPhotoMapPoints(locatedPhotos), [locatedPhotos])

  if (locatedPhotos.length === 0) {
    return <p className="tg-empty">{t.noMapResults}</p>
  }

  return (
    <div className={classNames('tg-map-shell', className)}>
      <LeafletMapCanvas
        mapOptions={mapOptions}
        ariaLabel={t.photoLocations}
        className="tg-map-canvas"
        locale={resolvedLocale}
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
