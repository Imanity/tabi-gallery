import { useLayoutEffect, useRef } from 'react'
import type { Photo } from '../types'
import { getTabiMessages, useTabiLocale } from '../i18n'
import { classNames } from '../utils/classNames'
import { formatPhotoDateTime } from '../utils/formatPhotoDateTime'

export type PhotoMasonryProps = {
  className?: string
  getPhotoHref?: (photo: Photo) => string
  /** Defaults to `<html lang>`; also sets the date format. */
  locale?: string
  photos: Photo[]
}

export function PhotoMasonry({ className, getPhotoHref, locale, photos }: PhotoMasonryProps) {
  const resolvedLocale = useTabiLocale(locale)
  const t = getTabiMessages(resolvedLocale)
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const items = root.current?.querySelectorAll<HTMLElement>('.tg-masonry-item')
    if (!items) return
    const measure = (card: HTMLElement) => {
      const item = card.parentElement
      if (!item) return
      const styles = getComputedStyle(card)
      const height = card.getBoundingClientRect().height + parseFloat(styles.marginBottom || '0')
      item.style.gridRowEnd = `span ${Math.max(1, Math.ceil(height / 8))}`
    }
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) measure(entry.target as HTMLElement)
    })
    for (const item of items) {
      const card = item.firstElementChild as HTMLElement
      measure(card)
      observer.observe(card)
    }
    return () => observer.disconnect()
  }, [photos])

  if (photos.length === 0) {
    return <p className={classNames('tg-empty', className)}>{t.noMatchingPhotos}</p>
  }

  return (
    <div className={classNames('tg-masonry', className)} ref={root}>
      {photos.map((photo) => {
        const formattedTakenAt = formatPhotoDateTime(photo.takenAt, resolvedLocale)
        const content = (
          <>
            <div className="tg-photo-media">
              <img
                alt={photo.image.alt}
                height={photo.image.height}
                loading="lazy"
                src={photo.image.src}
                srcSet={photo.image.srcSet}
                width={photo.image.width}
              />
              {getPhotoHref ? <span className="tg-photo-open">{t.viewPhoto}</span> : null}
            </div>
            <div className="tg-photo-body">
              <div>
                <h3>{photo.title}</h3>
                {formattedTakenAt ? (
                  <time dateTime={formattedTakenAt.dateTime}>
                    {formattedTakenAt.display}
                  </time>
                ) : null}
              </div>
              {photo.description ? <p>{photo.description}</p> : null}
              <div className="tg-chip-row" aria-label={`${photo.title} tags`}>
                {photo.tags.map((tag) => (
                  <span className="tg-chip" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </>
        )

        return (
          <div className="tg-masonry-item" key={photo.id}>
            <article className="tg-photo-card">
              {getPhotoHref ? (
                <a className="tg-photo-link" href={getPhotoHref(photo)}>
                  {content}
                </a>
              ) : (
                content
              )}
            </article>
          </div>
        )
      })}
    </div>
  )
}
