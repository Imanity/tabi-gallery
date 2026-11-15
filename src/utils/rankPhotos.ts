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

/** An exponential race gives a weighted permutation without duplicate photos. */
export function rankPhotosByScore(photos: readonly Photo[], randomValues: ReadonlyMap<string, number>) {
  const ranks = new Map(photos.map(photo => {
    const score = photo.aiReview?.score
    const effectiveScore = typeof score === 'number' && Number.isFinite(score)
      ? Math.min(100, Math.max(0, score)) : 60
    const weight = Math.exp((effectiveScore - 60) / 18)
    const random = Math.min(1 - Number.EPSILON, Math.max(Number.EPSILON, randomValues.get(photo.id) ?? 0.5))
    return [photo.id, -Math.log(random) / weight]
  }))
  return [...photos].sort((left, right) =>
    ranks.get(left.id)! - ranks.get(right.id)! || left.id.localeCompare(right.id),
  )
}
