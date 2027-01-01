'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  CalendarDays,
  Check,
  Download,
  Loader2,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { clsx } from 'clsx'
import * as XLSX from 'xlsx'

type EventRow = {
  id: number
  year: number
  no: number
  bulan: number | null
  minggu: string | null
  kategori: string | null
  nama: string
  lokasi: string | null
  tujuan: string | null
  biaya: number
  logistik: string | null
  targetLeads: number
  targetClosing: number
  realisasiLeads: number
  realisasiClosing: number
  pic: string | null
  statusPersiapan: string | null
  tanggalEvent: string | null
  catatan: string | null
}

type EventForm = {
  id: number | null
  no: number
  bulan: string
  minggu: string
  kategori: string
  nama: string
  lokasi: string
  tujuan: string
  biaya: number
  logistik: string
  targetLeads: number
  targetClosing: number
  realisasiLeads: number
  realisasiClosing: number
  pic: string
  statusPersiapan: string
  tanggalEvent: string
  catatan: string
}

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

const formatNumber = (value: number) => new Intl.NumberFormat('id-ID').format(Number(value) || 0)

function blankForm(): EventForm {
  return {
    id: null,
    no: 0,
    bulan: '',
    minggu: '',
    kategori: '',
    nama: '',
    lokasi: '',
    tujuan: '',
    biaya: 0,
    logistik: '',
    targetLeads: 0,
    targetClosing: 0,
    realisasiLeads: 0,
    realisasiClosing: 0,
    pic: '',
    statusPersiapan: '',
    tanggalEvent: '',
    catatan: '',
  }
}

function toForm(row: EventRow): EventForm {
  return {
    id: row.id,
    no: row.no,
    bulan: row.bulan !== null ? String(row.bulan) : '',
    minggu: row.minggu ?? '',
    kategori: row.kategori ?? '',
    nama: row.nama,
    lokasi: row.lokasi ?? '',
    tujuan: row.tujuan ?? '',
    biaya: row.biaya,
    logistik: row.logistik ?? '',
    targetLeads: row.targetLeads,
    targetClosing: row.targetClosing,
    realisasiLeads: row.realisasiLeads,
    realisasiClosing: row.realisasiClosing,
    pic: row.pic ?? '',
    statusPersiapan: row.statusPersiapan ?? '',
    tanggalEvent: row.tanggalEvent ?? '',
    catatan: row.catatan ?? '',
  }
}

const toInt = (value: string) => Math.max(0, Math.trunc(Number(value) || 0))

