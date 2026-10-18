export type PhotoLocation = {
  label: string
  latitude: number
  longitude: number
  country?: string
  region?: string
}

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
  image: PhotoImage
}

export type GalleryViewMode = 'masonry' | 'map'

export type PhotoSearchState = {
  query: string
  selectedTags: string[]
  selectedLocations: string[]
}
