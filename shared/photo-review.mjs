export const reviewLocales = ['zh-CN', 'en', 'ja']
export const reviewVersion = 2

function isComment(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 6000
}

export function hasCompleteReviewTranslations(review) {
  return reviewLocales.every(locale => isComment(review?.comments?.[locale]))
}

/** Legacy single-language results remain readable; newly generated results must be complete. */
export function normalizeAiReview(value, { requireAllLanguages = false } = {}) {
  if (value == null && !requireAllLanguages) return undefined
  if (!value || typeof value !== 'object' || typeof value.score !== 'number' ||
      !Number.isFinite(value.score) || value.score < 0 || value.score > 100) {
    throw new Error('AI review must contain a score from 0 to 100.')
  }
  const result = { score: Math.round(value.score * 10) / 10 }
  if (value.comment !== undefined) {
    if (!isComment(value.comment)) throw new Error('AI review comments must contain 1–6000 characters.')
    result.comment = value.comment.trim()
  }
  if (value.comments !== undefined) {
    if (!value.comments || typeof value.comments !== 'object' || Array.isArray(value.comments)) {
      throw new Error('AI review comments must be an object keyed by locale.')
    }
    const comments = {}
    for (const locale of reviewLocales) {
      if (value.comments[locale] === undefined) continue
      if (!isComment(value.comments[locale])) throw new Error(`AI review ${locale} must contain 1–6000 characters.`)
      comments[locale] = value.comments[locale].trim()
    }
    if (Object.keys(comments).length) result.comments = comments
  }
  if (requireAllLanguages && !hasCompleteReviewTranslations(result)) {
    throw new Error('AI review must include complete zh-CN, en and ja comments.')
  }
  if (!result.comment && !result.comments) throw new Error('AI review must contain an evaluation comment.')
  for (const key of ['provider', 'model', 'promptHash', 'imageHash', 'evaluatedAt']) {
    if (typeof value[key] === 'string') result[key] = value[key]
  }
  if (Number.isInteger(value.version)) result.version = value.version
  return result
}

/** Optional malformed reviews should not prevent the public gallery from loading. */
export function parsePhotoAiReview(value) {
  try { return normalizeAiReview(value) } catch { return undefined }
}

export function getPhotoReviewLocale(locale = 'zh-CN') {
  const language = String(locale).replaceAll('_', '-').toLowerCase().split('-')[0]
  return language === 'en' ? 'en' : language === 'ja' ? 'ja' : 'zh-CN'
}

export function getPhotoReviewComment(review, locale) {
  const requested = getPhotoReviewLocale(locale)
  return review?.comments?.[requested] || review?.comment ||
    review?.comments?.['zh-CN'] || review?.comments?.en || review?.comments?.ja || ''
}

export function getPhotoReviewLabel(locale) {
  return { 'zh-CN': 'AI 评价', en: 'AI review', ja: 'AIレビュー' }[getPhotoReviewLocale(locale)]
}
