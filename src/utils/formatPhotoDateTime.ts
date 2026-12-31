export type FormattedPhotoDateTime = {
  dateTime: string
  display: string
}

type DateParts = {
  day: number
  hasSeconds: boolean
  hasTime: boolean
  hour: number
  minute: number
  month: number
  second: number
  year: number
}

function expandYear(year: number) {
  if (year >= 100) {
    return year
  }

  return year >= 70 ? 1900 + year : 2000 + year
}

function buildLocalDate(parts: DateParts) {
  const date = new Date(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  )

  if (
    date.getFullYear() !== parts.year ||
    date.getMonth() !== parts.month - 1 ||
    date.getDate() !== parts.day ||
    date.getHours() !== parts.hour ||
    date.getMinutes() !== parts.minute ||
    date.getSeconds() !== parts.second
  ) {
    return null
  }

  return date
}

function parseParts(value: string): DateParts | null {
  const yearFirst = value.match(
    /^(\d{2}|\d{4})[./:-](\d{1,2})[./:-](\d{1,2})(?:[ T](\d{1,2})(?::(\d{1,2}))?(?::(\d{1,2}))?)?$/,
  )
  const compact = value.match(
    /^(\d{4})(\d{2})(\d{2})(?:[ T]?(\d{2})(\d{2})(\d{2})?)?$/,
  )
  const localized = value.match(
    /^(\d{2}|\d{4})年(\d{1,2})月(\d{1,2})日?(?:\s*(\d{1,2})(?:[时時]|:)(\d{1,2})?(?:分|:)?(\d{1,2})?秒?)?$/,
  )
  const yearLast = value.match(
    /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ T](\d{1,2})(?::(\d{1,2}))?(?::(\d{1,2}))?)?$/,
  )
  const match = yearFirst || compact || localized || yearLast

  if (!match) {
    return null
  }

  const yearIsLast = match === yearLast
  const first = Number(match[1])
  const second = Number(match[2])
  const third = Number(match[3])
  let month = second
  let day = third
  let year = first

  if (yearIsLast) {
    year = third

    if (first > 12) {
      day = first
      month = second
    } else {
      month = first
      day = second
    }
  }

  const hour = Number(match[4] || 0)
  const minute = Number(match[5] || 0)
  const secondsValue = match[6]

  return {
    day,
    hasSeconds: secondsValue !== undefined,
    hasTime: match[4] !== undefined,
    hour,
    minute,
    month,
    second: Number(secondsValue || 0),
    year: expandYear(year),
  }
}

function getDefaultLocale() {
  return typeof document === 'undefined'
    ? 'zh-CN'
    : document.documentElement.lang || 'zh-CN'
}

function formatDate(date: Date, locale: string, hasTime: boolean, hasSeconds: boolean) {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    hour: hasTime ? '2-digit' : undefined,
    hour12: hasTime ? false : undefined,
    minute: hasTime ? '2-digit' : undefined,
    month: 'long',
    second: hasTime && hasSeconds ? '2-digit' : undefined,
    year: 'numeric',
  }).format(date)
}

function toLocalDateTime(parts: DateParts) {
  const pad = (value: number) => String(value).padStart(2, '0')
  const date = `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`

  if (!parts.hasTime) {
    return date
  }

  const seconds = parts.hasSeconds ? `:${pad(parts.second)}` : ''
  return `${date}T${pad(parts.hour)}:${pad(parts.minute)}${seconds}`
}

/** Milliseconds in local time, or null when the capture time is missing or unreadable. */
export function getPhotoTimestamp(value: string | number | undefined): number | null {
  const source = String(value ?? '').trim()
  if (!source) return null
  if (/^\d{10}$|^\d{13}$/.test(source)) {
    return source.length === 10 ? Number(source) * 1000 : Number(source)
  }

  const parts = parseParts(source)
  const date = (parts && buildLocalDate(parts)) ?? new Date(source)
  return Number.isNaN(date.getTime()) ? null : date.getTime()
}

export function formatPhotoDateTime(
  value: string | number | undefined,
  locale = getDefaultLocale(),
): FormattedPhotoDateTime | null {
  if (value === undefined || value === null) {
    return null
  }

  const source = String(value).trim()

  if (!source) {
    return null
  }

  if (/^\d{10}$|^\d{13}$/.test(source)) {
    const milliseconds = source.length === 10 ? Number(source) * 1000 : Number(source)
    const date = new Date(milliseconds)

    if (!Number.isNaN(date.getTime())) {
      return {
        dateTime: date.toISOString(),
        display: formatDate(date, locale, true, true),
      }
    }
  }

  const parts = parseParts(source)

  if (parts) {
    const date = buildLocalDate(parts)

    if (date) {
      return {
        dateTime: toLocalDateTime(parts),
        display: formatDate(date, locale, parts.hasTime, parts.hasSeconds),
      }
    }
  }

  const parsed = new Date(source)

  if (!Number.isNaN(parsed.getTime())) {
    const hasTime = /(?:T|\s)\d{1,2}:\d{2}|\d{1,2}:\d{2}/.test(source)
    const hasSeconds = /(?:T|\s)\d{1,2}:\d{2}:\d{2}/.test(source)

    return {
      dateTime: parsed.toISOString(),
      display: formatDate(parsed, locale, hasTime, hasSeconds),
    }
  }

  return { dateTime: source, display: source }
}
