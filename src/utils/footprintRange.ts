export const photoFootprintPresets = ['1m', '3m', '6m', '1y', 'all'] as const

export type PhotoFootprintPreset = (typeof photoFootprintPresets)[number]

/** Calendar dates (YYYY-MM-DD), both inclusive; an empty string leaves that side open. */
export type PhotoFootprintDates = { from: string; to: string }

export type PhotoFootprintRange = PhotoFootprintPreset | PhotoFootprintDates

export type FootprintWindow = { start: number; end: number }

const presetMonths: Record<Exclude<PhotoFootprintPreset, 'all'>, number> = {
  '1m': 1,
  '3m': 3,
  '6m': 6,
  '1y': 12,
}

function parseDay(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const [year, month, day] = match.slice(1).map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null
}

export function formatFootprintDay(date: Date) {
  const pad = (value: number, length = 2) => String(value).padStart(length, '0')
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** The time span covered by a range in local time, or null when every photo belongs to it. */
export function getFootprintWindow(range: PhotoFootprintRange, now: Date): FootprintWindow | null {
  if (range === 'all') return null

  if (typeof range === 'string') {
    const start = new Date(now.getFullYear(), now.getMonth() - presetMonths[range], 1)
    // Clamp to the month's length: one month before March 31 is the end of February.
    const monthLength = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()
    start.setDate(Math.min(now.getDate(), monthLength))
    return { start: start.getTime(), end: Infinity }
  }

  const days = [parseDay(range.from), parseDay(range.to)]
  // Accept dates entered in reverse order.
  if (days[0] && days[1] && days[0] > days[1]) days.reverse()
  const [first, last] = days
  if (!first && !last) return null
  return {
    start: first ? first.getTime() : -Infinity,
    end: last
      ? new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).getTime() - 1
      : Infinity,
  }
}

/** Undated photos only belong to the unlimited range. */
export function isInFootprintWindow(timestamp: number | null, window: FootprintWindow | null) {
  if (!window) return true
  return timestamp !== null && timestamp >= window.start && timestamp <= window.end
}

/** Compact text for URLs: `1y`, `all`, or `2026-01-01..2026-03-31`. */
export function stringifyPhotoFootprintRange(range: PhotoFootprintRange) {
  return typeof range === 'string' ? range : `${range.from}..${range.to}`
}

export function parsePhotoFootprintRange(value: string | null | undefined): PhotoFootprintRange | null {
  if (!value) return null
  const preset = photoFootprintPresets.find((item) => item === value)
  if (preset) return preset
  const [from, to, ...rest] = value.split('..')
  if (to === undefined || rest.length > 0 || (!from && !to)) return null
  return [from, to].every((day) => !day || parseDay(day)) ? { from, to } : null
}
