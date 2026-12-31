import { useMemo, type ReactNode } from 'react'
import { getTabiMessages, useTabiLocale } from '../i18n'
import type { Photo, PhotoMapOptions } from '../types'
import { classNames } from '../utils/classNames'
import { getPhotoMapPoints } from '../utils/photoMap'
import { LeafletMapCanvas } from './LeafletMapCanvas'

export type PhotoMapFilterProps = {
  /** Extra controls in the heading, such as a link to a page with `PhotoFootprint`. */
  actions?: ReactNode
  mapOptions?: PhotoMapOptions
  className?: string
  emptyMessage?: string
  /** Defaults to `<html lang>`; zh-CN, en and ja are built in. */
  locale?: string
  onClear?: () => void
  onSelectPhotos: (photoIds: string[]) => void
  photos: Photo[]
  selectedPhotoIds: string[]
  title?: string
}

export function PhotoMapFilter({
  actions,
  className,
  emptyMessage,
  locale,
  mapOptions,
  onClear,
  onSelectPhotos,
  photos,
  selectedPhotoIds,
  title,
}: PhotoMapFilterProps) {
  const resolvedLocale = useTabiLocale(locale)
  const t = getTabiMessages(resolvedLocale)
  const mapPoints = useMemo(() => getPhotoMapPoints(photos), [photos])

  return (
    <section className={classNames('tg-filter-panel', 'tg-map-filter', className)}>
      <header className="tg-filter-heading">
        <h2>{title ?? t.mapTitle}</h2>
        {onClear && selectedPhotoIds.length > 0 ? (
          <button className="tg-text-button" onClick={onClear} type="button">
            {t.clear}
          </button>
        ) : null}
        {actions}
      </header>

      {mapPoints.length > 0 ? (
        <LeafletMapCanvas
          mapOptions={mapOptions}
          ariaLabel={t.photoLocations}
          className="tg-map-filter-canvas"
          locale={resolvedLocale}
          onSelect={onSelectPhotos}
          points={mapPoints}
          selectedPhotoIds={selectedPhotoIds}
        />
      ) : (
        <p className="tg-empty tg-filter-empty">{emptyMessage ?? t.noLocatedPhotos}</p>
      )}
    </section>
  )
}
