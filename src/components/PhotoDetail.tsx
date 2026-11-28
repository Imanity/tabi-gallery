import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getTabiMessages, useTabiLocale } from '../i18n'
import type { Photo, PhotoMapOptions } from '../types'
import { classNames } from '../utils/classNames'
import { formatPhotoDateTime } from '../utils/formatPhotoDateTime'
import { getPhotoMapPoints } from '../utils/photoMap'
import { LeafletMapCanvas } from './LeafletMapCanvas'
import { getPhotoReviewComment, getPhotoReviewLabel } from '../../shared/photo-review.mjs'

export type PhotoDetailProps = {
  className?: string
  getTagHref?: (tag: string) => string
  mapOptions?: PhotoMapOptions
  photo: Photo
  /** Override the document language when integrating a site-wide i18n provider. */
  locale?: string
}

export function PhotoDetail({ className, getTagHref, mapOptions, photo, locale }: PhotoDetailProps) {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const imageButton = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const reviewLocale = useTabiLocale(locale)
  const t = getTabiMessages(reviewLocale)
  const reviewComment = getPhotoReviewComment(photo.aiReview, reviewLocale)
  const formattedTakenAt = formatPhotoDateTime(photo.takenAt, reviewLocale)
  const coordinate = photo.location
    ? `${photo.location.latitude.toFixed(4)}, ${photo.location.longitude.toFixed(4)}`
    : null
  const mapPoints = useMemo(() => getPhotoMapPoints([photo]), [photo])

  useEffect(() => {
    if (!isFullscreen) {
      return
    }

    const previousOverflow = document.body.style.overflow
    const previousScrollbarGutter = document.documentElement.style.scrollbarGutter
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setIsFullscreen(false)
      } else if (event.key === 'Tab') {
        // The close button is the only focusable control in this modal.
        event.preventDefault()
        closeButton.current?.focus()
      }
    }

    document.body.style.overflow = 'hidden'
    document.documentElement.style.scrollbarGutter = 'auto'
    closeButton.current?.focus()
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.documentElement.style.scrollbarGutter = previousScrollbarGutter
      window.removeEventListener('keydown', handleKeyDown)
      imageButton.current?.focus({ preventScroll: true })
    }
  }, [isFullscreen])

  return (
    <article className={classNames('tg-photo-detail', className)}>
      <figure className="tg-photo-detail-figure">
        <button
          aria-label={t.openFullscreen}
          className="tg-photo-detail-image-button"
          ref={imageButton}
          onClick={() => setIsFullscreen(true)}
          type="button"
        >
          <img
            alt={photo.image.alt}
            height={photo.image.height}
            src={photo.image.src}
            srcSet={photo.image.srcSet}
            width={photo.image.width}
          />
          <span aria-hidden="true" className="tg-photo-detail-expand">⛶</span>
        </button>
      </figure>

      <div className="tg-photo-detail-content">
        <header className="tg-photo-detail-heading">
          <p>{photo.location?.label || 'Photo'}</p>
          <h1>{photo.title}</h1>
          {photo.description ? (
            <p className="tg-photo-detail-description">{photo.description}</p>
          ) : null}
        </header>

        {photo.aiReview && reviewComment ? (
          <details className="tg-photo-review" key={photo.id}>
            <summary>{getPhotoReviewLabel(reviewLocale)}</summary>
            <p className="tg-photo-review-score"><strong>{photo.aiReview.score}</strong><span> / 100</span></p>
            <p className="tg-photo-review-comment" lang={photo.aiReview.comments?.[reviewLocale] ? reviewLocale : ''}>{reviewComment}</p>
          </details>
        ) : null}

        {photo.tags.length > 0 ? (
          <section className="tg-photo-detail-section" aria-labelledby={`photo-${photo.id}-tags`}>
            <h2 id={`photo-${photo.id}-tags`}>{t.tags}</h2>
            <div className="tg-chip-row">
              {photo.tags.map((tag) => (
                getTagHref ? (
                  <a className="tg-chip tg-chip-link" href={getTagHref(tag)} key={tag}>
                    {tag}
                  </a>
                ) : (
                  <span className="tg-chip" key={tag}>
                    {tag}
                  </span>
                )
              ))}
            </div>
          </section>
        ) : null}

        <dl className="tg-photo-metadata">
          {formattedTakenAt ? (
            <div>
              <dt>{t.takenAt}</dt>
              <dd>
                <time dateTime={formattedTakenAt.dateTime}>{formattedTakenAt.display}</time>
              </dd>
            </div>
          ) : null}
          {photo.location ? (
            <div>
              <dt>{t.location}</dt>
              <dd>
                {photo.location.label}
                {photo.location.region ? ` · ${photo.location.region}` : ''}
                {photo.location.country ? ` · ${photo.location.country}` : ''}
              </dd>
            </div>
          ) : null}
          {coordinate ? (
            <div>
              <dt>{t.coordinates}</dt>
              <dd>{coordinate}</dd>
            </div>
          ) : null}
        </dl>

        {photo.location ? (
          <section
            className="tg-photo-detail-section"
            aria-labelledby={`photo-${photo.id}-map`}
          >
            <h2 id={`photo-${photo.id}-map`}>{t.shootingLocation}</h2>
            <LeafletMapCanvas
              mapOptions={mapOptions}
              ariaLabel={t.photoLocation(photo.title)}
              cluster={false}
              locale={reviewLocale}
              className="tg-photo-detail-map"
              points={mapPoints}
              selectedPhotoIds={[photo.id]}
              zoom={11}
            />
          </section>
        ) : null}
      </div>

      {/* Animated ancestors can constrain position: fixed, so mount above the page layout. */}
      {isFullscreen ? createPortal(
        <div
          aria-label={t.fullscreenPreview(photo.title)}
          aria-modal="true"
          className="tg-photo-lightbox"
          onClick={() => setIsFullscreen(false)}
          role="dialog"
        >
          <button
            aria-label={t.closeFullscreen}
            autoFocus
            className="tg-photo-lightbox-close"
            ref={closeButton}
            onClick={() => setIsFullscreen(false)}
            type="button"
          >
            ×
          </button>
          <img
            alt={photo.image.alt}
            height={photo.image.height}
            onClick={(event) => event.stopPropagation()}
            src={photo.image.src}
            srcSet={photo.image.srcSet}
            width={photo.image.width}
          />
        </div>,
        document.body,
      ) : null}
    </article>
  )
}
