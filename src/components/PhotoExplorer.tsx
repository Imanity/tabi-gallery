import { useState } from 'react'
import { PhotoMap } from './PhotoMap'
import { PhotoMasonry } from './PhotoMasonry'
import { usePhotoSearch } from '../hooks/usePhotoSearch'
import type { GalleryViewMode, Photo } from '../types'

type PhotoExplorerProps = {
  photos: Photo[]
  initialView?: GalleryViewMode
}

export function PhotoExplorer({ photos, initialView = 'masonry' }: PhotoExplorerProps) {
  const [view, setView] = useState<GalleryViewMode>(initialView)
  const {
    clearSearch,
    facets,
    results,
    search,
    setQuery,
    toggleLocation,
    toggleTag,
  } = usePhotoSearch(photos)

  return (
    <section className="tg-explorer" aria-label="照片浏览器">
      <div className="tg-toolbar">
        <label className="tg-search">
          <span>Search</span>
          <input
            onChange={(event) => setQuery(event.target.value)}
            placeholder="标题、地点、标签"
            type="search"
            value={search.query}
          />
        </label>

        <div className="tg-segmented" aria-label="视图切换">
          <button
            aria-pressed={view === 'masonry'}
            onClick={() => setView('masonry')}
            type="button"
          >
            瀑布流
          </button>
          <button
            aria-pressed={view === 'map'}
            onClick={() => setView('map')}
            type="button"
          >
            地图
          </button>
        </div>

        <button className="tg-clear" onClick={clearSearch} type="button">
          清空
        </button>
      </div>

      <div className="tg-filters" aria-label="照片筛选">
        <div>
          <p>Tags</p>
          <div className="tg-chip-row">
            {facets.tags.map((tag) => (
              <button
                aria-pressed={search.selectedTags.includes(tag)}
                className="tg-filter-chip"
                key={tag}
                onClick={() => toggleTag(tag)}
                type="button"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p>Locations</p>
          <div className="tg-chip-row">
            {facets.locations.map((location) => (
              <button
                aria-pressed={search.selectedLocations.includes(location)}
                className="tg-filter-chip"
                key={location}
                onClick={() => toggleLocation(location)}
                type="button"
              >
                {location}
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="tg-count">{results.length} / {photos.length} photos</p>

      {view === 'masonry' ? <PhotoMasonry photos={results} /> : <PhotoMap photos={results} />}
    </section>
  )
}
