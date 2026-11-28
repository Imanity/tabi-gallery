import { PhotoMasonry } from './PhotoMasonry'
import { PhotoMapFilter } from './PhotoMapFilter'
import { PhotoTagFilter } from './PhotoTagFilter'
import { usePhotoSearch } from '../hooks/usePhotoSearch'
import type { Photo, PhotoMapOptions } from '../types'
import { getTabiMessages, useTabiLocale } from '../i18n'
import { classNames } from '../utils/classNames'

export type PhotoExplorerProps = {
  className?: string
  getPhotoHref?: (photo: Photo) => string
  locale?: string
  mapOptions?: PhotoMapOptions
  photos: Photo[]
}

export function PhotoExplorer({
  className,
  getPhotoHref,
  locale,
  mapOptions,
  photos,
}: PhotoExplorerProps) {
  const resolvedLocale = useTabiLocale(locale)
  const t = getTabiMessages(resolvedLocale)
  const {
    clearMapSelection,
    clearSearch,
    clearTags,
    facets,
    results,
    search,
    selectMapPhotos,
    toggleTag,
  } = usePhotoSearch(photos)

  return (
    <section className={classNames('tg-explorer', className)} aria-label={t.photoBrowser}>
      <div className="tg-explorer-main">
        <div className="tg-results-heading">
          <p className="tg-count">
            <strong>{results.length}</strong> {t.photoTotal(photos.length)}
          </p>
          {results.length !== photos.length ? (
            <button className="tg-text-button" onClick={clearSearch} type="button">
              {t.clearAllFilters}
            </button>
          ) : null}
        </div>
        <PhotoMasonry getPhotoHref={getPhotoHref} locale={resolvedLocale} photos={results} />
      </div>

      <aside className="tg-explorer-sidebar" aria-label={t.photoFilters}>
        <PhotoMapFilter
          locale={resolvedLocale}
          mapOptions={mapOptions}
          onClear={clearMapSelection}
          onSelectPhotos={selectMapPhotos}
          photos={photos}
          selectedPhotoIds={search.selectedPhotoIds}
        />
        <PhotoTagFilter
          locale={resolvedLocale}
          onClear={clearTags}
          onToggle={toggleTag}
          selectedTags={search.selectedTags}
          tags={facets.tags}
        />
      </aside>
    </section>
  )
}
