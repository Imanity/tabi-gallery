import assert from 'node:assert/strict'
import test from 'node:test'
import { getPhotoFacets } from '../src/utils/filterPhotos.ts'

test('tag popularity counts photos once per tag, with names breaking ties', () => {
  const photos = [
    { tags: ['portrait', 'portrait', 'portrait', 'portrait', 'night'], location: { label: 'Z' } },
    { tags: ['city', 'night'], location: { label: 'A' } },
    { tags: ['city', 'night'] },
    { tags: ['city', 'travel'], location: { label: 'Z' } },
  ]
  const expected = { tags: ['city', 'night', 'portrait', 'travel'], locations: ['A', 'Z'] }
  assert.deepEqual(getPhotoFacets(photos), expected)
  assert.deepEqual(getPhotoFacets([...photos].reverse()), expected)
})

test('empty galleries have no tag or location facets', () => {
  assert.deepEqual(getPhotoFacets([]), { tags: [], locations: [] })
  assert.deepEqual(getPhotoFacets([{ tags: [] }]), { tags: [], locations: [] })
})
