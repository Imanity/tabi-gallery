import type { Photo } from '../types'
import { classNames } from '../utils/classNames'

export type PhotoDetailProps = {
  className?: string
  photo: Photo
}

export function PhotoDetail({ className, photo }: PhotoDetailProps) {
  const coordinate = photo.location
    ? `${photo.location.latitude.toFixed(4)}, ${photo.location.longitude.toFixed(4)}`
    : null

  return (
    <article className={classNames('tg-photo-detail', className)}>
      <figure className="tg-photo-detail-figure">
        <img
          alt={photo.image.alt}
          height={photo.image.height}
          src={photo.image.src}
          srcSet={photo.image.srcSet}
          width={photo.image.width}
        />
      </figure>

      <div className="tg-photo-detail-content">
        <header className="tg-photo-detail-heading">
          <p>{photo.takenAt || photo.location?.label || 'Photo'}</p>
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
                <span className="tg-chip" key={tag}>
                  {tag}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        <dl className="tg-photo-metadata">
          {photo.takenAt ? (
            <div>
              <dt>拍摄信息</dt>
              <dd>{photo.takenAt}</dd>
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
          <div>
            <dt>尺寸</dt>
            <dd>
              {photo.image.width} × {photo.image.height}
            </dd>
          </div>
        </dl>
      </div>
    </article>
  )
}
