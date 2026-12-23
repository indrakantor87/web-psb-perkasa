'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Camera, CheckCircle2, Loader2, MapPin, RefreshCw, X } from 'lucide-react'
import {
  CHECKPOINT_SESSION_LABELS,
  jakartaHour,
  jakartaTodayKey,
  type CheckpointSession,
  type FieldAssignmentDTO,
  type FieldCheckpointDTO,
} from '@/lib/field-checkpoint'

function formatDateKey(key: string) {
  const [year, month, day] = key.split('-').map(Number)
  if (!year || !month || !day) return key
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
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

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('Perangkat tidak mendukung layanan lokasi'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      (positionError) => reject(new Error(positionError.message || 'Gagal mengambil lokasi')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    )
  })
}

async function compressImage(file: File, maxSize = 1280, quality = 0.7): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Gagal membaca foto'))
    reader.readAsDataURL(file)
  })

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Gagal memuat foto'))
    img.src = dataUrl
  })

  const scale = Math.min(1, maxSize / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return dataUrl
  context.drawImage(image, 0, 0, width, height)
  return canvas.toDataURL('image/jpeg', quality)
}

export function FieldCheckpointSales() {
  const [today, setToday] = useState(() => jakartaTodayKey())
  const [selectedDate, setSelectedDate] = useState(() => jakartaTodayKey())
  const [assignment, setAssignment] = useState<FieldAssignmentDTO | null>(null)
  const [checkpoints, setCheckpoints] = useState<FieldCheckpointDTO[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [hour, setHour] = useState(() => jakartaHour(new Date()))
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc')
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)

  const isToday = selectedDate === today

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [assignRes, checkRes] = await Promise.all([
        fetch(`/api/field-assignments?date=${selectedDate}`, { cache: 'no-store' }),
        fetch(`/api/field-checkpoints?date=${selectedDate}`, { cache: 'no-store' }),
      ])
      if (!assignRes.ok) throw new Error('Gagal memuat penugasan')
      if (!checkRes.ok) throw new Error('Gagal memuat check point')
      const assignData: FieldAssignmentDTO[] = await assignRes.json()
      setAssignment(assignData[0] ?? null)
      setCheckpoints(await checkRes.json())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Terjadi kesalahan')
    } finally {
      setLoading(false)
    }
  }, [selectedDate])

  useEffect(() => {
    void load()
  }, [load])

  const sortedCheckpoints = useMemo(() => {
    const list = [...checkpoints]
    list.sort((a, b) => {
      const byTime = a.checkInAt.localeCompare(b.checkInAt)
      return sortDir === 'asc' ? byTime : -byTime
    })
    return list
  }, [checkpoints, sortDir])

  useEffect(() => {
    const timer = setInterval(() => {
      setToday(jakartaTodayKey())
      setHour(jakartaHour(new Date()))
    }, 60_000)
    return () => clearInterval(timer)
  }, [])

  const checkpointFor = (session: CheckpointSession) =>
    checkpoints.find((item) => item.session === session)

  return (
    <div className="space-y-4">
      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" /> {success}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <CalendarDays className="h-5 w-5 shrink-0 text-gray-500" />
        <input
          type="date"
          value={selectedDate}
          onChange={(event) => setSelectedDate(event.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
        />
        <span className="text-sm text-gray-500">{formatDateKey(selectedDate)}</span>
        {!isToday ? (
          <button
            type="button"
            onClick={() => setSelectedDate(today)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            Hari Ini
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
          Memuat data check point...
        </div>
      ) : (
        <>
          {assignment ? (
            <>
              <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
                <div className="text-xs font-semibold uppercase text-gray-500">
                  {isToday ? 'Penugasan Hari Ini' : `Penugasan ${formatDateKey(selectedDate)}`}
                </div>
                <div className="mt-1 text-sm text-gray-700 dark:text-gray-200">
                  Area Pagi: <span className="font-semibold">{assignment.areaPagi?.name ?? '-'}</span>
                </div>
                <div className="text-sm text-gray-700 dark:text-gray-200">
                  Area Sore: <span className="font-semibold">{assignment.areaSore?.name ?? '-'}</span>
                </div>
                {assignment.notes ? (
                  <div className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                    {assignment.notes}
                  </div>
                ) : null}
              </div>

              {!isToday ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  Ini penugasan tanggal lain (bukan hari ini). Check point hanya dapat dikirim pada tanggal
                  penugasannya.
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <SessionCheckCard
                  session="PAGI"
                  areaName={assignment.areaPagi?.name ?? null}
                  checkpoint={checkpointFor('PAGI')}
                  canSubmit={isToday}
                  allowed={hour < 12}
                  onViewPhoto={setPhotoPreview}
                  onSubmitted={async () => {
                    setSuccess('Check Point Pagi berhasil dikirim')
                    await load()
                  }}
                />
                <SessionCheckCard
                  session="SORE"
                  areaName={assignment.areaSore?.name ?? null}
                  checkpoint={checkpointFor('SORE')}
                  canSubmit={isToday}
                  allowed={hour >= 12}
                  onViewPhoto={setPhotoPreview}
                  onSubmitted={async () => {
                    setSuccess('Check Point Sore berhasil dikirim')
                    await load()
                  }}
                />
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-6 text-center text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              {isToday
                ? 'Belum ada penugasan dari SPV untuk hari ini. Hubungi SPV Anda untuk mendapatkan area pagi/sore.'
                : `Belum ada penugasan dari SPV untuk tanggal ${formatDateKey(selectedDate)}.`}
            </div>
          )}

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-base font-bold text-gray-900 dark:text-white">
                <CalendarDays className="h-5 w-5 text-gray-500" /> Riwayat Check Point Saya
              </h2>
              <select
                value={sortDir}
                onChange={(event) => setSortDir(event.target.value as 'desc' | 'asc')}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              >
                <option value="desc">Urut: Terbaru</option>
                <option value="asc">Urut: Terlama</option>
              </select>
            </div>

            {sortedCheckpoints.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
                Belum ada riwayat check point pada tanggal ini.
              </div>
            ) : (
              <div className="max-h-80 overflow-auto rounded-xl border border-gray-200 dark:border-gray-800">
                <table className="min-w-full text-left text-sm">
                  <thead className="sticky top-0 bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                    <tr>
                      <th className="px-3 py-2">Tanggal</th>
                      <th className="px-3 py-2">Sesi</th>
                      <th className="px-3 py-2">Jam</th>
                      <th className="px-3 py-2">Area</th>
                      <th className="px-3 py-2">Koordinat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {sortedCheckpoints.map((checkpoint) => (
                      <tr key={checkpoint.id} className="bg-white dark:bg-gray-900">
                        <td className="whitespace-nowrap px-3 py-2 text-gray-700 dark:text-gray-200">
                          {formatDateKey(checkpoint.date)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                              checkpoint.session === 'PAGI'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                            }`}
                          >
                            {checkpoint.session === 'PAGI' ? 'Pagi' : 'Sore'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-gray-700 dark:text-gray-200">
                          {formatTime(checkpoint.checkInAt)}
                        </td>
                        <td className="px-3 py-2 text-gray-700 dark:text-gray-200">
                          {checkpoint.area?.name ?? '-'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-gray-500">
                          {checkpoint.latitude.toFixed(5)}, {checkpoint.longitude.toFixed(5)}
                          {checkpoint.hasPhoto ? (
                            <button
                              type="button"
                              onClick={() => setPhotoPreview(checkpoint.photoUrl)}
                              className="ml-2 text-blue-600 hover:underline dark:text-blue-400"
                            >
                              Foto
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {photoPreview ? (
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPhotoPreview(null)}
        >
          <button
            type="button"
            onClick={() => setPhotoPreview(null)}
            className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
            aria-label="Tutup foto"
          >
            <X className="h-5 w-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoPreview}
            alt="Foto check point"
            onClick={(event) => event.stopPropagation()}
            className="max-h-[85vh] max-w-full rounded-lg object-contain"
          />
        </div>
      ) : null}
    </div>
  )
}

function SessionCheckCard({
  session,
  areaName,
  checkpoint,
  canSubmit,
  allowed,
  onViewPhoto,
  onSubmitted,
}: {
  session: CheckpointSession
  areaName: string | null
  checkpoint?: FieldCheckpointDTO
  canSubmit: boolean
  allowed: boolean
  onViewPhoto: (url: string | null) => void
  onSubmitted: () => void | Promise<void>
}) {
  const [notes, setNotes] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [recheck, setRecheck] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const label = CHECKPOINT_SESSION_LABELS[session]

  const handleFile = async (file: File | null) => {
    if (!file) return
    setFormError(null)
    try {
      const compressed = await compressImage(file)
      setPhoto(compressed)
    } catch (fileError) {
      setFormError(fileError instanceof Error ? fileError.message : 'Gagal memproses foto')
    }
  }

  const submit = async () => {
    setBusy(true)
    setFormError(null)
    try {
      const position = await getPosition()
      // Peringatan sisi klien bila akurasi buruk (server tetap jadi otoritas akhir).
      const acc = position.coords.accuracy
      if (Number.isFinite(acc) && acc > 1000) {
        setFormError(
          `Akurasi GPS saat ini ${Math.round(acc)} m. Coba di area terbuka agar lokasi lebih akurat.`,
        )
        setBusy(false)
        return
      }
      const res = await fetch('/api/field-checkpoints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          speed: position.coords.speed,
          heading: position.coords.heading,
          photo: photo ?? null,
          notes,
          deviceInfo: typeof navigator === 'undefined' ? null : navigator.userAgent,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error ?? 'Gagal mengirim check point')
      setNotes('')
      setPhoto(null)
      setRecheck(false)
      if (fileRef.current) fileRef.current.value = ''
      await onSubmitted()
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : 'Terjadi kesalahan')
    } finally {
      setBusy(false)
    }
  }

  const showForm = canSubmit && (!checkpoint || recheck)

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-bold text-gray-900 dark:text-white">{label.label}</div>
          <div className="text-xs text-gray-500">Area: {areaName ?? 'Belum ditentukan'}</div>
        </div>
        {checkpoint ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" /> {formatTime(checkpoint.checkInAt)}
          </span>
        ) : (
          <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-300">
            Belum
          </span>
        )}
      </div>

      {!canSubmit ? (
        <div className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
          Check point hanya dapat dikirim pada tanggal penugasan (hari ini).
        </div>
      ) : null}

      {checkpoint && !recheck ? (
        <div className="space-y-2 text-xs text-gray-600 dark:text-gray-300">
          <div>
            Terkirim pada <span className="font-semibold">{formatTime(checkpoint.checkInAt)}</span>
            {checkpoint.accuracy !== null ? ` (akurasi ${Math.round(checkpoint.accuracy)} m)` : ''}
          </div>
          <div>
            Koordinat: {checkpoint.latitude.toFixed(6)}, {checkpoint.longitude.toFixed(6)}
          </div>
          {checkpoint.photoUrl ? (
            <button
              type="button"
              onClick={() => onViewPhoto(checkpoint.photoUrl)}
              className="inline-block text-left text-blue-600 hover:underline dark:text-blue-400"
            >
              Lihat foto
            </button>
          ) : null}
          {canSubmit ? (
            <button
              type="button"
              onClick={() => setRecheck(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Check Point Ulang
            </button>
          ) : null}
        </div>
      ) : null}

      {showForm ? (
        <div className="space-y-2">
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Catatan (opsional)"
            rows={2}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <Camera className="h-4 w-4" /> Ambil Foto
            </button>
            {photo ? <span className="text-xs text-emerald-600 dark:text-emerald-400">Foto siap</span> : null}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
            />
          </div>

          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="Preview foto check point" className="max-h-40 w-full rounded-lg object-cover" />
          ) : null}

          {!allowed && canSubmit ? (
            <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              {label.label} hanya dapat dilakukan {label.timeRange}.
            </div>
          ) : null}

          {formError ? (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/60 dark:text-red-300">
              {formError}
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={submit}
              disabled={busy || !allowed}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
              {busy ? 'Mengirim...' : 'Ambil Lokasi & Check Point'}
            </button>
            {checkpoint && recheck ? (
              <button
                type="button"
                onClick={() => {
                  setRecheck(false)
                  setFormError(null)
                }}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                Batal
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
