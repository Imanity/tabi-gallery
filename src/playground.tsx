import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PhotoExplorer } from './components/PhotoExplorer'
import type { Photo } from './types'
import './styles/tabi-gallery.css'

const demoPhotos: Photo[] = [
  {
    id: 'demo-1',
    title: 'Library demo',
    description: 'This playground is only for developing the reusable package.',
    takenAt: '2026-06-21',
    tags: ['demo', 'library'],
    location: {
      label: 'Tokyo, Japan',
      latitude: 35.6764,
      longitude: 139.65,
    },
    image: {
      src: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=900&q=80',
      width: 900,
      height: 1200,
      alt: 'Demo city scene',
    },
  },
]

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main style={{ maxWidth: 1120, margin: '0 auto', padding: 32 }}>
      <h1>Tabi Gallery Playground</h1>
      <PhotoExplorer
        googleMapsApiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY}
        photos={demoPhotos}
      />
    </main>
  </StrictMode>,
)
