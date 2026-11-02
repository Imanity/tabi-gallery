import { useMemo } from 'react'
import type { PhotoCoordinates, PhotoMapOptions } from '../types'
import { LeafletMapCanvas } from './LeafletMapCanvas'
import { classNames } from '../utils/classNames'

export type PhotoLocationPickerProps = {
  className?: string
  label?: string
  mapOptions?: PhotoMapOptions
  onChange: (position: PhotoCoordinates) => void
  value?: PhotoCoordinates
}

export function PhotoLocationPicker({
  className,
  label = '照片位置',
  mapOptions,
  onChange,
  value,
}: PhotoLocationPickerProps) {
  const latitude = value?.latitude
  const longitude = value?.longitude
  const points = useMemo(() =>
    latitude !== undefined && longitude !== undefined &&
    Number.isFinite(latitude) && Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
      ? [{ key: 'location-picker', label, latitude, longitude, photoIds: ['location-picker'] }]
      : [], [label, latitude, longitude])

  return (
    <LeafletMapCanvas
      ariaLabel={label}
      className={classNames('tg-location-picker-canvas', className)}
      cluster={false}
      mapOptions={mapOptions}
      onPositionChange={onChange}
      points={points}
      zoom={11}
    />
  )
}
