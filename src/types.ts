import type { PhotoAiReview } from '../shared/photo-review.mjs'
export type { PhotoAiReview, PhotoReviewLocale } from '../shared/photo-review.mjs'

export type PhotoLocation = {
  label: string
  latitude: number
  longitude: number
  country?: string
  region?: string
}

export type PhotoMapOptions = {
  /** Raster tile URL template. Defaults to the public OpenStreetMap tile service. */
  tileUrl?: string
  /** Tile provider attribution HTML, displayed on the map. */
  attribution?: string
  /** Maximum zoom supported by the tile provider. Defaults to 19. */
  maxZoom?: number
}

export type PhotoCoordinates = Pick<PhotoLocation, 'latitude' | 'longitude'>

export type PhotoMapView = PhotoCoordinates & { zoom: number }

export type PhotoImage = {
  src: string
  srcSet?: string
  width: number
  height: number
  alt: string
}

export type Photo = {
  id: string
  title: string
  description?: string
  takenAt?: string
  tags: string[]
  location?: PhotoLocation
  /** SHA-256 of the imported source file, used by the image tool for deduplication. */
  sourceHash?: string
  aiReview?: PhotoAiReview
  image: PhotoImage
}

export type GalleryViewMode = 'masonry' | 'map'

export type PhotoSearchState = {
  query: string
  selectedTags: string[]
  /** Photo IDs belonging to the single selected map marker; empty means no map filter. */
  selectedPhotoIds: string[]
}
