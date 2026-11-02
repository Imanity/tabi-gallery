import assert from 'node:assert/strict'
import test from 'node:test'
import { createPhotoMapIndex, getPhotoMapPoints } from '../src/utils/photoMap.ts'
import { filterPhotos } from '../src/utils/filterPhotos.ts'

const photo = (id, latitude, longitude, label = id, country = 'Japan') => ({
  id,
  title: id,
  tags: [],
  image: { src: `/${id}.jpg`, alt: id, width: 400, height: 300 },
  location: { label, latitude, longitude, country },
})
const photos = [
  photo('tokyo', 35.6764, 139.65, 'Same label'),
  photo('tokyo-nearby', 35.6765, 139.6501, 'Different label'),
  photo('kyoto', 35.0116, 135.7681, 'Same label'),
  photo('beijing', 39.9042, 116.4074, 'Beijing', 'China'),
]
const ids = (markers) => markers.flatMap((marker) => marker.photoIds).sort()

test('map locations use exact coordinates instead of place labels', () => {
  const points = getPhotoMapPoints([
    ...photos,
    photo('tokyo-copy', 35.6764, 139.65, 'Another description'),
  ])
  assert.equal(points.length, 4)
  assert.deepEqual(points.find((point) => point.photoIds.includes('tokyo')).photoIds,
    ['tokyo', 'tokyo-copy'])
  assert.ok(points.some((point) => point.photoIds.includes('kyoto')))
})

test('world view has one marker for each known country and counts all member photos', () => {
  const getMarkers = createPhotoMapIndex(getPhotoMapPoints(photos), 19)
  for (const zoom of [0, 1, 2, 3]) {
    const markers = getMarkers(zoom)
    assert.equal(markers.length, 2)
    assert.ok(markers.every((marker) => marker.kind === 'country'))
    assert.deepEqual(markers.find((marker) => marker.country === 'Japan').photoIds.sort(),
      ['kyoto', 'tokyo', 'tokyo-nearby'])
    assert.equal(markers.find((marker) => marker.country === 'Japan').locationCount, 3)
  }
})

test('only single-photo markers carry previews at every zoom level', () => {
  const getMarkers = createPhotoMapIndex(getPhotoMapPoints([
    ...photos,
    photo('tokyo-copy', 35.6764, 139.65, 'Another description'),
  ]), 19)
  for (let zoom = 0; zoom <= 19; zoom += 1) {
    for (const marker of getMarkers(zoom)) {
      assert.equal(Boolean(marker.preview), marker.photoIds.length === 1)
      if (marker.preview) {
        assert.equal(marker.preview.src, `/${marker.photoIds[0]}.jpg`)
        assert.equal(marker.preview.alt, marker.photoIds[0])
      }
    }
  }
})

test('nearby differently named locations cluster by distance and split as zoom increases', () => {
  const getMarkers = createPhotoMapIndex(getPhotoMapPoints(photos), 19)
  const markers = getMarkers(12)
  const tokyo = markers.find((marker) => marker.photoIds.includes('tokyo'))
  assert.equal(tokyo.kind, 'cluster')
  assert.deepEqual(tokyo.photoIds.sort(), ['tokyo', 'tokyo-nearby'])
  assert.ok(!tokyo.photoIds.includes('kyoto'))
  assert.equal(getMarkers(19).length, 4)
  assert.ok(getMarkers(19).every((marker) => marker.kind === 'point'))
})

test('maximum zoom retains exact coordinates and does not merge very close locations', () => {
  const close = [photo('a', 35, 139), photo('b', 35.000000001, 139.000000001)]
  const getMarkers = createPhotoMapIndex(getPhotoMapPoints(close), 19)
  assert.equal(getMarkers(18).length, 1)
  const markers = getMarkers(19)
  assert.equal(markers.length, 2)
  assert.equal(markers.find((marker) => marker.photoIds[0] === 'b').longitude, 139.000000001)
})

