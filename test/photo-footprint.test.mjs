import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatFootprintDay,
  getFootprintWindow,
  isInFootprintWindow,
  parsePhotoFootprintRange,
  stringifyPhotoFootprintRange,
} from '../src/utils/footprintRange.ts'
import { getPhotoTimestamp } from '../src/utils/formatPhotoDateTime.ts'
import {
  accumulateHeat,
  getHeatLevel,
  getHeatOpacity,
  getHeatReach,
  getPeakHeat,
} from '../src/utils/photoHeat.ts'

const at = (...parts) => new Date(...parts).getTime()

test('capture times are read as local dates, whatever format the photo uses', () => {
  const expected = at(2025, 11, 30)
  for (const value of ['25.12.30', '2025-12-30', '2025/12/30', '20251230', '2025年12月30日']) {
    assert.equal(getPhotoTimestamp(value), expected, value)
  }
  assert.equal(getPhotoTimestamp('26.9.5'), at(2026, 8, 5))
  assert.equal(getPhotoTimestamp('1767052800'), 1767052800000)
  for (const value of [undefined, '', 'someday']) assert.equal(getPhotoTimestamp(value), null)
})

test('presets count back calendar months and clamp to the end of short months', () => {
  const now = new Date(2026, 11, 31, 18, 30)
  assert.equal(getFootprintWindow('1m', now).start, at(2026, 10, 30))
  assert.equal(getFootprintWindow('3m', now).start, at(2026, 8, 30))
  assert.equal(getFootprintWindow('6m', now).start, at(2026, 5, 30))
  assert.equal(getFootprintWindow('1y', now).start, at(2025, 11, 31))
  assert.equal(getFootprintWindow('1m', new Date(2026, 0, 15)).start, at(2025, 11, 15))
  assert.equal(getFootprintWindow('all', now), null)
})

test('custom dates include both days, accept either order and may be open-ended', () => {
  const now = new Date(2026, 11, 31)
  const inRange = (range, value) =>
    isInFootprintWindow(getPhotoTimestamp(value), getFootprintWindow(range, now))
  const trip = { from: '2025-04-20', to: '2025-05-07' }
  assert.ok(inRange(trip, '25.4.20'))
  assert.ok(inRange(trip, '2025-05-07 23:59:59'))
  assert.ok(!inRange(trip, '25.4.19'))
  assert.ok(!inRange(trip, '25.5.8'))
  assert.ok(inRange({ from: trip.to, to: trip.from }, '25.5.1'))
  assert.ok(inRange({ from: '2025-04-20', to: '' }, '26.12.5'))
  assert.ok(!inRange({ from: '', to: '2025-05-07' }, '26.12.5'))
})

test('undated photos only appear without a time limit', () => {
  const now = new Date(2026, 11, 31)
  assert.ok(isInFootprintWindow(null, getFootprintWindow('all', now)))
  assert.ok(!isInFootprintWindow(null, getFootprintWindow('1y', now)))
})

test('ranges survive a round trip through the URL and reject anything else', () => {
  for (const range of ['1m', 'all', { from: '2025-04-20', to: '2025-05-07' }, { from: '2025-04-20', to: '' }]) {
    assert.deepEqual(parsePhotoFootprintRange(stringifyPhotoFootprintRange(range)), range)
  }
  for (const value of [null, '', '2y', '..', '2025-02-30..', '2025-1-1..2025-2-1', 'a..b', '1..2..3']) {
    assert.equal(parsePhotoFootprintRange(value), null, String(value))
  }
  assert.equal(formatFootprintDay(new Date(2026, 0, 5)), '2026-01-05')
})

test('heat peaks where the photos are, including kernels cut off by the edges', () => {
  const width = 120
  const height = 80
  const points = [{ x: 90, y: 30, weight: 1 }, { x: 20, y: 60, weight: 3 }, { x: 119, y: 0, weight: 2 }]
  const grid = new Float32Array(width * height)
  accumulateHeat(grid, width, height, points, 5, getHeatReach(5, 3))
  for (const { x, y, weight } of points) {
    assert.ok(Math.abs(grid[y * width + x] - weight) < 1e-3, `${x},${y}`)
  }
  assert.ok(Math.abs(grid[30 * width + 85] - Math.exp(-0.5)) < 1e-3)
  assert.equal(grid[30 * width + 60], 0)
  // Photos stacked on one place fade out before their kernel ends.
  assert.ok(500 * Math.exp(-(getHeatReach(5, 500) ** 2) / 50) < 0.005)
  assert.ok(Math.abs(getPeakHeat(points, 5) - 3) < 1e-3)
})

test('overlapping photos add up; colors rank density while one photo stays visible', () => {
  const together = [{ x: 10, y: 10, weight: 1 }, { x: 10, y: 10, weight: 1 }]
  assert.equal(getPeakHeat(together, 5), 2)
  assert.ok(getHeatOpacity(1) > 0.7)
  assert.equal(getHeatOpacity(0), 0)
  assert.ok(getHeatLevel(1, 40) < getHeatLevel(10, 40))
  assert.equal(getHeatLevel(40, 40), 1)
  assert.ok(getHeatLevel(1, 1) < 0.5)
})
