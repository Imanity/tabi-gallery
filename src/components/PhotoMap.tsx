import type { Photo } from '../types'

type PhotoMapProps = {
  photos: Photo[]
}

export function PhotoMap({ photos }: PhotoMapProps) {
  const locatedPhotos = photos.filter((photo) => photo.location)

  if (locatedPhotos.length === 0) {
    return <p className="tg-empty">当前结果没有可显示在地图上的位置信息。</p>
  }

  return (
    <div className="tg-map-shell">
      <div className="tg-map-canvas" aria-label="地图视图占位">
        {locatedPhotos.map((photo, index) => (
          <span
            className="tg-map-pin"
            key={photo.id}
            style={{
              left: `${18 + ((index * 29) % 62)}%`,
              top: `${20 + ((index * 37) % 56)}%`,
            }}
            title={photo.location?.label}
          />
        ))}
      </div>

      <div className="tg-map-list">
        {locatedPhotos.map((photo) => (
          <article key={photo.id}>
            <h3>{photo.title}</h3>
            <p>{photo.location?.label}</p>
            <small>
              {photo.location?.latitude.toFixed(4)}, {photo.location?.longitude.toFixed(4)}
            </small>
          </article>
        ))}
      </div>
    </div>
  )
}
