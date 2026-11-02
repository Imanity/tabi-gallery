import { useMemo } from 'react'
import type { Photo, PhotoMapOptions } from '../types'
import { classNames } from '../utils/classNames'
import { getPhotoMapPoints } from '../utils/photoMap'
import { LeafletMapCanvas } from './LeafletMapCanvas'

export type PhotoMapFilterProps = {
  mapOptions?: PhotoMapOptions
  className?: string
  emptyMessage?: string
  onClear?: () => void
  onSelectPhotos: (photoIds: string[]) => void
  photos: Photo[]
  selectedPhotoIds: string[]
  title?: string
}

export function PhotoMapFilter({
  className,
  emptyMessage = '暂无带位置信息的照片',
  mapOptions,
  onClear,
  onSelectPhotos,
  photos,
  selectedPhotoIds,
  title = 'Map',
}: PhotoMapFilterProps) {
  const mapPoints = useMemo(() => getPhotoMapPoints(photos), [photos])

  return (
    <section className={classNames('tg-filter-panel', 'tg-map-filter', className)}>
      <header className="tg-filter-heading">
        <h2>{title}</h2>
        {onClear && selectedPhotoIds.length > 0 ? (
          <button className="tg-text-button" onClick={onClear} type="button">
            清除
          </button>
        ) : null}
      </header>

      {mapPoints.length > 0 ? (
        <LeafletMapCanvas
          mapOptions={mapOptions}
          ariaLabel="照片地点分布"
          className="tg-map-filter-canvas"
          onSelect={onSelectPhotos}
          points={mapPoints}
          selectedPhotoIds={selectedPhotoIds}
        />
      ) : (
        <p className="tg-empty tg-filter-empty">{emptyMessage}</p>
      )}
    </section>
  )
}
