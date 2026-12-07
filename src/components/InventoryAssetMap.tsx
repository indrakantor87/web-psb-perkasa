'use client'

import { useMemo } from 'react'
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet'

export type AssetPoint = {
  type: 'ODC' | 'ODP' | 'TIANG'
  id: number
  source: 'existing' | 'pole'
  name: string
  code: string
  address: string
  latitude: number | null
  longitude: number | null
  capacity: number | null
  used: number | null
  status: string | null
}

const TYPE_COLORS: Record<AssetPoint['type'], string> = {
  ODC: '#2563eb',
  ODP: '#059669',
  TIANG: '#ea580c',
}

const TYPE_LABEL: Record<AssetPoint['type'], string> = {
  ODC: 'ODC',
  ODP: 'ODP',
  TIANG: 'Tiang',
}

function AssetMarker({ asset }: { asset: AssetPoint }) {
  if (asset.latitude === null || asset.longitude === null) return null
  const color = TYPE_COLORS[asset.type]
  return (
    <CircleMarker
      center={[asset.latitude, asset.longitude]}
      radius={asset.type === 'ODC' ? 10 : 8}
      pathOptions={{ color, fillColor: color, fillOpacity: 0.85, weight: 2 }}
    >
      <Popup>
        <div className="space-y-1 min-w-[160px]">
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ backgroundColor: color }}
            />
            <span className="text-[10px] font-bold uppercase tracking-wide text-gray-500">
              {TYPE_LABEL[asset.type]}
            </span>
          </div>
          <div className="text-sm font-bold text-gray-900">{asset.name}</div>
          {asset.code && <div className="text-[11px] text-gray-500">{asset.code}</div>}
          {asset.capacity !== null && (
            <div className="text-xs">
              <span className="font-semibold">Port:</span> {asset.used ?? 0}/{asset.capacity}
            </div>
          )}
          {asset.status && (
            <div className="text-xs">
              <span className="font-semibold">Status tiang:</span> {asset.status}
            </div>
          )}
          {asset.address && <div className="text-xs break-words">{asset.address}</div>}
          <div className="text-[10px] text-gray-400">
            {asset.latitude}, {asset.longitude}
          </div>
        </div>
      </Popup>
    </CircleMarker>
  )
}

export function InventoryAssetMap({
  assets,
  height = '420px',
}: {
  assets: AssetPoint[]
  height?: string
}) {
  const center = useMemo(() => {
    const points = assets.filter((a) => a.latitude !== null && a.longitude !== null)
    if (points.length === 0) return { lat: -6.75, lng: 111.05 }
    const lat = points.reduce((sum, p) => sum + (p.latitude as number), 0) / points.length
    const lng = points.reduce((sum, p) => sum + (p.longitude as number), 0) / points.length
    return { lat, lng }
  }, [assets])

  const zoom = assets.filter((a) => a.latitude !== null).length > 0 ? 13 : 11

  return (
    <div className="overflow-hidden rounded-xl border border-line" style={{ height }}>
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={zoom}
        style={{ height: '100%', width: '100%' }}
        scrollWheelZoom
      >
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {assets.map((asset) => (
          <AssetMarker key={`${asset.type}-${asset.source}-${asset.id}`} asset={asset} />
        ))}
      </MapContainer>
    </div>
  )
}
