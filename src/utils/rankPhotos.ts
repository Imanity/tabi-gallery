import type { Photo } from '../types'

/** Per-photo randomness stays stable when a filtered subset or its input order changes. */
export function createPhotoRandomValues(photos: readonly Pick<Photo, 'id'>[], seed: string) {
  return new Map(photos.map(photo => {
    let hash = 2166136261
    for (const character of `${seed}\0${photo.id}`) {
      hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
    }
    hash ^= hash >>> 16
    hash = Math.imul(hash, 0x85ebca6b)
    hash ^= hash >>> 13
    hash = Math.imul(hash, 0xc2b2ae35)
    hash ^= hash >>> 16
    return [photo.id, ((hash >>> 0) + 0.5) / 4294967296]
  }))
}

function getPhotoScore(photo: Photo) {
  const score = photo.aiReview?.score
  return typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100 ? score : null
}

/** Keep score differences meaningful, with at most two points of jitter per photo. */
export function rankPhotosByScore(photos: readonly Photo[], randomValues: ReadonlyMap<string, number>) {
  const ranks = new Map(photos.map(photo => {
    const score = getPhotoScore(photo) ?? 60
    const value = randomValues.get(photo.id)
    const random = typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5
    return [photo.id, score + (random - 0.5) * 4]
  }))
  return [...photos].sort((left, right) =>
    ranks.get(right.id)! - ranks.get(left.id)! || left.id.localeCompare(right.id),
  )
}

/** Strict descending score order, independent of randomness; unrated photos come last. */
export function sortPhotosByScore(photos: readonly Photo[]) {
  return [...photos].sort((left, right) => {
    const leftScore = getPhotoScore(left)
    const rightScore = getPhotoScore(right)
    if (leftScore === null && rightScore !== null) return 1
    if (rightScore === null && leftScore !== null) return -1
    return (rightScore ?? 0) - (leftScore ?? 0) || left.id.localeCompare(right.id)
  })
}
