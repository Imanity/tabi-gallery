import assert from 'node:assert/strict'
import test from 'node:test'
import { createPhotoRandomValues, rankPhotosByScore, sortPhotosByScore } from '../src/utils/rankPhotos.ts'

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

test('default ranking varies nearby scores while preserving clear score advantages', () => {
  const nearby = [
    { id: 'top', aiReview: { score: 88 } },
    { id: 'higher', aiReview: { score: 82 } },
    { id: 'lower', aiReview: { score: 80 } },
    { id: 'low', aiReview: { score: 70 } },
  ]
  let higherFirst = 0
  const orders = new Set()
  for (let index = 0; index < 2000; index += 1) {
    const ranked = rankPhotosByScore(nearby, createPhotoRandomValues(nearby, `seed-${index}`))
    assert.equal(ranked[0].id, 'top')
    assert.equal(ranked[ranked.length - 1].id, 'low')
    if (ranked[1].id === 'higher') higherFirst += 1
    orders.add(ranked.map(photo => photo.id).join(','))
  }
  assert.ok(higherFirst > 1500 && higherFirst < 1950)
  assert.equal(orders.size, 2)
})

test('equal scores shuffle across seeds and unrated photos use a neutral default score', () => {
  const equal = [{ id: 'a', aiReview: { score: 80 } }, { id: 'b', aiReview: { score: 80 } }]
  const orders = new Set(Array.from({ length: 50 }, (_, index) =>
    rankPhotosByScore(equal, createPhotoRandomValues(equal, String(index))).map(photo => photo.id).join(','),
  ))
  assert.equal(orders.size, 2)
  assert.deepEqual(rankPhotosByScore(photos, new Map()).map(photo => photo.id), ['high', 'medium', 'unrated', 'low'])
})

test('strict score sorting is descending, deterministic for ties, and places missing or invalid scores last', () => {
  const mixed = [
    { id: 'unrated' }, { id: 'zero', aiReview: { score: 0 } },
    { id: 'z-tie', aiReview: { score: 82 } }, { id: 'fraction', aiReview: { score: 81.5 } },
    { id: 'a-tie', aiReview: { score: 82 } }, { id: 'top', aiReview: { score: 88 } },
    { id: 'invalid', aiReview: { score: NaN } },
  ]
  const original = [...mixed]
  const expected = ['top', 'a-tie', 'z-tie', 'fraction', 'zero', 'invalid', 'unrated']
  assert.deepEqual(sortPhotosByScore(mixed).map(photo => photo.id), expected)
  assert.deepEqual(sortPhotosByScore([...mixed].reverse()).map(photo => photo.id), expected)
  assert.deepEqual(mixed, original)
  assert.deepEqual(sortPhotosByScore([]), [])
})
