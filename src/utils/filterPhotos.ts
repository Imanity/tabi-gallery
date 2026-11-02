import type { Photo, PhotoSearchState } from '../types'

const normalize = (value: string) => value.trim().toLowerCase()

export function filterPhotos(photos: Photo[], search: PhotoSearchState) {
  const query = normalize(search.query)
  const tagSet = new Set(search.selectedTags)
  const photoIdSet = new Set(search.selectedPhotoIds)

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
    const matchesMapSelection = photoIdSet.size === 0 || photoIdSet.has(photo.id)

    return matchesQuery && matchesTags && matchesMapSelection
  })
}

export function getPhotoFacets(photos: Photo[]) {
  const tagCounts = new Map<string, number>()
  const locations = new Set<string>()

  photos.forEach((photo) => {
    new Set(photo.tags).forEach((tag) => {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    })

    if (photo.location) {
      locations.add(photo.location.label)
    }
  })

  return {
    tags: Array.from(tagCounts.keys())
      .sort()
      .sort((left, right) => tagCounts.get(right)! - tagCounts.get(left)!),
    locations: Array.from(locations).sort(),
  }
}
