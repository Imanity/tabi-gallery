import { useMemo, useState } from 'react'
import type { Photo, PhotoSearchState } from '../types'
import { filterPhotos, getPhotoFacets } from '../utils/filterPhotos'

const initialSearch: PhotoSearchState = {
  query: '',
  selectedTags: [],
  selectedLocations: [],
}

const toggleValue = (values: string[], value: string) =>
  values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value]

export function usePhotoSearch(photos: Photo[]) {
  const [search, setSearch] = useState<PhotoSearchState>(initialSearch)

  const facets = useMemo(() => getPhotoFacets(photos), [photos])
  const results = useMemo(() => filterPhotos(photos, search), [photos, search])

  return {
    facets,
    results,
    search,
    clearLocations: () =>
      setSearch((current) => ({
        ...current,
        selectedLocations: [],
      })),
    clearSearch: () => setSearch(initialSearch),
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
    toggleLocation: (location: string) =>
      setSearch((current) => ({
        ...current,
        selectedLocations: toggleValue(current.selectedLocations, location),
      })),
  }
}
