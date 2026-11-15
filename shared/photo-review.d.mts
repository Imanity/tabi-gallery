export type PhotoReviewLocale = 'zh-CN' | 'en' | 'ja'

export type PhotoAiReview = {
  score: number
  /** Present on newly generated reviews; legacy and partial translations remain readable. */
  comments?: Partial<Record<PhotoReviewLocale, string>>
  /** Original single-language result, retained for backward compatibility. */
  comment?: string
  provider?: string
  model?: string
  promptHash?: string
  imageHash?: string
  evaluatedAt?: string
  version?: number
}

export const reviewLocales: readonly PhotoReviewLocale[]
export const reviewVersion: number
export function normalizeAiReview(value: unknown, options?: { requireAllLanguages?: boolean }): PhotoAiReview | undefined
export function parsePhotoAiReview(value: unknown): PhotoAiReview | undefined
export function hasCompleteReviewTranslations(review?: PhotoAiReview): boolean
export function getPhotoReviewLocale(locale?: string): PhotoReviewLocale
export function getPhotoReviewComment(review: PhotoAiReview | undefined, locale?: string): string
export function getPhotoReviewLabel(locale?: string): string
