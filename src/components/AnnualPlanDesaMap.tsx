'use client'

import { useEffect, useMemo, useState } from 'react'
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { Maximize2, Minimize2 } from 'lucide-react'
import { clsx } from 'clsx'
import * as L from 'leaflet'

export type AnnualPlanDesaMapPoint = {
  id: number
  year: number
  namaDesa: string
  kecamatan: string
  statusPerijinan: string | null
  statusJaringan: string | null
  picPerijinan: string | null
  targetOpenMonth: number | null
  latitude: number | null
  longitude: number | null
}

/** Titik tengah Kabupaten Pati (fallback bila belum ada koordinat). */
const PATI_CENTER: [number, number] = [-6.7559, 111.0387]
const MARKER_COLOR = '#2563eb'

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

const formatMonthLabel = (month: number | null, year: number) =>
  month && month >= 1 && month <= 12 ? `${MONTH_NAMES[month - 1]} ${year}` : '-'

function isValidPoint(row: AnnualPlanDesaMapPoint): boolean {
  return Number.isFinite(row.latitude) && Number.isFinite(row.longitude)
}

function MapFocus({
  points,
  focusId,
  rows,
}: {
  points: Array<[number, number]>
  focusId: number | null
  rows: AnnualPlanDesaMapPoint[]
}) {
  const map = useMap()

  useEffect(() => {
    if (focusId) {
      const target = rows.find((row) => row.id === focusId)
      if (target && isValidPoint(target)) {
        map.flyTo([Number(target.latitude), Number(target.longitude)], 15, { duration: 1 })
        return
      }
    }
    if (points.length === 0) return
    if (points.length === 1) {
      map.setView(points[0], 14)
      return
    }
    map.fitBounds(L.latLngBounds(points), { padding: [24, 24] })
  }, [map, points, focusId, rows])

  return null
}

function MapSizeInvalidator({ trigger }: { trigger: boolean }) {
  const map = useMap()
  useEffect(() => {
    const timer = setTimeout(() => map.invalidateSize(), 60)
    return () => clearTimeout(timer)
  }, [trigger, map])
  return null
}

/**
 * Peta sebaran target desa: marker warna tunggal dengan info lengkap di popup.
 * Peta dapat ditampilkan dalam mode layar penuh (full screen).
 */
