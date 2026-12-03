import { useEffect, useRef, useState } from 'react'

declare global { interface Window { L?: any } }
type MapPosition = { lat: number; lng: number }
interface Props { position: MapPosition; onPositionChange: (position: MapPosition) => void; showWarning: boolean }
let leafletLoader: Promise<any> | null = null

function loadLeaflet(): Promise<any> {
  if (window.L) return Promise.resolve(window.L)
  if (leafletLoader) return leafletLoader
  leafletLoader = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-jtbazar-leaflet]')) {
      const css = document.createElement('link')
      css.rel = 'stylesheet'
      css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
      css.dataset.jtbazarLeaflet = 'true'
      document.head.appendChild(css)
    }
    const script = document.createElement('script')
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
    script.async = true
    script.onload = () => window.L ? resolve(window.L) : reject(new Error('Leaflet unavailable'))
    script.onerror = () => reject(new Error('Leaflet unavailable'))
    document.head.appendChild(script)
  }).catch((error) => { leafletLoader = null; throw error })
  return leafletLoader
}

export function CheckoutLocationMap({ position, onPositionChange, showWarning }: Props) {
  const elementRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<any>(null)
  const markerRef = useRef<any>(null)
  const onChangeRef = useRef(onPositionChange)
  const positionRef = useRef(position)
  const [mapError, setMapError] = useState('')
  useEffect(() => { onChangeRef.current = onPositionChange }, [onPositionChange])
  useEffect(() => { positionRef.current = position }, [position.lat, position.lng])

  useEffect(() => {
    let disposed = false
    void loadLeaflet().then((L) => {
      if (disposed || !elementRef.current || mapRef.current) return
      const initialPosition = positionRef.current
      const map = L.map(elementRef.current, { scrollWheelZoom: false }).setView([initialPosition.lat, initialPosition.lng], 16)
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
      }).addTo(map)
      const marker = L.marker([initialPosition.lat, initialPosition.lng], { draggable: true }).addTo(map)
      marker.on('dragend', () => {
        const point = marker.getLatLng()
        onChangeRef.current({ lat: Number(point.lat.toFixed(7)), lng: Number(point.lng.toFixed(7)) })
      })
      map.on('click', (event: any) => {
        marker.setLatLng(event.latlng)
        onChangeRef.current({ lat: Number(event.latlng.lat.toFixed(7)), lng: Number(event.latlng.lng.toFixed(7)) })
      })
      mapRef.current = map
      markerRef.current = marker
      window.setTimeout(() => map.invalidateSize(), 0)
    }).catch(() => { if (!disposed) setMapError('Interactive map could not load. Use GPS or enter your street manually.') })
    return () => {
      disposed = true
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; markerRef.current = null }
    }
  }, [])

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return
    const point = [position.lat, position.lng]
    markerRef.current.setLatLng(point)
    mapRef.current.setView(point, Math.max(mapRef.current.getZoom(), 16))
  }, [position.lat, position.lng])

  return <div className="checkout-map-interactive">
    <div ref={elementRef} className="checkout-map-interactive__canvas" aria-label="Interactive delivery map" />
    {mapError && <p className="location-pin-note" role="status">{mapError}</p>}
    <p className="checkout-map-interactive__hint">Drag the pin or tap the map to correct your delivery location.</p>
    {showWarning && <div className="checkout-map-interactive__warning" role="alert">
      <strong>⚠ Please check your location:</strong> Make sure the pin marks your correct delivery address before placing the order.
      <span lang="ur" dir="rtl">براہِ کرم مقام چیک کر لیں: آرڈر دینے سے پہلے تصدیق کریں کہ پن آپ کے درست ڈیلیوری پتے پر ہے۔</span>
      <span>Location check kar lein: order place karne se pehle dekh lein ke pin aapke bilkul sahi delivery address par hai.</span>
    </div>}
  </div>
}
