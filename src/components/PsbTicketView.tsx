'use client'

import { useCallback, useEffect, useState } from 'react'
import { clsx } from 'clsx'
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  X,
} from 'lucide-react'
import NextImage from 'next/image'
import { Card } from '@/components/ui/Card'

type PsbTicketRow = {
  id: number
  customerName: string
  phoneNumber: string | null
  package: string | null
  marketingName: string | null
  marketingPhone?: string | null
  description: string | null
  locationMap: string | null
  status: string
  hasPhoto?: boolean
  pengawalan: string | null
  priority: string | null
  dispatchedAt: string | null
  dispatchedBy?: { name: string } | null
  unassignedAt?: string | null
  unassignedBy?: { name: string } | null
  unassignReason?: string | null
  scheduledDate: string | null
  assignedTechnicianId: number | null
  teknisi: string | null
  odpId: number | null
  portNumber: number | null
  installedDate: string | null
  installSn: string | null
  installNote: string | null
  installRedaman: number | null
  installPhotos: string[] | null
  installPhotoIds?: number[] | null
  odp: { nama_odp: string; lokasi: string | null } | null
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

/** Format "YYYY-MM-DD..." tanpa pergeseran zona waktu. */
function formatDateOnly(value: string | null | undefined) {
  if (!value) return '-'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!m) return '-'
  const idx = parseInt(m[2], 10) - 1
  return `${m[3]} ${MONTHS_SHORT[idx] ?? m[2]} ${m[1]}`
}

/** Format timestamp jejak audit (ISO) menjadi dd/MM/yyyy HH:mm menurut zona Asia/Jakarta. */
function formatAuditDateTime(value: string | null | undefined) {
  if (!value) return '-'
  const d = new Date(value)
  if (isNaN(d.getTime())) return '-'
  const shifted = new Date(d.getTime() + 7 * 60 * 60 * 1000)
  const day = String(shifted.getUTCDate()).padStart(2, '0')
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const year = shifted.getUTCFullYear()
  const hh = String(shifted.getUTCHours()).padStart(2, '0')
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0')
  return `${day}/${month}/${year} ${hh}:${mm}`
}

/** Tanggal hari ini menurut zona Asia/Jakarta sebagai "YYYY-MM-DD". */
function todayJakartaKey() {
  const shifted = new Date(Date.now() + 7 * 60 * 60 * 1000)
  const y = shifted.getUTCFullYear()
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const da = String(shifted.getUTCDate()).padStart(2, '0')
  return `${y}-${mo}-${da}`
}

function normalizeWaNumber(input: string | null | undefined) {
  const digits = (input || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('62')) return digits
  return digits
}

/** Ringkasan tiket PSB terpasang siap-kirim ke WhatsApp. */
function buildClosedSummary(row: PsbTicketRow) {
  const odpLabel = row.odp?.nama_odp || (row.odpId ? `#${row.odpId}` : '-')
  const portLabel = row.portNumber ? ` / port ${row.portNumber}` : ''
  return [
    'LAPORAN PSB - TERPASANG',
    `Nama: ${row.customerName || '-'}`,
    `No WA: ${row.phoneNumber || '-'}`,
    `Paket: ${row.package || '-'}`,
    `Marketing: ${row.marketingName || '-'}`,
    `ODP: ${odpLabel}${portLabel}`,
    `SN: ${row.installSn || '-'}`,
    `Redaman: ${row.installRedaman != null ? `${row.installRedaman} dBm` : '-'}`,
    `Teknisi: ${row.teknisi || '-'}`,
    `Terpasang: ${formatDateOnly(row.installedDate)}`,
    `Catatan: ${(row.installNote || '').trim() || '-'}`,
  ].join('\n')
}

/**
 * Template pesan ke marketing: memberi tahu bahwa data akan dipasang dan
 * meminta marketing melakukan pengawalan.
 */
