'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, CheckCircle2, Loader2, MapPin, RefreshCw } from 'lucide-react'
import {
  CHECKPOINT_SESSION_LABELS,
  jakartaHour,
  jakartaTodayKey,
  type CheckpointSession,
  type FieldAssignmentDTO,
  type FieldCheckpointDTO,
} from '@/lib/field-checkpoint'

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
  const [assignment, setAssignment] = useState<FieldAssignmentDTO | null>(null)
  const [checkpoints, setCheckpoints] = useState<FieldCheckpointDTO[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [hour, setHour] = useState(() => jakartaHour(new Date()))

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [assignRes, checkRes] = await Promise.all([
        fetch(`/api/field-assignments?date=${today}`, { cache: 'no-store' }),
        fetch(`/api/field-checkpoints?date=${today}`, { cache: 'no-store' }),
      ])
      if (!assignRes.ok) throw new Error('Gagal memuat penugasan hari ini')
      if (!checkRes.ok) throw new Error('Gagal memuat check point hari ini')
      const assignData: FieldAssignmentDTO[] = await assignRes.json()
      setAssignment(assignData[0] ?? null)
      setCheckpoints(await checkRes.json())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Terjadi kesalahan')
    } finally {
      setLoading(false)
    }
  }, [today])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const timer = setInterval(() => {
      const nextToday = jakartaTodayKey()
      setToday((prev) => (prev === nextToday ? prev : nextToday))
      setHour(jakartaHour(new Date()))
    }, 60_000)
    return () => clearInterval(timer)
  }, [])

  const checkpointFor = (session: CheckpointSession) =>
    checkpoints.find((item) => item.session === session)

  if (loading) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
        Memuat data check point...
      </div>
    )
  }

  if (!assignment) {
    return (
      <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-6 text-center text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
        Belum ada penugasan dari SPV untuk hari ini. Hubungi SPV Anda untuk mendapatkan area pagi/sore.
      </div>
    )
  }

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

      <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
        <div className="text-xs font-semibold uppercase text-gray-500">Penugasan Hari Ini</div>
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

      <div className="grid gap-4 sm:grid-cols-2">
        <SessionCheckCard
          session="PAGI"
          areaName={assignment.areaPagi?.name ?? null}
          checkpoint={checkpointFor('PAGI')}
          allowed={hour < 12}
          onSubmitted={async () => {
            setSuccess('Check Point Pagi berhasil dikirim')
            await load()
          }}
        />
        <SessionCheckCard
          session="SORE"
          areaName={assignment.areaSore?.name ?? null}
          checkpoint={checkpointFor('SORE')}
          allowed={hour >= 12}
          onSubmitted={async () => {
            setSuccess('Check Point Sore berhasil dikirim')
            await load()
          }}
        />
      </div>
    </div>
  )
}

function SessionCheckCard({
  session,
  areaName,
  checkpoint,
  allowed,
  onSubmitted,
}: {
  session: CheckpointSession
  areaName: string | null
  checkpoint?: FieldCheckpointDTO
  allowed: boolean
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

  const showForm = !checkpoint || recheck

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
            <a
              href={checkpoint.photoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-block text-blue-600 hover:underline dark:text-blue-400"
            >
              Lihat foto
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => setRecheck(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Check Point Ulang
          </button>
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

          {!allowed ? (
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
