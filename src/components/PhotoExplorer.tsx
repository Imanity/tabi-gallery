import { PhotoMasonry } from './PhotoMasonry'
import { PhotoMapFilter } from './PhotoMapFilter'
import { PhotoTagFilter } from './PhotoTagFilter'
import { usePhotoSearch } from '../hooks/usePhotoSearch'
import type { Photo } from '../types'
import { classNames } from '../utils/classNames'

export type PhotoExplorerProps = {
  className?: string
  getPhotoHref?: (photo: Photo) => string
  googleMapsApiKey?: string
  photos: Photo[]
}

export function PhotoExplorer({
  className,
  getPhotoHref,
  googleMapsApiKey,
  photos,
}: PhotoExplorerProps) {
  const {
    clearLocations,
    clearSearch,
    clearTags,
    facets,
    results,
    search,
    toggleLocation,
    toggleTag,
  } = usePhotoSearch(photos)

  return (
    <section className={classNames('tg-explorer', className)} aria-label="照片浏览器">
      <div className="tg-explorer-main">
        <div className="tg-results-heading">
          <p className="tg-count">
            <strong>{results.length}</strong> / {photos.length} 张照片
          </p>
          {results.length !== photos.length ? (
            <button className="tg-text-button" onClick={clearSearch} type="button">
              清除全部筛选
            </button>
          ) : null}
        </div>
        <PhotoMasonry getPhotoHref={getPhotoHref} photos={results} />
      </div>

      <aside className="tg-explorer-sidebar" aria-label="照片筛选">
        <PhotoTagFilter
          onClear={clearTags}
          onToggle={toggleTag}
          selectedTags={search.selectedTags}
          tags={facets.tags}
        />
        <PhotoMapFilter
          apiKey={googleMapsApiKey}
          onClear={clearLocations}
          onToggleLocation={toggleLocation}
          photos={photos}
          selectedLocations={search.selectedLocations}
        />
      </aside>
    </section>
  )
}
