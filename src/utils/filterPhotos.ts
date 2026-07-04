import type { Photo, PhotoSearchState } from '../types'

const normalize = (value: string) => value.trim().toLowerCase()

export function filterPhotos(photos: Photo[], search: PhotoSearchState) {
  const query = normalize(search.query)
  const tagSet = new Set(search.selectedTags)
  const locationSet = new Set(search.selectedLocations)

  return photos.filter((photo) => {
    const searchableText = normalize(
      [
        photo.title,
        photo.description,
        photo.takenAt,
        photo.location?.label,
        photo.location?.country,
        photo.location?.region,
        ...photo.tags,
      ]
        .filter(Boolean)
        .join(' '),
    )

    const matchesQuery = query.length === 0 || searchableText.includes(query)
    const matchesTags =
      tagSet.size === 0 || photo.tags.some((tag) => tagSet.has(tag))
    const matchesLocations =
      locationSet.size === 0 ||
      (photo.location ? locationSet.has(photo.location.label) : false)

    return matchesQuery && matchesTags && matchesLocations
  })
}

export function getPhotoFacets(photos: Photo[]) {
  const tags = new Set<string>()
  const locations = new Set<string>()

  photos.forEach((photo) => {
    photo.tags.forEach((tag) => tags.add(tag))

    if (photo.location) {
      locations.add(photo.location.label)
    }
  })

  return {
    tags: Array.from(tags).sort(),
    locations: Array.from(locations).sort(),
  }
}
