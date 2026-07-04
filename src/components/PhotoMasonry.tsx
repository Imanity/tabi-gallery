import type { Photo } from '../types'

type PhotoMasonryProps = {
  photos: Photo[]
}

export function PhotoMasonry({ photos }: PhotoMasonryProps) {
  if (photos.length === 0) {
    return <p className="tg-empty">没有匹配的照片。</p>
  }

  return (
    <div className="tg-masonry">
      {photos.map((photo) => (
        <article className="tg-photo-card" key={photo.id}>
          <img
            alt={photo.image.alt}
            height={photo.image.height}
            loading="lazy"
            src={photo.image.src}
            srcSet={photo.image.srcSet}
            width={photo.image.width}
          />
          <div className="tg-photo-body">
            <div>
              <h3>{photo.title}</h3>
              {photo.takenAt ? <time dateTime={photo.takenAt}>{photo.takenAt}</time> : null}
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
        </article>
      ))}
    </div>
  )
}
