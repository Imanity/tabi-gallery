import { useEffect, useMemo, useState } from 'react'
import type { Photo } from '../types'
import { classNames } from '../utils/classNames'
import { formatPhotoDateTime } from '../utils/formatPhotoDateTime'
import { GoogleMapCanvas } from './GoogleMapCanvas'

export type PhotoDetailProps = {
  className?: string
  getTagHref?: (tag: string) => string
  mapApiKey?: string
  photo: Photo
}

export function PhotoDetail({ className, getTagHref, mapApiKey, photo }: PhotoDetailProps) {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const formattedTakenAt = formatPhotoDateTime(photo.takenAt)
  const coordinate = photo.location
    ? `${photo.location.latitude.toFixed(4)}, ${photo.location.longitude.toFixed(4)}`
    : null
  const mapPoints = useMemo(
    () =>
      photo.location
        ? [
            {
              key: photo.id,
              label: photo.location.label,
              latitude: photo.location.latitude,
              longitude: photo.location.longitude,
            },
          ]
        : [],
    [photo.id, photo.location],
  )

  useEffect(() => {
    if (!isFullscreen) {
      return
    }

    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsFullscreen(false)
      }
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [isFullscreen])

  return (
    <article className={classNames('tg-photo-detail', className)}>
      <figure className="tg-photo-detail-figure">
        <button
          aria-label="全屏查看照片"
          className="tg-photo-detail-image-button"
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

        {photo.tags.length > 0 ? (
          <section className="tg-photo-detail-section" aria-labelledby={`photo-${photo.id}-tags`}>
            <h2 id={`photo-${photo.id}-tags`}>标签</h2>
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
              <dt>拍摄时间</dt>
              <dd>
                <time dateTime={formattedTakenAt.dateTime}>{formattedTakenAt.display}</time>
              </dd>
            </div>
          ) : null}
          {photo.location ? (
            <div>
              <dt>地点</dt>
              <dd>
                {photo.location.label}
                {photo.location.region ? ` · ${photo.location.region}` : ''}
                {photo.location.country ? ` · ${photo.location.country}` : ''}
              </dd>
            </div>
          ) : null}
          {coordinate ? (
            <div>
              <dt>坐标</dt>
              <dd>{coordinate}</dd>
            </div>
          ) : null}
        </dl>

        {photo.location ? (
          <section
            className="tg-photo-detail-section"
            aria-labelledby={`photo-${photo.id}-map`}
          >
            <h2 id={`photo-${photo.id}-map`}>拍摄地点</h2>
            <GoogleMapCanvas
              apiKey={mapApiKey}
              ariaLabel={`${photo.title}的拍摄地点`}
              circleRadius={1600}
              className="tg-photo-detail-map"
              points={mapPoints}
              selectedKeys={[photo.id]}
              zoom={11}
            />
          </section>
        ) : null}
      </div>

      {isFullscreen ? (
        <div
          aria-label={`${photo.title}全屏预览`}
          aria-modal="true"
          className="tg-photo-lightbox"
          onClick={() => setIsFullscreen(false)}
          role="dialog"
        >
          <button
            aria-label="关闭全屏预览"
            autoFocus
            className="tg-photo-lightbox-close"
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
        </div>
      ) : null}
    </article>
  )
}
