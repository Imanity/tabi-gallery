import { useMemo, useState } from 'react'
import type { Photo, PhotoSearchState } from '../types'
import { filterPhotos, getPhotoFacets } from '../utils/filterPhotos'

const emptySearch: PhotoSearchState = {
  query: '',
  selectedTags: [],
  selectedPhotoIds: [],
}

const toggleValue = (values: string[], value: string) =>
  values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value]

export function usePhotoSearch(
  photos: Photo[],
  initialSearch: Partial<PhotoSearchState> = {},
) {
  const [search, setSearch] = useState<PhotoSearchState>(() => ({
    query: initialSearch.query || '',
    selectedPhotoIds: [...new Set(initialSearch.selectedPhotoIds || [])],
    selectedTags: [...new Set(initialSearch.selectedTags || [])],
  }))

  const facets = useMemo(() => getPhotoFacets(photos), [photos])
  const results = useMemo(() => filterPhotos(photos, search), [photos, search])

  return {
    facets,
    results,
    search,
    clearMapSelection: () =>
      setSearch((current) => ({
        ...current,
        selectedPhotoIds: [],
      })),
    clearSearch: () => setSearch(emptySearch),
    clearTags: () =>
      setSearch((current) => ({
        ...current,
        selectedTags: [],
      })),
    setQuery: (query: string) =>
      setSearch((current) => ({
        ...current,
        query,
      })),
    toggleTag: (tag: string) =>
      setSearch((current) => ({
        ...current,
        selectedTags: toggleValue(current.selectedTags, tag),
      })),
    selectMapPhotos: (photoIds: string[]) =>
      setSearch((current) => ({
        ...current,
        selectedPhotoIds: [...new Set(photoIds)],
      })),
  }
}
