import { createRoot } from 'react-dom/client'
import { PhotoLocationPicker, type PhotoLocationPickerProps } from '../../../src/components/PhotoLocationPicker'
import '../../../src/styles/tabi-gallery.css'

export function mountLocationPicker(container: HTMLElement, initialProps: PhotoLocationPickerProps) {
  const root = createRoot(container)
  let props = initialProps
  const render = () => root.render(<PhotoLocationPicker {...props} />)
  render()
  return {
    update(nextProps: Partial<PhotoLocationPickerProps>) {
      props = { ...props, ...nextProps }
      render()
    },
    destroy() { root.unmount() },
  }
}
