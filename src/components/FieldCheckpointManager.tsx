'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { CalendarDays, MapPin, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  CHECKPOINT_SESSIONS,
  jakartaNowYearMonth,
  jakartaTodayKey,
  type CheckpointSession,
  type FieldAssignmentDTO,
  type FieldCheckpointDTO,
} from '@/lib/field-checkpoint'

// Peta diload dinamis hanya di klien (menghindari error 'window is not defined').
const FieldCheckpointMap = dynamic(() => import('./FieldCheckpointMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[320px] w-full animate-pulse items-center justify-center rounded-xl bg-gray-100 text-sm text-gray-500 dark:bg-gray-800 dark:text-gray-400">
      Memuat Peta...
    </div>
  ),
})

type MarketingOption = { id: number; name: string; username: string }
type AreaOption = { id: number; name: string }

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

const nameKey = (value: unknown) =>
  String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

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

export function FieldCheckpointManager({ readOnly = false }: { readOnly?: boolean }) {
  const [selectedDate, setSelectedDate] = useState(() => jakartaTodayKey())
  const [month, setMonth] = useState(() => jakartaNowYearMonth())

  const [assignments, setAssignments] = useState<FieldAssignmentDTO[]>([])
  const [dayCheckpoints, setDayCheckpoints] = useState<FieldCheckpointDTO[]>([])
  const [monthCheckpoints, setMonthCheckpoints] = useState<FieldCheckpointDTO[]>([])
  const [marketingOptions, setMarketingOptions] = useState<MarketingOption[]>([])
  const [areaOptions, setAreaOptions] = useState<AreaOption[]>([])

  const [loadingDay, setLoadingDay] = useState(false)
  const [loadingMonth, setLoadingMonth] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [mapMarketing, setMapMarketing] = useState('')
  const [mapSession, setMapSession] = useState<'' | CheckpointSession>('')
  const [mapDay, setMapDay] = useState('')
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc')

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<FieldAssignmentDTO | null>(null)
  const [formMarketing, setFormMarketing] = useState('')
  const [formPagi, setFormPagi] = useState('')
  const [formSore, setFormSore] = useState('')
  const [formNotes, setFormNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)

  const loadDay = useCallback(async () => {
    setLoadingDay(true)
    setError(null)
    try {
      const [assignRes, checkRes] = await Promise.all([
        fetch(`/api/field-assignments?date=${selectedDate}`, { cache: 'no-store' }),
        fetch(`/api/field-checkpoints?date=${selectedDate}`, { cache: 'no-store' }),
      ])
      if (!assignRes.ok) throw new Error('Gagal memuat data penugasan')
      if (!checkRes.ok) throw new Error('Gagal memuat data check point')
      setAssignments(await assignRes.json())
      setDayCheckpoints(await checkRes.json())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Terjadi kesalahan')
    } finally {
      setLoadingDay(false)
    }
  }, [selectedDate])

  const loadMonth = useCallback(async () => {
    setLoadingMonth(true)
    try {
      const res = await fetch(`/api/field-checkpoints?month=${month.month}&year=${month.year}`, {
        cache: 'no-store',
      })
      if (!res.ok) throw new Error('Gagal memuat aktivitas bulan ini')
      setMonthCheckpoints(await res.json())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Terjadi kesalahan')
    } finally {
      setLoadingMonth(false)
    }
  }, [month])

  useEffect(() => {
    void loadDay()
  }, [loadDay])

  useEffect(() => {
    void loadMonth()
  }, [loadMonth])

  useEffect(() => {
    if (readOnly) return
    let active = true
    void (async () => {
      try {
        const [userRes, areaRes] = await Promise.all([
          fetch('/api/users?role=MARKETING', { cache: 'no-store' }),
          fetch('/api/covered-areas', { cache: 'no-store' }),
        ])
        if (!active) return
        if (userRes.ok) setMarketingOptions(await userRes.json())
        if (areaRes.ok) setAreaOptions(await areaRes.json())
      } catch {
        // Abaikan; daftar opsi hanya dipakai pada form penugasan.
      }
    })()
    return () => {
      active = false
    }
  }, [readOnly])

  const checkinMap = useMemo(() => {
    const map = new Map<string, FieldCheckpointDTO>()
    for (const checkpoint of dayCheckpoints) {
      map.set(`${nameKey(checkpoint.marketingName)}|${checkpoint.session}`, checkpoint)
    }
    return map
  }, [dayCheckpoints])

  const mapCheckpoints = useMemo(
    () =>
      monthCheckpoints.filter((checkpoint) => {
        if (mapMarketing && nameKey(checkpoint.marketingName) !== nameKey(mapMarketing)) return false
        if (mapSession && checkpoint.session !== mapSession) return false
        if (mapDay && checkpoint.date !== mapDay) return false
        return true
      }),
    [monthCheckpoints, mapMarketing, mapSession, mapDay]
  )

  const sortedCheckpoints = useMemo(() => {
    const list = [...mapCheckpoints]
    list.sort((a, b) => {
      const byDate = a.date.localeCompare(b.date)
      if (byDate !== 0) return sortDir === 'asc' ? byDate : -byDate
      const byTime = a.checkInAt.localeCompare(b.checkInAt)
      return sortDir === 'asc' ? byTime : -byTime
    })
    return list
  }, [mapCheckpoints, sortDir])

  const marketingFilterOptions = useMemo(() => {
    const names = new Map<string, string>()
    for (const option of marketingOptions) names.set(nameKey(option.name), option.name)
    for (const checkpoint of monthCheckpoints) {
      names.set(nameKey(checkpoint.marketingName), checkpoint.marketingName)
    }
    return Array.from(names.values()).sort((a, b) => a.localeCompare(b))
  }, [marketingOptions, monthCheckpoints])

  const dayFilterOptions = useMemo(
    () => Array.from(new Set(monthCheckpoints.map((checkpoint) => checkpoint.date))).sort().reverse(),
    [monthCheckpoints]
  )

  const shiftMonth = (delta: number) => {
    setMonth((prev) => {
      const shifted = new Date(Date.UTC(prev.year, prev.month - 1 + delta, 1))
      return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1 }
    })
  }

  const openCreate = () => {
    setEditing(null)
    setFormMarketing('')
    setFormPagi('')
    setFormSore('')
    setFormNotes('')
    setFormError(null)
    setShowForm(true)
  }

  const openEdit = (assignment: FieldAssignmentDTO) => {
    setEditing(assignment)
    setFormMarketing(assignment.marketingName)
    setFormPagi(assignment.areaPagi ? String(assignment.areaPagi.id) : '')
    setFormSore(assignment.areaSore ? String(assignment.areaSore.id) : '')
    setFormNotes(assignment.notes ?? '')
    setFormError(null)
    setShowForm(true)
  }

  const handleSave = async () => {
    if (!formMarketing.trim()) {
      setFormError('Pilih nama marketing terlebih dahulu')
      return
    }
    if (!formPagi && !formSore) {
      setFormError('Pilih minimal satu area (pagi atau sore)')
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const res = await fetch(
        editing ? `/api/field-assignments/${editing.id}` : '/api/field-assignments',
        {
          method: editing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: selectedDate,
            marketingName: formMarketing,
            areaPagiId: formPagi || null,
            areaSoreId: formSore || null,
            notes: formNotes,
          }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error ?? 'Gagal menyimpan penugasan')
      setShowForm(false)
      await Promise.all([loadDay(), loadMonth()])
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : 'Terjadi kesalahan')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: number) => {
    if (!window.confirm('Hapus penugasan ini? Check point yang sudah masuk juga akan terhapus.')) {
      return
    }
    try {
      const res = await fetch(`/api/field-assignments/${id}`, { method: 'DELETE' })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.error ?? 'Gagal menghapus penugasan')
      }
      await Promise.all([loadDay(), loadMonth()])
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Terjadi kesalahan')
    }
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-gray-500" />
            <input
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
            <span className="hidden text-sm text-gray-500 sm:inline">
              {formatDateKey(selectedDate)}
            </span>
          </div>
          {!readOnly ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" /> Tambah Penugasan
            </button>
          ) : null}
        </div>

        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
            {error}
          </div>
        ) : null}

        {loadingDay ? (
          <div className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
            Memuat penugasan...
          </div>
        ) : assignments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
            Belum ada penugasan untuk tanggal ini.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {assignments.map((assignment) => {
              const pagiCheck = checkinMap.get(`${nameKey(assignment.marketingName)}|PAGI`)
              const soreCheck = checkinMap.get(`${nameKey(assignment.marketingName)}|SORE`)
              return (
                <div
                  key={assignment.id}
                  className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-gray-900 dark:text-white">
                        {assignment.marketingName}
                      </div>
                      <div className="text-xs text-gray-500">
                        {formatDateKey(assignment.date)}
                      </div>
                    </div>
                    {!readOnly ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(assignment)}
                          className="rounded p-1.5 text-gray-500 hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-gray-800"
                          title="Ubah"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(assignment.id)}
                          className="rounded p-1.5 text-gray-500 hover:bg-gray-100 hover:text-red-600 dark:hover:bg-gray-800"
                          title="Hapus"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-2 text-sm">
                    <SessionRow
                      label="Pagi"
                      areaName={assignment.areaPagi?.name ?? null}
                      checkpoint={pagiCheck}
                    />
                    <SessionRow
                      label="Sore"
                      areaName={assignment.areaSore?.name ?? null}
                      checkpoint={soreCheck}
                    />
                  </div>

                  {assignment.notes ? (
                    <div className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                      {assignment.notes}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-gray-900 dark:text-white">
            <MapPin className="h-5 w-5 text-gray-500" /> Peta Aktivitas Bulanan
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              &laquo;
            </button>
            <span className="min-w-[140px] text-center text-sm font-semibold text-gray-900 dark:text-white">
              {MONTH_NAMES[month.month - 1]} {month.year}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              &raquo;
            </button>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <select
            value={mapMarketing}
            onChange={(event) => setMapMarketing(event.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          >
            <option value="">Semua Marketing</option>
            {marketingFilterOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <select
            value={mapSession}
            onChange={(event) => setMapSession(event.target.value as '' | CheckpointSession)}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          >
            <option value="">Semua Sesi</option>
            {CHECKPOINT_SESSIONS.map((session) => (
              <option key={session} value={session}>
                {session === 'PAGI' ? 'Check Point Pagi' : 'Check Point Sore'}
              </option>
            ))}
          </select>
          <select
            value={mapDay}
            onChange={(event) => setMapDay(event.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          >
            <option value="">Semua Tanggal</option>
            {dayFilterOptions.map((day) => (
              <option key={day} value={day}>
                {formatDateKey(day)}
              </option>
            ))}
          </select>
          <select
            value={sortDir}
            onChange={(event) => setSortDir(event.target.value as 'desc' | 'asc')}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          >
            <option value="desc">Urut: Tanggal Terbaru</option>
            <option value="asc">Urut: Tanggal Terlama</option>
          </select>
        </div>

        {loadingMonth ? (
          <div className="flex h-[320px] w-full animate-pulse items-center justify-center rounded-xl bg-gray-100 text-sm text-gray-500 dark:bg-gray-800 dark:text-gray-400">
            Memuat peta...
          </div>
        ) : (
          <FieldCheckpointMap
            checkpoints={mapCheckpoints}
            invalidateKey={`${month.year}-${month.month}-${mapMarketing}-${mapSession}-${mapDay}`}
          />
        )}

        <div className="flex flex-wrap gap-4 text-xs text-gray-600 dark:text-gray-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full" style={{ background: '#f59e0b' }} /> Check Point Pagi
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full" style={{ background: '#4f46e5' }} /> Check Point Sore
          </span>
          <span>{mapCheckpoints.length} titik check point ditampilkan</span>
        </div>

        {!loadingMonth && mapCheckpoints.length > 0 ? (
          <div className="max-h-80 overflow-auto rounded-xl border border-gray-200 dark:border-gray-800">
            <table className="min-w-full text-left text-sm">
              <thead className="sticky top-0 bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                <tr>
                  <th className="px-3 py-2">Tanggal</th>
                  <th className="px-3 py-2">Marketing</th>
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
                    <td className="px-3 py-2 font-medium text-gray-900 dark:text-white">
                      {checkpoint.marketingName}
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
        ) : null}
      </section>

      {showForm && !readOnly ? (
        <div className="fixed inset-0 z-[1100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
          <div className="w-full max-h-[92vh] overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl dark:bg-gray-900 sm:max-w-md sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {editing ? 'Ubah Penugasan' : 'Tambah Penugasan'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="text-xs text-gray-500">
                Tanggal: <span className="font-semibold">{formatDateKey(selectedDate)}</span>
              </div>

              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
                  Marketing
                </span>
                <select
                  value={formMarketing}
                  onChange={(event) => setFormMarketing(event.target.value)}
                  disabled={Boolean(editing)}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:disabled:bg-gray-800"
                >
                  <option value="">Pilih marketing</option>
                  {marketingOptions.map((option) => (
                    <option key={option.id} value={option.name}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
                  Area Pagi
                </span>
                <select
                  value={formPagi}
                  onChange={(event) => setFormPagi(event.target.value)}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                >
                  <option value="">- Tidak ada -</option>
                  {areaOptions.map((area) => (
                    <option key={area.id} value={area.id}>
                      {area.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
                  Area Sore
                </span>
                <select
                  value={formSore}
                  onChange={(event) => setFormSore(event.target.value)}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                >
                  <option value="">- Tidak ada -</option>
                  {areaOptions.map((area) => (
                    <option key={area.id} value={area.id}>
                      {area.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-200">
                  Catatan (opsional)
                </span>
                <textarea
                  value={formNotes}
                  onChange={(event) => setFormNotes(event.target.value)}
                  rows={2}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                />
              </label>

              {formError ? (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/60 dark:text-red-300">
                  {formError}
                </div>
              ) : null}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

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

function SessionRow({
  label,
  areaName,
  checkpoint,
}: {
  label: string
  areaName: string | null
  checkpoint?: FieldCheckpointDTO
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-800">
      <div>
        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400">{label}</div>
        <div className="text-sm text-gray-900 dark:text-white">{areaName ?? 'Belum ditentukan'}</div>
      </div>
      {checkpoint ? (
        <div className="text-right">
          <div className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            {formatTime(checkpoint.checkInAt)}
          </div>
          {checkpoint.accuracy !== null ? (
            <div className="mt-0.5 text-[10px] text-gray-400">
              akurasi {Math.round(checkpoint.accuracy)} m
            </div>
          ) : null}
        </div>
      ) : (
        <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-300">
          Belum
        </span>
      )}
    </div>
  )
}