export function AnnualPlanDesaMap({
  rows,
  focusId = null,
  heightClass = 'h-[320px] sm:h-[440px]',
}: {
  rows: AnnualPlanDesaMapPoint[]
  focusId?: number | null
  heightClass?: string
}) {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const points = useMemo(
    () => rows.filter(isValidPoint).map((row) => [Number(row.latitude), Number(row.longitude)] as [number, number]),
    [rows]
  )
  const center = useMemo<[number, number]>(() => {
    if (points.length === 0) return PATI_CENTER
    const lat = points.reduce((sum, p) => sum + p[0], 0) / points.length
    const lng = points.reduce((sum, p) => sum + p[1], 0) / points.length
    return [lat, lng]
  }, [points])

  useEffect(() => {
    if (!isFullscreen) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFullscreen(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isFullscreen])

  return (
    <div
      className={clsx(
        'overflow-hidden border border-line bg-surface',
        isFullscreen ? 'fixed inset-0 z-[2000] h-screen w-screen rounded-none' : `rounded-xl ${heightClass}`
      )}
    >
      <div className="relative h-full w-full">
        <MapContainer center={center} zoom={10} scrollWheelZoom className="h-full w-full">
          <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
          />
          <MapFocus points={points} focusId={focusId} rows={rows} />
          <MapSizeInvalidator trigger={isFullscreen} />
          {rows.filter(isValidPoint).map((row) => {
            const isFocused = focusId === row.id
            return (
              <CircleMarker
                key={row.id}
                center={[Number(row.latitude), Number(row.longitude)]}
                radius={isFocused ? 11 : 7}
                pathOptions={{
                  color: MARKER_COLOR,
                  fillColor: MARKER_COLOR,
                  fillOpacity: 0.85,
                  weight: isFocused ? 4 : 2,
                }}
              >
                <Popup>
                  <div className="min-w-[180px] space-y-1">
                    <div className="text-sm font-bold">{row.namaDesa}</div>
                    <div className="text-xs text-gray-500">Kec. {row.kecamatan}</div>
                    <div className="mt-1.5 space-y-0.5 text-xs">
                      <div>
                        <span className="font-semibold">Status perijinan:</span> {row.statusPerijinan || '-'}
                      </div>
                      <div>
                        <span className="font-semibold">Status jaringan:</span> {row.statusJaringan || '-'}
                      </div>
                      <div>
                        <span className="font-semibold">PIC:</span> {row.picPerijinan || '-'}
                      </div>
                      <div>
                        <span className="font-semibold">Target open jualan:</span>{' '}
                        {formatMonthLabel(row.targetOpenMonth, row.year)}
                      </div>
                    </div>
                    <div className="pt-0.5 text-[10px] text-gray-400">
                      {Number(row.latitude).toFixed(5)}, {Number(row.longitude).toFixed(5)}
                    </div>
                  </div>
                </Popup>
              </CircleMarker>
            )
          })}
        </MapContainer>
        <button
          type="button"
          onClick={() => setIsFullscreen((value) => !value)}
          aria-label={isFullscreen ? 'Keluar dari layar penuh' : 'Tampilkan peta layar penuh'}
          title={isFullscreen ? 'Keluar dari layar penuh' : 'Layar penuh'}
          className="absolute right-3 top-3 z-[1000] inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface/95 px-2.5 py-2 text-xs font-semibold text-ink shadow-sm backdrop-blur transition-colors hover:bg-surface-muted"
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          <span className="hidden sm:inline">{isFullscreen ? 'Keluar' : 'Layar Penuh'}</span>
        </button>
      </div>
    </div>
  )
}

const pickerIcon = L.divIcon({
  className: '',
  html: '<div style="width:18px;height:18px;border-radius:9999px;background:#2563eb;border:3px solid #ffffff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
})

function PickCapture({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click: (event) => onPick(event.latlng.lat, event.latlng.lng),
  })
  return null
}

function PickerRecenter({ latitude, longitude }: { latitude: number | null; longitude: number | null }) {
  const map = useMap()
  useEffect(() => {
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      map.setView([Number(latitude), Number(longitude)], Math.max(map.getZoom(), 13))
    }
  }, [latitude, longitude, map])
  return null
}

/**
 * Pemilih koordinat: klik peta untuk menaruh titik, atau geser marker untuk
 * koreksi manual. Dipakai di form desa.
 */
export function AnnualPlanLocationPicker({
  latitude,
  longitude,
  onChange,
  heightClass = 'h-[260px]',
}: {
  latitude: number | null
  longitude: number | null
  onChange: (latitude: number, longitude: number) => void
  heightClass?: string
}) {
  const hasPoint = Number.isFinite(latitude) && Number.isFinite(longitude)
  const center: [number, number] = hasPoint ? [Number(latitude), Number(longitude)] : PATI_CENTER

  return (
    <div className={`overflow-hidden rounded-lg border border-line ${heightClass}`}>
      <MapContainer center={center} zoom={hasPoint ? 14 : 10} scrollWheelZoom className="h-full w-full">
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <PickCapture onPick={onChange} />
        <PickerRecenter latitude={latitude} longitude={longitude} />
        {hasPoint && (
          <Marker
            position={[Number(latitude), Number(longitude)]}
            icon={pickerIcon}
            draggable
            eventHandlers={{
              dragend: (event) => {
                const latlng = (event.target as L.Marker).getLatLng()
                onChange(latlng.lat, latlng.lng)
              },
            }}
          />
        )}
      </MapContainer>
    </div>
  )
}
