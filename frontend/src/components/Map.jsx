import { useEffect, useMemo, useRef } from 'react'
import L from 'leaflet'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

const PIN_STYLES = {
  rider: { color: '#E53935', symbol: '🛵' },
  available: { color: '#16A34A', symbol: '🛵' },
  busy: { color: '#F59E0B', symbol: '🛵' },
  offline: { color: '#64748B', symbol: '🛵' },
  restaurant: { color: '#172033', symbol: '🍽' },
  customer: { color: '#E53935', symbol: '🏠' },
  destination: { color: '#E53935', symbol: '📍' },
  order: { color: '#172033', symbol: '📦' },
  pickup: { color: '#172033', symbol: '🍽' },
  default: { color: '#172033', symbol: '📍' },
}

function pinIcon(type, label, pulse) {
  const style = PIN_STYLES[type] || PIN_STYLES.default
  const display = label || style.symbol
  return L.divIcon({
    className: 'tomato-pin-wrap',
    html: `<div class="tomato-pin ${pulse ? 'tomato-pin-ring' : ''}" style="--pin:${style.color}"><span>${display}</span></div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 30],
    popupAnchor: [0, -30],
  })
}

function MapEffects({ center, zoom, markers, route, extraRoutes = [], fitKey, autoFit, onMapClick }) {
  const map = useMap()
  const dataRef = useRef({ markers, route, extraRoutes, center, zoom })
  dataRef.current = { markers, route, extraRoutes, center, zoom }

  useMapEvents({
    click(event) {
      onMapClick?.({ lat: Number(event.latlng.lat.toFixed(6)), lng: Number(event.latlng.lng.toFixed(6)) })
    },
  })

  useEffect(() => {
    const { markers: currentMarkers, route: currentRoute, extraRoutes: currentExtras, center: currentCenter, zoom: currentZoom } = dataRef.current
    if (!autoFit) {
      if (currentCenter) map.setView([currentCenter.lat, currentCenter.lng], currentZoom, { animate: false })
      return
    }
    const points = [
      ...currentMarkers.map((marker) => marker.position).filter(Boolean),
      ...(currentRoute || []),
      ...currentExtras.flatMap((entry) => entry.points || []),
    ].filter((point) => Number.isFinite(point?.lat) && Number.isFinite(point?.lng))
    if (!points.length) return
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], currentZoom, { animate: false })
    } else {
      const bounds = L.latLngBounds(points.map((point) => [point.lat, point.lng]))
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: Math.max(13, currentZoom) })
    }
    // Deliberately keyed by fitKey: live marker updates must not reset the user's pan/zoom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, autoFit, map])

  return null
}

export default function Map({
  center = { lat: 9.9252, lng: 78.1198 },
  zoom = 13,
  markers = [],
  route = [],
  extraRoutes = [],
  height = '360px',
  className = '',
  fitKey = 'default',
  autoFit = true,
  onMapClick,
  showZoomControls = true,
}) {
  const centerLatLng = useMemo(() => [center.lat, center.lng], [center.lat, center.lng])
  const validMarkers = markers.filter((marker) => marker.position && Number.isFinite(marker.position.lat) && Number.isFinite(marker.position.lng))
  const validRoute = (route || []).filter((point) => Number.isFinite(point?.lat) && Number.isFinite(point?.lng))

  return (
    <div className={`overflow-hidden rounded-2xl border border-line ${className}`} style={{ height }}>
      <MapContainer
        center={centerLatLng}
        zoom={zoom}
        style={{ height: '100%', width: '100%' }}
        scrollWheelZoom={false}
        zoomControl={showZoomControls}
        className={onMapClick ? 'cursor-crosshair' : ''}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        {validRoute.length >= 2 && (
          <Polyline positions={validRoute.map((point) => [point.lat, point.lng])} pathOptions={{ color: '#E53935', weight: 4, opacity: 0.85, dashArray: '2 8', lineCap: 'round' }} />
        )}
        {extraRoutes.map((entry, index) =>
          (entry.points || []).length >= 2 ? (
            <Polyline
              key={entry.id || index}
              positions={entry.points.map((point) => [point.lat, point.lng])}
              pathOptions={{ color: entry.color || '#172033', weight: 3, opacity: 0.55, dashArray: entry.dashArray || '2 8' }}
            />
          ) : null,
        )}
        {validMarkers.map((marker, index) => (
          <Marker
            key={marker.id || `${marker.type}-${index}`}
            position={[marker.position.lat, marker.position.lng]}
            icon={pinIcon(marker.type, marker.label, marker.pulse)}
            eventHandlers={{ click: marker.onClick }}
          >
            {(marker.popup || marker.title) && (
              <Popup>
                {marker.popup || (
                  <div>
                    <strong>{marker.title}</strong>
                    {marker.description && <div style={{ marginTop: 4 }}>{marker.description}</div>}
                  </div>
                )}
              </Popup>
            )}
          </Marker>
        ))}
        <MapEffects
          center={center}
          zoom={zoom}
          markers={validMarkers}
          route={validRoute}
          extraRoutes={extraRoutes}
          fitKey={fitKey}
          autoFit={autoFit}
          onMapClick={onMapClick}
        />
      </MapContainer>
    </div>
  )
}