export function AnnualPlanEventTab({
  year,
  canMutate,
  onYearChange,
}: {
  year: number
  canMutate: boolean
  onYearChange?: (year: number) => void
}) {
  const [items, setItems] = useState<EventRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')
  const [form, setForm] = useState<EventForm | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/annual-plan/events?year=${year}`, { cache: 'no-store' })
      if (!res.ok) throw new Error('Gagal memuat data kalender event.')
      const data = (await res.json()) as EventRow[]
      setItems(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data kalender event.')
      setItems([])
    } finally {
      setIsLoading(false)
    }
  }, [year])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    const base = keyword
      ? items.filter((row) =>
          `${row.nama} ${row.kategori ?? ''} ${row.lokasi ?? ''} ${row.pic ?? ''}`
            .toLowerCase()
            .includes(keyword)
        )
      : items
    return [...base].sort((a, b) => {
      const monthA = a.bulan ?? Number.POSITIVE_INFINITY
      const monthB = b.bulan ?? Number.POSITIVE_INFINITY
      if (monthA !== monthB) return monthA - monthB
      return (a.no || 0) - (b.no || 0)
    })
  }, [items, search])

  const summary = useMemo(() => {
    const total = filtered.length
    const biaya = filtered.reduce((sum, row) => sum + (Number(row.biaya) || 0), 0)
    const targetLeads = filtered.reduce((sum, row) => sum + (Number(row.targetLeads) || 0), 0)
    const targetClosing = filtered.reduce((sum, row) => sum + (Number(row.targetClosing) || 0), 0)
    return { total, biaya, targetLeads, targetClosing }
  }, [filtered])

  const handleSave = async () => {
    if (!form || isSaving || !canMutate) return
    if (!form.nama.trim()) {
      setError('Nama event wajib diisi.')
      return
    }
    setIsSaving(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/annual-plan/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          year,
          bulan: form.bulan.trim() === '' ? null : Number(form.bulan),
          tanggalEvent: form.tanggalEvent.trim() === '' ? null : form.tanggalEvent,
        }),
      })
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(payload?.error || 'Gagal menyimpan data event.')
      }
      setForm(null)
      setMessage('Data event berhasil disimpan.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data event.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (row: EventRow) => {
    if (!canMutate) return
    if (!window.confirm(`Hapus event "${row.nama}"?`)) return
    setError('')
    setMessage('')
    try {
      const res = await fetch(`/api/annual-plan/events?id=${row.id}&year=${year}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Gagal menghapus data event.')
      setMessage('Data event berhasil dihapus.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus data event.')
    }
  }

  const handleImport = async (file: File) => {
    if (!canMutate) return
    setIsImporting(true)
    setError('')
    setMessage('')
    try {
      const body = new FormData()
      body.append('file', file)
      body.append('year', String(year))
      body.append('mode', importMode)
      const res = await fetch('/api/annual-plan/event-import', { method: 'POST', body })
      const payload = (await res.json().catch(() => null)) as
        | { ok?: number; fail?: number; total?: number; year?: number; detectedYear?: number | null; error?: string }
        | null
      if (!res.ok) throw new Error(payload?.error || 'Gagal mengimpor data.')
      const usedYear = typeof payload?.year === 'number' ? payload.year : year
      const autoNote = usedYear !== year ? ' (tahun disesuaikan otomatis mengikuti berkas)' : ''
      setMessage(
        `Impor selesai ke tahun ${usedYear}${autoNote}. Berhasil: ${payload?.ok ?? 0}, gagal: ${payload?.fail ?? 0} dari ${payload?.total ?? 0} baris.`
      )
      if (usedYear !== year) {
        onYearChange?.(usedYear)
      } else {
        await load()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor data.')
    } finally {
      setIsImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const downloadTemplate = () => {
    const headers = [
      'No',
      'Bulan',
      'Minggu',
      'Kategori',
      'Nama Event',
      'Lokasi',
      'Tujuan',
      'Biaya',
      'Logistik',
      'Target Leads',
      'Target Closing',
      'Realisasi Leads',
      'Realisasi Closing',
      'PIC',
      'Status Persiapan',
      'Tanggal Event',
      'Catatan',
    ]
    const sample = [
      1,
      MONTH_NAMES[0],
      'Minggu 1',
      'Bazar',
      'Contoh Event',
      'Alun-alun',
      'Menambah lead',
      0,
      'Tenda, sound',
      0,
      0,
      0,
      0,
      '',
      'Rencana',
      '',
      '',
    ]
    const sheet = XLSX.utils.aoa_to_sheet([headers, sample])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, 'Kalender Event')
    XLSX.writeFile(workbook, `Template_Kalender_Event_${year}.xlsx`)
  }

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
              <CalendarDays className="h-4 w-4" />
              Kalender Event &amp; Logistik {year}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Rencana event promosi beserta tujuan, kebutuhan logistik, target, dan realisasi leads.
            </p>
          </div>
          {canMutate && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={importMode}
                onChange={(event) => setImportMode(event.target.value === 'replace' ? 'replace' : 'merge')}
                className="rounded-lg border border-line bg-surface px-2 py-2 text-xs font-medium text-ink outline-none focus:border-brand"
                aria-label="Mode impor"
              >
                <option value="merge">Impor: Tambah/Ubah</option>
                <option value="replace">Impor: Ganti Semua</option>
              </select>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void handleImport(file)
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isImporting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-50"
              >
                {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {isImporting ? 'Mengimpor...' : 'Impor Excel'}
              </button>
              <button
                type="button"
                onClick={downloadTemplate}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
              >
                <Download className="h-4 w-4" />
                Template
              </button>
              <button
                type="button"
                onClick={() => {
                  setError('')
                  setMessage('')
                  setForm(blankForm())
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-2.5 py-2 text-xs font-semibold text-white transition-colors hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                Tambah Event
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Jumlah Event</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.total)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Total Biaya</span>
            <p className="mt-1 text-sm font-semibold text-ink">Rp {formatNumber(summary.biaya)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Target Leads</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.targetLeads)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Target Closing</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.targetClosing)}</p>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          <Check className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      <div className="rounded-xl border border-line bg-surface">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Search className="h-4 w-4 text-ink-muted" />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nama event, kategori, lokasi, atau PIC..."
            className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
          />
        </div>

        {isLoading ? (
          <div className="inline-flex items-center gap-2 px-4 py-6 text-sm text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat data...
          </div>
        ) : filtered.length === 0 ? (
          <p className="px-4 py-6 text-sm text-ink-muted">
            Belum ada data event. Gunakan tombol &quot;Tambah Event&quot; atau impor dari Excel.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                  <th className="px-3 py-2 font-medium">Bulan</th>
                  <th className="px-3 py-2 font-medium">Nama Event</th>
                  <th className="px-3 py-2 font-medium">Kategori</th>
                  <th className="px-3 py-2 font-medium">Lokasi</th>
                  <th className="px-3 py-2 font-medium">PIC</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 text-right font-medium">Biaya</th>
                  <th className="px-3 py-2 text-right font-medium">Target L/C</th>
                  {canMutate && <th className="px-3 py-2 text-right font-medium">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id} className="border-b border-line last:border-0 hover:bg-surface-muted/60">
                    <td className="px-3 py-2 text-ink">{formatMonthLabel(row.bulan, row.year)}</td>
                    <td className="px-3 py-2 font-medium text-ink">{row.nama}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.kategori || '-'}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.lokasi || '-'}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.pic || '-'}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.statusPersiapan || '-'}</td>
                    <td className="px-3 py-2 text-right text-ink">{formatNumber(row.biaya)}</td>
                    <td className="px-3 py-2 text-right text-ink">
                      {formatNumber(row.targetLeads)} / {formatNumber(row.targetClosing)}
                    </td>
                    {canMutate && (
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setError('')
                              setMessage('')
                              setForm(toForm(row))
                            }}
                            className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-surface hover:text-ink"
                            aria-label={`Ubah ${row.nama}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(row)}
                            className="rounded-md p-1.5 text-rose-600 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            aria-label={`Hapus ${row.nama}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {form && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8">
          <div className="w-full max-w-3xl rounded-xl border border-line bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h3 className="text-base font-semibold text-ink">
                {form.id ? 'Ubah Data Event' : 'Tambah Data Event'}
              </h3>
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-md p-1 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 px-4 py-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-ink-muted">Nama Event *</span>
                  <input
                    type="text"
                    value={form.nama}
                    onChange={(event) => setForm({ ...form, nama: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Bulan</span>
                  <select
                    value={form.bulan}
                    onChange={(event) => setForm({ ...form, bulan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  >
                    <option value="">Belum ditentukan</option>
                    {MONTH_NAMES.map((name, index) => (
                      <option key={name} value={String(index + 1)}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Minggu</span>
                  <input
                    type="text"
                    value={form.minggu}
                    onChange={(event) => setForm({ ...form, minggu: event.target.value })}
                    placeholder="Minggu 1"
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Kategori</span>
                  <input
                    type="text"
                    value={form.kategori}
                    onChange={(event) => setForm({ ...form, kategori: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Tanggal Event</span>
                  <input
                    type="date"
                    value={form.tanggalEvent}
                    onChange={(event) => setForm({ ...form, tanggalEvent: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Lokasi</span>
                  <input
                    type="text"
                    value={form.lokasi}
                    onChange={(event) => setForm({ ...form, lokasi: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">PIC</span>
                  <input
                    type="text"
                    value={form.pic}
                    onChange={(event) => setForm({ ...form, pic: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Status Persiapan</span>
                  <input
                    type="text"
                    value={form.statusPersiapan}
                    onChange={(event) => setForm({ ...form, statusPersiapan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Biaya (Rp)</span>
                  <input
                    type="number"
                    min={0}
                    value={form.biaya}
                    onChange={(event) => setForm({ ...form, biaya: toInt(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">No</span>
                  <input
                    type="number"
                    min={0}
                    value={form.no}
                    onChange={(event) => setForm({ ...form, no: toInt(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-ink-muted">Tujuan</span>
                  <input
                    type="text"
                    value={form.tujuan}
                    onChange={(event) => setForm({ ...form, tujuan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-ink-muted">Logistik</span>
                  <input
                    type="text"
                    value={form.logistik}
                    onChange={(event) => setForm({ ...form, logistik: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Target Leads</span>
                  <input
                    type="number"
                    min={0}
                    value={form.targetLeads}
                    onChange={(event) => setForm({ ...form, targetLeads: toInt(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Target Closing</span>
                  <input
                    type="number"
                    min={0}
                    value={form.targetClosing}
                    onChange={(event) => setForm({ ...form, targetClosing: toInt(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Realisasi Leads</span>
                  <input
                    type="number"
                    min={0}
                    value={form.realisasiLeads}
                    onChange={(event) => setForm({ ...form, realisasiLeads: toInt(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Realisasi Closing</span>
                  <input
                    type="number"
                    min={0}
                    value={form.realisasiClosing}
                    onChange={(event) => setForm({ ...form, realisasiClosing: toInt(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-ink-muted">Catatan</span>
                  <input
                    type="text"
                    value={form.catatan}
                    onChange={(event) => setForm({ ...form, catatan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={isSaving}
                className={clsx(
                  'inline-flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white transition-colors hover:opacity-90',
                  isSaving && 'opacity-50'
                )}
              >
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isSaving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
