import assert from 'node:assert/strict'
import test from 'node:test'
import { createPhotoRandomValues, rankPhotosByScore } from '../src/utils/rankPhotos.ts'

const photos = [
  { id: 'high', aiReview: { score: 90 } },
  { id: 'medium', aiReview: { score: 65 } },
  { id: 'low', aiReview: { score: 35 } },
  { id: 'unrated' },
]

test('a seed preserves ranking through filtering and input order changes, without duplicates', () => {
  const values = createPhotoRandomValues(photos, 'session-one')
  const ranked = rankPhotosByScore(photos, values)
  assert.deepEqual(rankPhotosByScore([...photos].reverse(), values), ranked)
  assert.deepEqual(rankPhotosByScore(photos.slice(1), createPhotoRandomValues(photos.slice(1), 'session-one')), ranked.filter(photo => photo.id !== 'high'))
  assert.equal(new Set(ranked.map(photo => photo.id)).size, photos.length)
  assert.deepEqual(photos.map(photo => photo.id), ['high', 'medium', 'low', 'unrated'])
})

test('high scores lead more often, while low and unrated photos retain exposure', () => {
  const firsts = { high: 0, medium: 0, low: 0, unrated: 0 }
  const orders = new Set()
  for (let index = 0; index < 2000; index += 1) {
    const ranked = rankPhotosByScore(photos, createPhotoRandomValues(photos, `seed-${index}`))
    firsts[ranked[0].id] += 1
    orders.add(ranked.map(photo => photo.id).join(','))
  }
  assert.ok(firsts.high > firsts.medium * 2)
  assert.ok(firsts.medium > firsts.low)
  assert.ok(firsts.low > 0)
  assert.ok(firsts.unrated > 0)
  assert.ok(orders.size > 8)
})
