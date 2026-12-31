'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { clsx } from 'clsx'
import NextImage from 'next/image'
import {
  REDAMAN_MAX_DBM,
  REDAMAN_MIN_DBM,
  parseRedamanDbm,
} from '@/lib/trouble-ticket-close-validation'

type PsbTicketDetail = {
  id: number
  customerName: string
  phoneNumber: string | null
  package: string | null
  marketingName: string | null
  description: string | null
  locationMap: string | null
  status: string
  pengawalan: string | null
  scheduledDate: string | null
  teknisi: string | null
  odpId: number | null
  portNumber: number | null
  installSn: string | null
  installNote: string | null
  installRedaman: number | null
  pembayaran: string | null
  odp: { nama_odp: string; lokasi: string | null } | null
}

type PopRow = { id: number; nama_pop: string }
type OdpRow = {
  id: number
  nama_odp: string
  wilayah: string
  kapasitas: number
  terpakai: number
  pop_id: number | null
}

const MAX_PHOTOS = 6

// Label pilihan cepat saat ODP belum terdata di sistem.
const BELUM_KMZ_LABEL = 'Belum Update KMZ'

function normalizeWaNumber(input: string | null | undefined) {
  const digits = (input || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('62')) return digits
  return digits
}

/** Kompres foto menjadi data URL (JPEG base64) agar aman dikirim sebagai JSON. */
function compressToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Gagal membaca foto'))
    reader.onload = () => {
      const img = new window.Image()
      img.onerror = () => reject(new Error('Foto tidak valid'))
      img.onload = () => {
        let width = img.width
        let height = img.height
        const maxSide = 1600
        if (width > height && width > maxSide) {
          height = Math.round(height * (maxSide / width))
          width = maxSide
        } else if (height >= width && height > maxSide) {
          width = Math.round(width * (maxSide / height))
          height = maxSide
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia'))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        const tryQuality = (quality: number) => {
          const url = canvas.toDataURL('image/jpeg', quality)
          const commaIdx = url.indexOf(',')
          const approxBytes = Math.round((url.length - commaIdx - 1) * 0.75)
          if (approxBytes <= 600 * 1024 || quality <= 0.4) {
            resolve(url)
            return
          }
          tryQuality(Math.max(0.4, quality - 0.1))
        }
        tryQuality(0.8)
      }
      img.src = reader.result as string
    }
    reader.readAsDataURL(file)
  })
}

