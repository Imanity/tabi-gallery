import Supercluster from 'supercluster'
import type { Photo } from '../types'

export type PhotoMapPoint = {
  key: string
  label: string
  latitude: number
  longitude: number
  country?: string
  photoIds: string[]
  preview?: Photo['image']
}

export type PhotoMapMarker = PhotoMapPoint & {
  kind: 'country' | 'cluster' | 'point'
  locationCount: number
}

type MapBounds = [west: number, south: number, east: number, north: number]

const worldBounds: MapBounds = [-180, -90, 180, 90]
const wrapLongitude = (longitude: number) => ((longitude + 180) % 360 + 360) % 360 - 180

export function getPhotoMapPoints(photos: Photo[]): PhotoMapPoint[] {
  const points = new Map<string, PhotoMapPoint>()

  for (const photo of photos) {
    const location = photo.location
    if (
      !location ||
      !Number.isFinite(location.latitude) ||
      !Number.isFinite(location.longitude) ||
      Math.abs(location.latitude) > 90 ||
      Math.abs(location.longitude) > 180
    ) {
      continue
    }

    const country = location.country?.trim() || undefined
    const longitude = location.longitude === 180 ? -180 : location.longitude
    const key = JSON.stringify([country ?? null, location.latitude, longitude])
    const existing = points.get(key)
    if (existing) {
      existing.photoIds.push(photo.id)
      existing.preview = undefined
    } else {
      points.set(key, {
        key,
        label: location.label,
        latitude: location.latitude,
        longitude,
        country,
        photoIds: [photo.id],
        preview: photo.image,
      })
    }
  }

  return [...points.values()].sort((a, b) => a.key.localeCompare(b.key))
}

function countryCenter(points: PhotoMapPoint[]) {
  let x = 0
  let y = 0
  let z = 0
  for (const point of points) {
    const latitude = point.latitude * Math.PI / 180
    const longitude = point.longitude * Math.PI / 180
    x += Math.cos(latitude) * Math.cos(longitude)
    y += Math.cos(latitude) * Math.sin(longitude)
    z += Math.sin(latitude)
  }

  // Use a spherical mean so locations on either side of the date line stay together.
  if (Math.hypot(x, y, z) < 1e-10) {
    return { latitude: points[0].latitude, longitude: points[0].longitude }
  }
  return {
    latitude: Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI,
    longitude: Math.atan2(y, x) * 180 / Math.PI,
  }
}

function inBounds(point: PhotoMapPoint, [west, south, east, north]: MapBounds) {
  if (point.latitude < south || point.latitude > north) return false
  if (east - west >= 360) return true
  const left = wrapLongitude(west)
  const right = wrapLongitude(east)
  return left <= right
    ? point.longitude >= left && point.longitude <= right
    : point.longitude >= left || point.longitude <= right
}

export type PhotoMapIndexLabels = {
  /** Marker label for photos without a country. */
  nearbyPlaces: string
  /** Joins place names in a cluster label. */
  listSeparator: string
}

const defaultIndexLabels: PhotoMapIndexLabels = { nearbyPlaces: '附近地点', listSeparator: '、' }

export function createPhotoMapIndex(
  points: PhotoMapPoint[],
  maxZoom: number,
  labels: PhotoMapIndexLabels = defaultIndexLabels,
) {
  const countries = new Map<string | undefined, PhotoMapPoint[]>()
  for (const point of points) {
    const group = countries.get(point.country) ?? []
    group.push(point)
    countries.set(point.country, group)
  }

  const groups = [...countries].map(([country, locations]) => {
    // Separate indexes keep nearby locations across a border in their own countries.
    const index = new Supercluster<PhotoMapPoint>({
      radius: 50,
      extent: 256,
      maxZoom: Math.max(0, Math.floor(maxZoom) - 1),
    }).load(locations.map((point) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [point.longitude, point.latitude] },
      properties: point,
    })))
    const countryMarker: PhotoMapMarker = {
      key: JSON.stringify(['country', country]),
      label: country ?? labels.nearbyPlaces,
      ...countryCenter(locations),
      country,
      photoIds: locations.flatMap((point) => point.photoIds),
      preview: locations.length === 1 ? locations[0].preview : undefined,
      kind: 'country',
      locationCount: locations.length,
    }
    const clusters = new Map<number, PhotoMapMarker>()
    return { country, locations, index, countryMarker, clusters }
  })

  return (zoom: number, bounds: MapBounds = worldBounds): PhotoMapMarker[] => {
    if (zoom >= maxZoom) {
      // Keep exact coordinates at maximum zoom, including coincident photos at one location.
      return points.filter((point) => inBounds(point, bounds)).map((point) => ({
        ...point, kind: 'point', locationCount: 1,
      }))
    }

    return groups.flatMap(({ country, index, countryMarker, clusters }) => {
      if (country && zoom <= 3) {
        return [countryMarker]
      }

      return index.getClusters(bounds, Math.floor(zoom)).map((feature): PhotoMapMarker => {
        if (!('cluster' in feature.properties)) {
          return { ...feature.properties, kind: 'point', locationCount: 1 }
        }

        const clusterId = feature.properties.cluster_id
        let marker = clusters.get(clusterId)
        if (!marker) {
          const members = index.getLeaves(clusterId, Infinity)
          const names = [...new Set(members.map((member) => member.properties.label))]
          marker = {
            key: JSON.stringify(['cluster', country, clusterId]),
            label: names.slice(0, 3).join(labels.listSeparator) + (names.length > 3 ? '…' : ''),
            latitude: feature.geometry.coordinates[1],
            longitude: feature.geometry.coordinates[0],
            country,
            photoIds: members.flatMap((member) => member.properties.photoIds),
            kind: 'cluster',
            locationCount: members.length,
          }
          clusters.set(clusterId, marker)
        }
        return marker
      })
    })
  }
}