test('cluster labels contain place names only, with a short preview for many names', () => {
  const nearby = Array.from({ length: 5 }, (_, index) =>
    photo(`place-${index}`, 35 + index * 0.00001, 139, `Place ${index}`))
  const getMarkers = createPhotoMapIndex(getPhotoMapPoints(nearby), 19)
  const cluster = getMarkers(8)[0]
  assert.equal(cluster.kind, 'cluster')
  const names = cluster.label.replace(/…$/, '').split('、')
  assert.equal(names.length, 3)
  assert.ok(names.every((name) => nearby.some((item) => item.location.label === name)))
  assert.ok(cluster.label.endsWith('…'))
  assert.equal(getMarkers(0)[0].label, 'Japan')
})

test('custom maximum zoom also disables spatial clustering at its final level', () => {
  const getMarkers = createPhotoMapIndex(getPhotoMapPoints(photos), 5)
  assert.equal(getMarkers(5).length, 4)
  assert.ok(getMarkers(5).every((marker) => marker.kind === 'point'))
})

test('nearby points from different countries are kept separate', () => {
  const getMarkers = createPhotoMapIndex(getPhotoMapPoints([
    photo('border-a', 1, 103, 'Border', 'A'),
    photo('border-b', 1.00001, 103.00001, 'Border', 'B'),
  ]), 19)
  assert.equal(getMarkers(5).length, 2)
  assert.equal(getMarkers(0).length, 2)
})

test('missing country metadata does not combine unrelated places into one country', () => {
  const getMarkers = createPhotoMapIndex(getPhotoMapPoints([
    photo('unknown-a', 0, 0, 'Unknown', ''),
    photo('unknown-b', 0, 170, 'Unknown', ''),
  ]), 19)
  assert.equal(getMarkers(0).length, 2)
  assert.ok(getMarkers(0).every((marker) => marker.kind !== 'country'))
})

test('country center respects the date line; detail queries can cross it', () => {
  const points = getPhotoMapPoints([
    photo('east', 10, 179.5, 'East', 'Islands'),
    photo('west', 10, -179.5, 'West', 'Islands'),
  ])
  const getMarkers = createPhotoMapIndex(points, 19)
  assert.ok(Math.abs(getMarkers(0)[0].longitude) > 179)
  assert.deepEqual(ids(getMarkers(19, [179, 9, 181, 11])), ['east', 'west'])
})

test('all zoom levels preserve every photo exactly once', () => {
  const points = getPhotoMapPoints([...photos, photo('coincident', 35.6764, 139.65)])
  const getMarkers = createPhotoMapIndex(points, 19)
  let count = 0
  for (let zoom = 0; zoom <= 19; zoom += 1) {
    const markers = getMarkers(zoom)
    assert.deepEqual(ids(markers), ['beijing', 'coincident', 'kyoto', 'tokyo', 'tokyo-nearby'])
    assert.ok(markers.length >= count)
    count = markers.length
  }
})

test('invalid coordinates and photos without a location do not enter the index', () => {
  const valid = photo('valid', 35, 139)
  const missing = { ...valid, id: 'missing', location: undefined }
  const points = getPhotoMapPoints([
    valid, missing, photo('nan', NaN, 0), photo('latitude', 95, 0), photo('longitude', 0, 181),
  ])
  assert.equal(points.length, 1)
  assert.equal(createPhotoMapIndex([], 19)(0).length, 0)
})

test('map filters match member photo IDs, without expanding to other same-label locations', () => {
  const search = { query: '', selectedTags: [], selectedPhotoIds: ['tokyo'] }
  assert.deepEqual(filterPhotos(photos, search).map((item) => item.id), ['tokyo'])
  assert.deepEqual(filterPhotos(photos, { ...search, selectedPhotoIds: ['kyoto'] }).map((item) => item.id), ['kyoto'])
  assert.equal(filterPhotos(photos, { ...search, selectedPhotoIds: [] }).length, photos.length)
  assert.equal(filterPhotos(photos, { ...search, selectedTags: ['absent'] }).length, 0)
})