export function PsbTicketCloseForm({ ticketId }: { ticketId: number }) {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [processingPhoto, setProcessingPhoto] = useState(false)
  const [error, setError] = useState('')
  const [ticket, setTicket] = useState<PsbTicketDetail | null>(null)
  const [installSn, setInstallSn] = useState('')
  const [installNote, setInstallNote] = useState('')
  const [pembayaran, setPembayaran] = useState('')
  const [teknisiNames, setTeknisiNames] = useState<string[]>(['', '', ''])
  const [technicianNameOptions, setTechnicianNameOptions] = useState<string[]>([])
  const [photos, setPhotos] = useState<string[]>([])
  const [redamanInput, setRedamanInput] = useState('')
  const [pops, setPops] = useState<PopRow[]>([])
  const [odps, setOdps] = useState<OdpRow[]>([])
  const [popId, setPopId] = useState('')
  const [odpId, setOdpId] = useState('')
  const [odpQuery, setOdpQuery] = useState('')
  const [odpOpen, setOdpOpen] = useState(false)
  const prefilledRef = useRef(false)

  const isClosed = (ticket?.status || '').toUpperCase() === 'CLOSE'

  useEffect(() => {
    const controller = new AbortController()
    ;(async () => {
      setLoading(true)
      setError('')
      try {
        const res = await fetch(`/api/psb-tickets/${ticketId}`, { signal: controller.signal })
        const data = (await res.json().catch(() => ({}))) as unknown
        if (!res.ok) {
          const msg = (data as { error?: string })?.error || 'Gagal memuat tiket'
          throw new Error(msg)
        }
        const detail = data as PsbTicketDetail
        setTicket(detail)
        setPembayaran(detail.pembayaran ?? '')
      } catch (e: unknown) {
        if (e instanceof DOMException && e.name === 'AbortError') return
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setLoading(false)
      }
    })()
    return () => controller.abort()
  }, [ticketId])

  // Ambil daftar POP & ODP sekali saat form dibuka (sumber dropdown POP → ODP).
  useEffect(() => {
    const controller = new AbortController()
    ;(async () => {
      try {
        const [popRes, odpRes] = await Promise.all([
          fetch('/api/odp/pop', { signal: controller.signal }),
          fetch('/api/odp?all=1', { signal: controller.signal }),
        ])
        const popData = (await popRes.json().catch(() => [])) as PopRow[]
        const odpData = (await odpRes.json().catch(() => [])) as OdpRow[]
        if (popRes.ok && Array.isArray(popData)) setPops(popData)
        if (odpRes.ok && Array.isArray(odpData)) setOdps(odpData)
      } catch (e: unknown) {
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    })()
    return () => controller.abort()
  }, [])

  // Saran nama teknisi (datalist) agar penulisan nama konsisten untuk rekap kinerja.
  useEffect(() => {
    const controller = new AbortController()
    ;(async () => {
      try {
        const res = await fetch('/api/psb-tickets/technician-names', {
          signal: controller.signal,
        })
        const data = (await res.json().catch(() => ({}))) as { names?: string[] }
        if (res.ok && Array.isArray(data.names)) setTechnicianNameOptions(data.names)
      } catch (e: unknown) {
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    })()
    return () => controller.abort()
  }, [])

  // Prefill POP/ODP bila tiket sudah diisi CS (teknisi tetap boleh mengubah).
  useEffect(() => {
    if (prefilledRef.current || !ticket) return
    if (!ticket.odpId) {
      prefilledRef.current = true
      return
    }
    if (odps.length === 0) return
    const match = odps.find((o) => o.id === ticket.odpId)
    if (!match) {
      prefilledRef.current = true
      return
    }
    setOdpId(String(match.id))
    setOdpQuery(match.nama_odp)
    const pop =
      pops.find((p) => p.id === match.pop_id) ??
      pops.find((p) => p.nama_pop.toLowerCase() === (match.wilayah || '').toLowerCase())
    if (pop) setPopId(String(pop.id))
    prefilledRef.current = true
  }, [ticket, odps, pops])

  // Opsi ODP difilter POP terpilih: cocokkan pop_id, fallback wilayah === nama_pop.
  const odpChoices = useMemo(() => {
    if (!popId) return []
    const pop = pops.find((p) => String(p.id) === popId)
    if (!pop) return []
    return odps.filter(
      (o) =>
        o.pop_id === pop.id ||
        (o.pop_id == null && (o.wilayah || '').toLowerCase() === pop.nama_pop.toLowerCase())
    )
  }, [odps, pops, popId])

  // Rekomendasi ODP difilter teks yang diketik teknisi.
  const odpSuggestions = useMemo(() => {
    const q = odpQuery.trim().toLowerCase()
    const base = odpChoices
    if (!q) return base
    return base.filter((o) => o.nama_odp.toLowerCase().includes(q))
  }, [odpChoices, odpQuery])

  const handlePopChange = (value: string) => {
    setPopId(value)
    setOdpId('')
    setOdpQuery('')
    setOdpOpen(false)
  }

  const handleOdpInput = (value: string) => {
    setOdpQuery(value)
    setOdpId('')
    setOdpOpen(true)
  }

  const selectOdp = (odp: OdpRow) => {
    setOdpId(String(odp.id))
    setOdpQuery(odp.nama_odp)
    setOdpOpen(false)
  }

  // ODP belum terdata → izinkan teks bebas (pintasan "Belum Update KMZ").
  const selectBelumUpdateKmz = () => {
    setOdpId('')
    setOdpQuery(BELUM_KMZ_LABEL)
    setOdpOpen(false)
  }

  const wa = useMemo(() => (ticket ? normalizeWaNumber(ticket.phoneNumber) : ''), [ticket])

  const handleFileChange = useCallback(
    async (picked: FileList | null) => {
      if (!picked || picked.length === 0) return
      setError('')
      const incoming = Array.from(picked)
      if (photos.length + incoming.length > MAX_PHOTOS) {
        setError(`Maksimal ${MAX_PHOTOS} foto`)
        return
      }
      setProcessingPhoto(true)
      try {
        const urls: string[] = []
        for (const f of incoming) {
          if (!f.type.startsWith('image/')) {
            setError('Hanya file gambar yang diizinkan')
            continue
          }
          if (f.size > 10 * 1024 * 1024) {
            setError('Ukuran foto maksimal 10MB')
            continue
          }
          urls.push(await compressToDataUrl(f))
        }
        if (urls.length) setPhotos((prev) => [...prev, ...urls].slice(0, MAX_PHOTOS))
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setProcessingPhoto(false)
      }
    },
    [photos.length]
  )

  const redamanValue = parseRedamanDbm(redamanInput)
  const hasRedaman = redamanValue !== null
  // ODP wajib diisi: dari daftar (odpId) atau teks bebas bila ODP belum terdata.
  const hasOdp = Boolean(odpId) || odpQuery.trim().length > 0
  // Nama teknisi: minimal 1 wajib terisi (maks 3).
  const filledTeknisiNames = teknisiNames.map((n) => n.trim()).filter((n) => n.length > 0)
  const hasTeknisi = filledTeknisiNames.length > 0

  const setTeknisiAt = (idx: number, value: string) =>
    setTeknisiNames((prev) => prev.map((v, i) => (i === idx ? value : v)))

  const handleSubmit = async () => {
    if (saving || isClosed) return
    if (!hasTeknisi) {
      setError('Nama teknisi wajib diisi minimal 1')
      return
    }
    if (!installNote.trim()) {
      setError('Catatan pemasangan wajib diisi')
      return
    }
    if (photos.length === 0) {
      setError('Upload minimal 1 foto bukti pemasangan')
      return
    }
    if (!hasRedaman) {
      setError(`Redaman optik wajib diisi (${REDAMAN_MIN_DBM} s/d ${REDAMAN_MAX_DBM} dBm)`)
      return
    }
    if (!popId) {
      setError('POP wajib dipilih')
      return
    }
    if (!hasOdp) {
      setError('ODP wajib diisi')
      return
    }
    setSaving(true)
    setError('')
    try {
      const res = await fetch(`/api/psb-tickets/${ticketId}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          installSn: installSn.trim() || null,
          installNote: installNote.trim(),
          pembayaran: pembayaran.trim() || null,
          teknisiNames: filledTeknisiNames,
          installPhotos: photos,
          installRedaman: redamanValue,
          odpId: odpId ? Number(odpId) : null,
          odpName: odpQuery.trim() || null,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) throw new Error(data.error || 'Gagal menutup tiket')
      router.push('/psb-ticket')
      router.refresh()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-gray-800 bg-gray-950 px-4 py-6 text-center text-sm text-gray-100">
        Memuat...
      </div>
    )
  }

  if (!ticket) {
    return (
      <div className="rounded-xl border border-gray-800 bg-gray-950 px-4 py-6 text-center text-sm text-gray-100">
        {error || 'Tiket tidak ditemukan'}
      </div>
    )
  }

  return (
    <div className="relative rounded-xl border border-gray-800 bg-gray-950 p-4 text-gray-100 shadow-sm">
      <div className="space-y-4 pb-28">
        <div className="text-lg font-bold">Close Ticket PSB #{ticket.id}</div>

        {error && (
          <div className="rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-200">
            {error}
          </div>
        )}

        {isClosed && (
          <div className="rounded-md border border-emerald-900 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-200">
            Tiket ini sudah terpasang.
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-md border border-gray-800 bg-gray-900 px-3 py-2">
            <div className="text-xs text-gray-400">Nama Pelanggan</div>
            <div className="break-words font-semibold">{ticket.customerName}</div>
          </div>
          <div className="rounded-md border border-gray-800 bg-gray-900 px-3 py-2">
            <div className="text-xs text-gray-400">No WA</div>
            {wa ? (
              <a
                href={`https://wa.me/${wa}`}
                target="_blank"
                rel="noreferrer"
                className="break-words font-semibold text-blue-300 hover:underline"
              >
                {ticket.phoneNumber}
              </a>
            ) : (
              <div className="break-words font-semibold">{ticket.phoneNumber || '-'}</div>
            )}
          </div>
          <div className="rounded-md border border-gray-800 bg-gray-900 px-3 py-2">
            <div className="text-xs text-gray-400">Paket</div>
            <div className="break-words font-semibold">{ticket.package || '-'}</div>
          </div>
          <div className="rounded-md border border-gray-800 bg-gray-900 px-3 py-2">
            <div className="text-xs text-gray-400">ODP / Port</div>
            <div className="break-words font-semibold">
              {ticket.odp?.nama_odp || (ticket.odpId ? `#${ticket.odpId}` : '-')}
              {ticket.portNumber ? ` / port ${ticket.portNumber}` : ''}
            </div>
          </div>
          <div className="rounded-md border border-gray-800 bg-gray-900 px-3 py-2 md:col-span-2">
            <div className="text-xs text-gray-400">Catatan PSB</div>
            <div className="whitespace-pre-wrap break-words text-sm">
              {(ticket.description || '').trim() || '-'}
            </div>
          </div>
        </div>

        {ticket.locationMap && (
          <a
            href={ticket.locationMap}
            target="_blank"
            rel="noreferrer"
            className="inline-block rounded-md border border-gray-600 bg-gray-800 px-3 py-2 text-sm font-semibold text-gray-100 hover:bg-gray-700"
          >
            Buka Lokasi
          </a>
        )}

        <div className="space-y-1">
          <div className="text-sm font-semibold">SN ONT</div>
          <input
            value={installSn}
            onChange={(e) => setInstallSn(e.target.value)}
            disabled={saving || isClosed}
            placeholder="Serial number ONT yang terpasang"
            className="w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white focus:border-gray-500 focus:outline-none"
          />
        </div>

        <div className="space-y-1">
          <div className="text-sm font-semibold">Redaman Optik (dBm)</div>
          <input
            type="number"
            step="0.1"
            min={REDAMAN_MIN_DBM}
            max={REDAMAN_MAX_DBM}
            inputMode="decimal"
            value={redamanInput}
            onChange={(e) => setRedamanInput(e.target.value)}
            disabled={saving || isClosed}
            placeholder="-20.0"
            className="w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white focus:border-gray-500 focus:outline-none"
          />
          <div className="text-[11px] text-gray-400">
            Wajib. Rentang {REDAMAN_MIN_DBM} s/d {REDAMAN_MAX_DBM} dBm.
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-sm font-semibold">Teknisi Pengerjaan</div>
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="space-y-1">
              <div className="text-xs text-gray-400">
                Teknisi {idx + 1} {idx === 0 ? '(wajib)' : '(opsional)'}
              </div>
              <input
                type="text"
                list="teknisi-name-options"
                value={teknisiNames[idx]}
                onChange={(e) => setTeknisiAt(idx, e.target.value)}
                disabled={saving || isClosed}
                placeholder={
                  idx === 0 ? 'Nama teknisi yang mengerjakan' : 'Nama teknisi tambahan (opsional)'
                }
                className="w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white focus:border-gray-500 focus:outline-none"
              />
            </div>
          ))}
          <datalist id="teknisi-name-options">
            {technicianNameOptions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <div className="text-[11px] text-gray-400">
            Wajib diisi minimal 1 nama teknisi (maks 3). Satu PSB dapat dikerjakan sampai 3 teknisi.
            Pilih dari saran atau ketik nama baru (mis. teknisi training/PKL). Close by tetap
            tercatat dari akun yang menutup.
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-sm font-semibold">Catatan Pemasangan</div>
          <textarea
            value={installNote}
            onChange={(e) => setInstallNote(e.target.value)}
            disabled={saving || isClosed}
            className="min-h-[120px] w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white focus:border-gray-500 focus:outline-none"
            placeholder="Isi catatan pemasangan di lokasi..."
          />
        </div>

        <div className="space-y-3">
          <div className="text-sm font-semibold">POP &amp; ODP</div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <div className="text-xs text-gray-400">POP</div>
              <select
                value={popId}
                onChange={(e) => handlePopChange(e.target.value)}
                disabled={saving || isClosed}
                className="w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white focus:border-gray-500 focus:outline-none"
              >
                <option value="">- Pilih POP -</option>
                {pops.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama_pop}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <div className="text-xs text-gray-400">ODP</div>
              <div className="relative">
                <input
                  type="text"
                  value={odpQuery}
                  onChange={(e) => handleOdpInput(e.target.value)}
                  onFocus={() => setOdpOpen(true)}
                  onBlur={() => window.setTimeout(() => setOdpOpen(false), 150)}
                  disabled={saving || isClosed || !popId}
                  placeholder={popId ? 'Ketik nama ODP...' : 'Pilih POP dahulu'}
                  className="w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white focus:border-gray-500 focus:outline-none disabled:opacity-50"
                />
                {odpOpen && popId && (
                  <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border border-gray-700 bg-gray-900 shadow-lg">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={selectBelumUpdateKmz}
                      className={clsx(
                        'block w-full border-b border-gray-800 px-3 py-2 text-left text-sm hover:bg-gray-800',
                        odpQuery.trim().toLowerCase() === BELUM_KMZ_LABEL.toLowerCase()
                          ? 'bg-gray-800 font-semibold text-green-300'
                          : 'text-amber-200'
                      )}
                    >
                      {BELUM_KMZ_LABEL}
                    </button>
                    {odpSuggestions.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-gray-500">
                        ODP belum terdata. Teks yang diketik akan dipakai apa adanya.
                      </div>
                    ) : (
                      odpSuggestions.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => selectOdp(o)}
                          className={clsx(
                            'block w-full px-3 py-2 text-left text-sm hover:bg-gray-800',
                            String(o.id) === odpId ? 'bg-gray-800 font-semibold text-green-300' : 'text-gray-100'
                          )}
                        >
                          {o.nama_odp}{' '}
                          <span className="text-xs text-gray-400">
                            ({o.terpakai}/{o.kapasitas > 0 ? o.kapasitas : 8})
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="text-[11px] text-gray-400">
            Wajib. Cari &amp; pilih ODP dari daftar, atau ketik teks bebas bila ODP belum terdata
            (mis. pilih {BELUM_KMZ_LABEL}).
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-sm font-semibold">Pembayaran</div>
          <select
            value={pembayaran}
            onChange={(e) => setPembayaran(e.target.value)}
            disabled={saving || isClosed}
            className="w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white focus:border-gray-500 focus:outline-none"
          >
            <option value="">- Pilih -</option>
            <option value="Cash">Cash</option>
            <option value="TF">TF</option>
          </select>
        </div>

        <div className="space-y-2">
          <div className="text-sm font-semibold">
            Foto Bukti Pemasangan (maks {MAX_PHOTOS}, max 10MB / foto)
          </div>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => handleFileChange(e.target.files)}
            disabled={saving || isClosed || processingPhoto}
            className="block w-full rounded-md border border-dashed border-gray-700 bg-gray-900/70 px-3 py-2 text-sm text-gray-200 file:mr-3 file:rounded-md file:border-0 file:bg-gray-700 file:px-3 file:py-2 file:text-sm file:font-medium file:text-gray-100 hover:file:bg-gray-600"
          />
          {processingPhoto && <div className="text-[11px] text-gray-400">Memproses foto...</div>}
          {photos.length > 0 && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {photos.map((src, idx) => (
                <div
                  key={idx}
                  className="overflow-hidden rounded-md border border-gray-800 bg-gray-900"
                >
                  <NextImage
                    src={src}
                    alt={`Foto ${idx + 1}`}
                    width={400}
                    height={200}
                    unoptimized
                    className="h-24 w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                    disabled={saving || isClosed}
                    className="w-full border-t border-gray-800 px-2 py-2 text-xs font-semibold text-red-200 hover:bg-red-950 disabled:opacity-50"
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div
        className="sticky bottom-0 -mx-4 mt-4 border-t border-gray-800 bg-gray-950/95 px-4 py-3 backdrop-blur-sm"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
      >
        <div className="flex flex-col gap-2 md:flex-row md:justify-end">
          <button
            type="button"
            onClick={() => router.push('/psb-ticket')}
            disabled={saving}
            className="rounded-md border border-gray-600 bg-gray-800 px-4 py-2 text-sm font-semibold text-gray-100 hover:bg-gray-700 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={
              saving || isClosed || !hasTeknisi || !hasRedaman || photos.length === 0 || !popId || !hasOdp
            }
            className={clsx(
              'rounded-md px-4 py-2 text-sm font-semibold text-white disabled:opacity-50',
              saving ? 'bg-gray-500' : 'bg-green-600 hover:bg-green-700'
            )}
          >
            {saving ? 'Menyimpan...' : 'Simpan Close'}
          </button>
        </div>
      </div>
    </div>
  )
}
