'use client'

import { useEffect, useMemo, useState } from 'react'
import { CircleMarker, LayersControl, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet'
import * as L from 'leaflet'
import { Maximize2, Minimize2 } from 'lucide-react'
import type { FieldCheckpointDTO } from '@/lib/field-checkpoint'

const SESSION_COLORS: Record<string, string> = {
  PAGI: '#f59e0b',
  SORE: '#4f46e5',
}

function FitBounds({ points }: { points: Array<[number, number]> }) {
  const map = useMap()

  useEffect(() => {
    if (points.length === 0) return
    if (points.length === 1) {
      map.setView(points[0], 16)
      return
    }
    map.fitBounds(L.latLngBounds(points), { padding: [24, 24] })
  }, [map, points])

  return null
}

function SizeInvalidator({ invalidateKey }: { invalidateKey: string }) {
  const map = useMap()
  useEffect(() => {
    const timer = setTimeout(() => map.invalidateSize(), 50)
    return () => clearTimeout(timer)
  }, [invalidateKey, map])
  return null
}

function formatTime(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  })
}

export default function FieldCheckpointMap({
  checkpoints,
  invalidateKey = 'default',
  heightClass = 'h-[320px] sm:h-[380px] md:h-[460px]',
}: {
  checkpoints: FieldCheckpointDTO[]
  invalidateKey?: string
  heightClass?: string
}) {
  const plotted = useMemo(
    () =>
      checkpoints.filter(
        (item) => Number.isFinite(item.latitude) && Number.isFinite(item.longitude)
      ),
    [checkpoints]
  )

  const points = useMemo(
    () => plotted.map((item) => [item.latitude, item.longitude] as [number, number]),
    [plotted]
  )

  const center = useMemo<[number, number]>(() => {
    if (points.length === 0) return [-6.889, 110.905]
    const lat = points.reduce((sum, p) => sum + p[0], 0) / points.length
    const lng = points.reduce((sum, p) => sum + p[1], 0) / points.length
    return [lat, lng]
  }, [points])

  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    if (!isFullscreen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFullscreen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [isFullscreen])

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-[1200] bg-white dark:bg-gray-950'
          : 'relative overflow-hidden rounded-xl ring-1 ring-gray-200 dark:ring-gray-800'
      }
    >
      <div className={isFullscreen ? 'h-full w-full' : `${heightClass} w-full`}>
        <MapContainer center={center} zoom={12} scrollWheelZoom className="h-full w-full" maxZoom={19} preferCanvas>
          <LayersControl position="topleft">
            <LayersControl.BaseLayer checked name="Street (OSM)">
              <TileLayer
                attribution="&copy; OpenStreetMap contributors"
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                maxZoom={19}
                maxNativeZoom={19}
              />
            </LayersControl.BaseLayer>
            <LayersControl.BaseLayer name="Satelit (Esri)">
              <TileLayer
                attribution="Tiles &copy; Esri"
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
                maxNativeZoom={18}
              />
            </LayersControl.BaseLayer>
          </LayersControl>
          <FitBounds points={points} />
          <SizeInvalidator invalidateKey={`${invalidateKey}:${isFullscreen ? 'fs' : 'inline'}`} />
          {plotted.map((item) => {
            const color = SESSION_COLORS[item.session] ?? '#0ea5e9'
            return (
              <CircleMarker
                key={item.id}
                center={[item.latitude, item.longitude]}
                radius={9}
                pathOptions={{ color, fillColor: color, fillOpacity: 0.85, weight: 2 }}
              >
                <Popup>
                  <div className="min-w-[180px] space-y-1">
                    <div className="text-sm font-bold">{item.marketingName}</div>
                    <div className="text-xs text-gray-500">
                      {item.session === 'PAGI' ? 'Check Point Pagi' : 'Check Point Sore'} - {formatTime(item.checkInAt)}
                    </div>
                    <div className="text-xs">
                      <span className="font-semibold">Tanggal:</span> {item.date}
                    </div>
                    <div className="text-xs">
                      <span className="font-semibold">Area:</span> {item.area?.name ?? '-'}
                    </div>
                    {item.notes ? <div className="text-xs italic text-gray-600">{item.notes}</div> : null}
                    {item.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.photoUrl}
                        alt={`Foto check point ${item.marketingName}`}
                        className="mt-1 max-h-40 w-full rounded object-cover"
                      />
                    ) : null}
                    <div className="text-[10px] text-gray-400">
                      {item.latitude.toFixed(6)}, {item.longitude.toFixed(6)}
                    </div>
                  </div>
                </Popup>
              </CircleMarker>
            )
          })}
        </MapContainer>
      </div>
      <button
        type="button"
        onClick={() => setIsFullscreen((value) => !value)}
        aria-label={isFullscreen ? 'Keluar dari layar penuh' : 'Tampilkan peta layar penuh'}
        title={isFullscreen ? 'Keluar dari layar penuh (Esc)' : 'Layar penuh'}
        className="absolute right-2 top-2 z-[1300] flex h-9 w-9 items-center justify-center rounded-lg bg-white/95 text-gray-700 shadow ring-1 ring-gray-200 transition hover:bg-white dark:bg-gray-900/95 dark:text-gray-200 dark:ring-gray-700 dark:hover:bg-gray-900"
      >
        {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
      </button>
    </div>
  )
}
