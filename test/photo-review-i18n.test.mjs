import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getPhotoReviewComment, getPhotoReviewLabel, getPhotoReviewLocale,
  hasCompleteReviewTranslations, normalizeAiReview, parsePhotoAiReview,
} from '../shared/photo-review.mjs'

const comments = {
  'zh-CN': '主体清晰，光线柔和；背景略显杂乱。',
  en: 'The subject is clear and the light is soft; the background is slightly busy.',
  ja: '被写体が明確で光が柔らかい一方、背景は少し雑然としています。',
}

test('all three translations share one score and survive normalization', () => {
  const review = normalizeAiReview({ score: 82.25, comments, version: 2 }, { requireAllLanguages: true })
  assert.equal(review.score, 82.3)
  assert.deepEqual(review.comments, comments)
  assert.ok(hasCompleteReviewTranslations(review))
  assert.equal(review.comment, undefined)
  for (const locale of ['zh-CN', 'en', 'ja']) assert.equal(getPhotoReviewComment(review, locale), comments[locale])
})

test('regional locale variants select the correct review and disclosure label', () => {
  const review = { score: 80, comments }
  for (const locale of ['en-US', 'en-GB', 'EN_us']) {
    assert.equal(getPhotoReviewLocale(locale), 'en')
    assert.equal(getPhotoReviewComment(review, locale), comments.en)
    assert.equal(getPhotoReviewLabel(locale), 'AI review')
  }
  assert.equal(getPhotoReviewComment(review, 'ja-JP'), comments.ja)
  assert.equal(getPhotoReviewLabel('ja-JP'), 'AIレビュー')
  assert.equal(getPhotoReviewComment(review, 'zh-Hans-CN'), comments['zh-CN'])
  assert.equal(getPhotoReviewLabel('zh-CN'), 'AI 评价')
  assert.equal(getPhotoReviewLocale('fr-FR'), 'zh-CN')
})

test('legacy and partial reviews remain readable with deterministic fallback', () => {
  const legacy = { score: 70, comment: '旧版单语评价。', version: 1 }
  assert.deepEqual(normalizeAiReview(legacy), legacy)
  assert.equal(getPhotoReviewComment(legacy, 'en'), legacy.comment)
  assert.equal(hasCompleteReviewTranslations(legacy), false)
  const partial = { score: 70, comments: { 'zh-CN': comments['zh-CN'] } }
  assert.deepEqual(parsePhotoAiReview(partial), partial)
  assert.equal(getPhotoReviewComment(partial, 'ja'), comments['zh-CN'])
  assert.equal(getPhotoReviewComment({ score: 70, comments: { en: comments.en } }, 'ja'), comments.en)
  assert.equal(getPhotoReviewComment(undefined, 'en'), '')
})

test('new evaluations reject missing, empty, oversized or invalid translations', () => {
  for (const value of [
    { score: 80, comment: 'Only one language.' },
    { score: 80, comments: { en: comments.en, 'zh-CN': comments['zh-CN'] } },
    { score: 80, comments: { ...comments, ja: '   ' } },
    { score: 80, comments: { ...comments, en: 'x'.repeat(6001) } },
    { score: 80, comments: { ...comments, en: 123 } },
    { score: 80, comments: [] },
    { score: NaN, comments },
    { score: 101, comments },
    null,
  ]) assert.throws(() => normalizeAiReview(value, { requireAllLanguages: true }))
  assert.equal(parsePhotoAiReview({ score: 80, comments: { en: '' } }), undefined)
  assert.equal(parsePhotoAiReview(null), undefined)
})