function buildMarketingNotifyText(row: PsbTicketRow) {
  const odpLabel = row.odp?.nama_odp || (row.odpId ? `#${row.odpId}` : '-')
  const portLabel = row.portNumber ? ` / port ${row.portNumber}` : ''
  const location = (row.locationMap || '').trim()
  return [
    '*NOTIFIKASI PEMASANGAN PSB*',
    '',
    'Mohon dilakukan PENGAWALAN untuk data pelanggan berikut yang akan dipasang:',
    '',
    `Nama: ${row.customerName || '-'}`,
    `No WA: ${row.phoneNumber || '-'}`,
    `Paket: ${row.package || '-'}`,
    `Marketing: ${row.marketingName || '-'}`,
    `Jadwal: ${formatDateOnly(row.scheduledDate)}`,
    `ODP: ${odpLabel}${portLabel}`,
    `Lokasi: ${location || '-'}`,
    `Catatan: ${(row.description || '').trim() || '-'}`,
  ].join('\n')
}

export function PsbTicketView() {
  const [date, setDate] = useState(() => todayJakartaKey())
  const [month, setMonth] = useState(() => todayJakartaKey().slice(0, 7))
  const [pageSize, setPageSize] = useState(25)
  const [status, setStatus] = useState<'open' | 'close'>('open')
  const [rows, setRows] = useState<PsbTicketRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<number | null>(null)

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true)
      setError('')
      try {
        const params = new URLSearchParams()
        params.set('status', status)
        if (status === 'close') {
          // Riwayat PSB selesai: disaring per bulan agar ringan & ter-reset tiap bulan.
          params.set('month', month)
          params.set('limit', String(pageSize))
        } else if (date) {
          params.set('date', date)
        }
        const res = await fetch(`/api/psb-tickets?${params.toString()}`, {
          signal,
          cache: 'no-store',
        })
        const data = (await res.json().catch(() => [])) as unknown
        if (!res.ok) {
          const msg = (data as { error?: string })?.error || 'Gagal memuat data'
          throw new Error(msg)
        }
        setRows(Array.isArray(data) ? (data as PsbTicketRow[]) : [])
      } catch (e: unknown) {
        if (e instanceof DOMException && e.name === 'AbortError') return
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setLoading(false)
      }
    },
    [status, date, month, pageSize]
  )

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  const tabClass = (active: boolean) =>
    clsx(
      'px-3 py-1.5 text-sm font-semibold transition',
      active ? 'bg-gray-100 text-gray-900' : 'bg-transparent text-gray-200 hover:bg-gray-800'
    )

  const todayKey = todayJakartaKey()
  // Terlambat = jadwal sudah lewat dari hari ini dan tiket belum selesai.
  const isLateRow = (row: PsbTicketRow) =>
    (row.status || '').toUpperCase() !== 'CLOSE' &&
    !!row.scheduledDate &&
    row.scheduledDate.slice(0, 10) < todayKey
  const lateCount = rows.filter(isLateRow).length

  const handleCopySummary = async (row: PsbTicketRow) => {
    try {
      await navigator.clipboard.writeText(buildClosedSummary(row))
      setCopiedId(row.id)
      window.setTimeout(() => setCopiedId((prev) => (prev === row.id ? null : prev)), 1500)
    } catch {
      setError('Gagal menyalin ringkasan tiket.')
    }
  }

  return (
    <div className="space-y-3">
      <Card className="border-gray-800 bg-gray-950 p-3 text-gray-100">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex overflow-hidden rounded-md border border-gray-700">
            <button
              type="button"
              onClick={() => setStatus('open')}
              className={tabClass(status === 'open')}
            >
              Belum Terpasang
            </button>
            <button
              type="button"
              onClick={() => setStatus('close')}
              className={tabClass(status === 'close')}
            >
              Selesai
            </button>
          </div>

          {status === 'open' ? (
            <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-400">
              Tanggal
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded-md border border-gray-700 bg-gray-900 px-2 py-1.5 text-sm font-normal text-white focus:border-gray-500 focus:outline-none"
              />
            </label>
          ) : (
            <>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-400">
                Bulan
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="rounded-md border border-gray-700 bg-gray-900 px-2 py-1.5 text-sm font-normal text-white focus:border-gray-500 focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-400">
                Tampil
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(parseInt(e.target.value, 10))}
                  className="rounded-md border border-gray-700 bg-gray-900 px-2 py-1.5 text-sm font-normal text-white focus:border-gray-500 focus:outline-none"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </label>
            </>
          )}

          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-gray-700 bg-gray-900 px-3 py-1.5 text-sm font-semibold text-gray-100 hover:bg-gray-800 disabled:opacity-50"
          >
            <RefreshCw className={clsx('h-4 w-4', loading && 'animate-spin')} />
            Muat Ulang
          </button>

          <span className="ml-auto flex items-center gap-2 text-xs font-semibold text-gray-400">
            {lateCount > 0 && (
              <span className="inline-flex items-center rounded-full border border-red-500/50 bg-red-500/20 px-2 py-0.5 font-extrabold text-red-300">
                {lateCount} TERLAMBAT
              </span>
            )}
            {rows.length} tiket
          </span>
        </div>
      </Card>

      {error && (
        <div className="rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-gray-800 bg-gray-950 px-4 py-6 text-center text-sm text-gray-100">
          Memuat...
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-gray-800 bg-gray-950 px-4 py-8 text-center text-sm text-gray-300">
          Tidak ada tiket PSB untuk filter ini.
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => {
            const isClosed = (r.status || '').toUpperCase() === 'CLOSE'
            const isLate = isLateRow(r)
            const wa = normalizeWaNumber(r.phoneNumber)
            const marketingWa = normalizeWaNumber(r.marketingPhone)
            const mapsHref = (r.locationMap || '').trim()
            const odpLabel = r.odp?.nama_odp || (r.odpId ? `#${r.odpId}` : '-')
            const portLabel = r.portNumber ? ` / port ${r.portNumber}` : ''
            const expanded = expandedId === r.id
            // §13.5: pakai file store bila ada id; fallback ke base64 lama.
            const photoIds = Array.isArray(r.installPhotoIds) ? r.installPhotoIds : []
            const photos = photoIds.length > 0
              ? photoIds.map((id) => `/api/psb-tickets/photos/${id}`)
              : (Array.isArray(r.installPhotos) ? r.installPhotos : [])

            return (
              <div key={r.id} className="rounded-lg border border-gray-800 bg-black text-white">
                <button
                  type="button"
                  onClick={() => setExpandedId((prev) => (prev === r.id ? null : r.id))}
                  className="w-full px-4 py-3 text-left"
                >
                  <div className="flex items-start gap-3">
                    <Package
                      className={clsx(
                        'mt-0.5 h-6 w-6',
                        isClosed ? 'text-emerald-400' : isLate ? 'text-red-400' : 'text-amber-400'
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-bold tracking-wide">
                        <span className="break-words">{r.customerName}</span>
                        <span
                          className={clsx(
                            'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-extrabold tracking-wide',
                            isClosed
                              ? 'border border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                              : 'border border-amber-500/50 bg-amber-500/20 text-amber-300'
                          )}
                        >
                          {isClosed ? 'TERPASANG' : 'BELUM TERPASANG'}
                        </span>
                        {isLate && (
                          <span className="inline-flex items-center rounded-full border border-red-500/50 bg-red-500/20 px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-red-300">
                            TERLAMBAT
                          </span>
                        )}
                        <span className="text-[11px] font-semibold text-gray-400">#{r.id}</span>
                      </div>
                      <div className="mt-1 break-words text-xs text-gray-300">
                        {r.package || '-'} • {r.marketingName || '-'}
                      </div>
                      <div className="mt-1 break-words text-xs text-gray-400">
                        Jadwal: {formatDateOnly(r.scheduledDate)} • ODP {odpLabel}
                        {portLabel}
                      </div>
                    </div>
                    <div className="pt-0.5 text-gray-300">
                      {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </div>
                  </div>
                </button>

                {expanded && (
                  <div className="space-y-2 px-4 pb-4 text-sm">
                    <div className="rounded-md bg-gray-900 px-3 py-2">
                      <div className="text-xs text-gray-400">No WA</div>
                      {wa ? (
                        <a
                          href={`https://wa.me/${wa}`}
                          target="_blank"
                          rel="noreferrer"
                          className="break-words font-semibold text-blue-300 hover:underline"
                        >
                          {r.phoneNumber}
                        </a>
                      ) : (
                        <div className="break-words font-semibold">{r.phoneNumber || '-'}</div>
                      )}
                    </div>
                    <div className="rounded-md bg-gray-900 px-3 py-2">
                      <div className="text-xs text-gray-400">Paket</div>
                      <div className="break-words font-semibold">{r.package || '-'}</div>
                    </div>
                    <div className="rounded-md bg-gray-900 px-3 py-2">
                      <div className="text-xs text-gray-400">Marketing</div>
                      <div className="break-words font-semibold">{r.marketingName || '-'}</div>
                      {marketingWa ? (
                        <a
                          href={`https://wa.me/${marketingWa}?text=${encodeURIComponent(buildMarketingNotifyText(r))}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-block break-words text-xs font-medium text-emerald-300 hover:underline"
                        >
                          WA Marketing: {r.marketingPhone}
                        </a>
                      ) : (
                        <div className="mt-0.5 break-words text-xs text-gray-500">
                          {r.marketingName ? 'No WA marketing belum tersedia' : ''}
                        </div>
                      )}
                    </div>
                    {r.hasPhoto && (
                      <div className="rounded-md bg-gray-900 px-3 py-2">
                        <div className="text-xs text-gray-400">Foto Rumah</div>
                        <button
                          type="button"
                          onClick={() => setPhotoPreview(`/api/tickets/${r.id}/photo`)}
                          className="mt-1 block w-full"
                          aria-label="Perbesar foto rumah"
                        >
                          <NextImage
                            src={`/api/tickets/${r.id}/photo`}
                            alt="Foto Rumah"
                            width={400}
                            height={260}
                            unoptimized
                            className="h-44 w-full rounded-md border border-gray-800 object-cover"
                          />
                        </button>
                        <div className="mt-1 text-[11px] text-gray-500">Ketuk foto untuk memperbesar</div>
                      </div>
                    )}
                    <div className="rounded-md bg-gray-900 px-3 py-2">
                      <div className="text-xs text-gray-400">ODP / Port</div>
                      <div className="break-words font-semibold">
                        {odpLabel}
                        {portLabel}
                        {r.odp?.lokasi ? ` • ${r.odp.lokasi}` : ''}
                      </div>
                    </div>
                    {(r.pengawalan || '').trim() && (
                      <div className="rounded-md bg-gray-900 px-3 py-2">
                        <div className="text-xs text-gray-400">Pengawalan</div>
                        <div className="whitespace-pre-wrap break-words">{r.pengawalan}</div>
                      </div>
                    )}
                    {(r.priority || '').trim() && (
                      <div className="rounded-md bg-gray-900 px-3 py-2">
                        <div className="text-xs text-gray-400">Prioritas</div>
                        <div className="whitespace-pre-wrap break-words">{r.priority}</div>
                      </div>
                    )}
                    <div className="rounded-md bg-gray-900 px-3 py-2">
                      <div className="text-xs text-gray-400">Catatan</div>
                      <div className="whitespace-pre-wrap break-words">{(r.description || '').trim() || '-'}</div>
                    </div>
                    {r.dispatchedAt && (
                      <div className="rounded-md bg-gray-900 px-3 py-2">
                        <div className="text-xs text-gray-400">Dijadwalkan Oleh</div>
                        <div className="break-words font-semibold">
                          {r.dispatchedBy?.name || 'CS'} • {formatAuditDateTime(r.dispatchedAt)}
                        </div>
                      </div>
                    )}

                    {isClosed && (
                      <div className="rounded-md border border-emerald-900 bg-emerald-950/40 px-3 py-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" />
                          Bukti Pemasangan
                        </div>
                        <div className="mt-1 space-y-1 text-xs text-gray-200">
                          <div>SN: {r.installSn || '-'}</div>
                          <div>Redaman: {r.installRedaman != null ? `${r.installRedaman} dBm` : '-'}</div>
                          <div>Teknisi: {r.teknisi || '-'}</div>
                          <div>Terpasang: {formatDateOnly(r.installedDate)}</div>
                          <div className="whitespace-pre-wrap break-words">
                            Catatan: {(r.installNote || '').trim() || '-'}
                          </div>
                        </div>
                        {photos.length > 0 && (
                          <div className="mt-2 grid grid-cols-3 gap-2">
                            {photos.slice(0, 6).map((src, idx) => (
                              <NextImage
                                key={idx}
                                src={src}
                                alt={`Bukti ${idx + 1}`}
                                width={300}
                                height={200}
                                unoptimized
                                className="h-20 w-full rounded-md border border-gray-800 object-cover"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <a
                        href={mapsHref || '#'}
                        target={mapsHref ? '_blank' : undefined}
                        rel={mapsHref ? 'noreferrer' : undefined}
                        onClick={(e) => {
                          if (!mapsHref) e.preventDefault()
                        }}
                        className={clsx(
                          'inline-flex items-center justify-center gap-1.5 rounded-md border border-gray-600 bg-gray-800 px-3 py-3 text-center text-sm font-semibold text-gray-100 hover:bg-gray-700',
                          !mapsHref && 'pointer-events-none opacity-50'
                        )}
                      >
                        <MapPin className="h-4 w-4" />
                        Buka Lokasi
                      </a>
                      {!isClosed ? (
                        <button
                          type="button"
                          onClick={() => {
                            window.location.href = `/psb-ticket/close/${r.id}`
                          }}
                          className="rounded-md bg-green-600 px-3 py-3 text-center text-sm font-semibold text-white hover:bg-green-700"
                        >
                          Selesai / Close
                        </button>
                      ) : (
                        <a
                          href={wa ? `https://wa.me/${wa}` : '#'}
                          target={wa ? '_blank' : undefined}
                          rel={wa ? 'noreferrer' : undefined}
                          onClick={(e) => {
                            if (!wa) e.preventDefault()
                          }}
                          className={clsx(
                            'inline-flex items-center justify-center gap-1.5 rounded-md border border-gray-600 bg-gray-800 px-3 py-3 text-center text-sm font-semibold text-gray-100 hover:bg-gray-700',
                            !wa && 'pointer-events-none opacity-50'
                          )}
                        >
                          <Phone className="h-4 w-4" />
                          Chat WA
                        </a>
                      )}
                    </div>

                    {isClosed && (
                      <button
                        type="button"
                        onClick={() => void handleCopySummary(r)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-900/40 px-3 py-2.5 text-sm font-semibold text-emerald-200 hover:bg-emerald-900/70"
                      >
                        {copiedId === r.id ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                        {copiedId === r.id ? 'Tersalin' : 'Salin Ringkasan'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {photoPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Foto Rumah"
          onClick={() => setPhotoPreview(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4"
        >
          <button
            type="button"
            aria-label="Tutup foto"
            onClick={() => setPhotoPreview(null)}
            className="absolute right-4 top-4 rounded-full bg-black/60 p-2 text-white hover:bg-black/80"
          >
            <X size={22} />
          </button>
          <NextImage
            src={photoPreview}
            alt="Foto Rumah"
            width={1200}
            height={1600}
            unoptimized
            onClick={(e) => e.stopPropagation()}
            className="h-auto w-auto max-h-[85vh] max-w-full rounded-lg object-contain"
          />
        </div>
      )}
    </div>
  )
}
