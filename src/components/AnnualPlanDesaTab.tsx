'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  LocateFixed,
  MapPin,
  MapPinned,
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

const AnnualPlanDesaMap = dynamic(
  () => import('@/components/AnnualPlanDesaMap').then((m) => m.AnnualPlanDesaMap),
  {
    ssr: false,
    loading: () => <div className="h-[320px] w-full animate-pulse rounded-xl border border-line bg-surface-muted" />,
  }
)

const AnnualPlanLocationPicker = dynamic(
  () => import('@/components/AnnualPlanDesaMap').then((m) => m.AnnualPlanLocationPicker),
  {
    ssr: false,
    loading: () => <div className="h-[240px] w-full animate-pulse rounded-lg border border-line bg-surface-muted" />,
  }
)

type MonthTarget = { month: number; target: number }

type DesaRow = {
  id: number
  year: number
  kecamatan: string
  namaDesa: string
  statusArea: string | null
  statusPerijinan: string | null
  picPerijinan: string | null
  deadlineIjin: string | null
  statusJaringan: string | null
  targetOpenMonth: number | null
  estimasiPotensiKK: number
  catatan: string | null
  latitude: number | null
  longitude: number | null
  months: MonthTarget[]
}

type DesaForm = {
  id: number | null
  kecamatan: string
  namaDesa: string
  statusArea: string
  statusPerijinan: string
  picPerijinan: string
  deadlineIjin: string
  statusJaringan: string
  targetOpenMonth: string
  estimasiPotensiKK: number
  catatan: string
  latitude: string
  longitude: string
  months: MonthTarget[]
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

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

function emptyMonths(): MonthTarget[] {
  return Array.from({ length: 12 }, (_, index) => ({ month: index + 1, target: 0 }))
}

function blankForm(): DesaForm {
  return {
    id: null,
    kecamatan: '',
    namaDesa: '',
    statusArea: '',
    statusPerijinan: '',
    picPerijinan: '',
    deadlineIjin: '',
    statusJaringan: '',
    targetOpenMonth: '',
    estimasiPotensiKK: 0,
    catatan: '',
    latitude: '',
    longitude: '',
    months: emptyMonths(),
  }
}

function toForm(row: DesaRow): DesaForm {
  return {
    id: row.id,
    kecamatan: row.kecamatan,
    namaDesa: row.namaDesa,
    statusArea: row.statusArea ?? '',
    statusPerijinan: row.statusPerijinan ?? '',
    picPerijinan: row.picPerijinan ?? '',
    deadlineIjin: row.deadlineIjin ?? '',
    statusJaringan: row.statusJaringan ?? '',
    targetOpenMonth: row.targetOpenMonth !== null ? String(row.targetOpenMonth) : '',
    estimasiPotensiKK: row.estimasiPotensiKK,
    catatan: row.catatan ?? '',
    latitude: row.latitude !== null ? String(row.latitude) : '',
    longitude: row.longitude !== null ? String(row.longitude) : '',
    months: emptyMonths().map((entry) => {
      const found = row.months.find((item) => item.month === entry.month)
      return { month: entry.month, target: found ? found.target : 0 }
    }),
  }
}

export function AnnualPlanDesaTab({
  year,
  canMutate,
  onYearChange,
}: {
  year: number
  canMutate: boolean
  onYearChange?: (year: number) => void
}) {
  const [items, setItems] = useState<DesaRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [isGeocoding, setIsGeocoding] = useState(false)
  const [isLocating, setIsLocating] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')
  const [showMap, setShowMap] = useState(false)
  const [form, setForm] = useState<DesaForm | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/annual-plan/desa?year=${year}`, { cache: 'no-store' })
      if (!res.ok) throw new Error('Gagal memuat data peta target desa.')
      const data = (await res.json()) as DesaRow[]
      setItems(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data peta target desa.')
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
          `${row.kecamatan} ${row.namaDesa} ${row.statusPerijinan ?? ''} ${row.statusJaringan ?? ''}`
            .toLowerCase()
            .includes(keyword)
        )
      : items
    // Urutkan berdasarkan bulan Target Open Jualan (Jan–Des); desa yang belum
    // ditentukan bulannya diletakkan di bagian paling bawah.
    return [...base].sort((a, b) => {
      const monthA = a.targetOpenMonth ?? Number.POSITIVE_INFINITY
      const monthB = b.targetOpenMonth ?? Number.POSITIVE_INFINITY
      if (monthA !== monthB) return monthA - monthB
      const kecamatanCompare = a.kecamatan.localeCompare(b.kecamatan, 'id', { sensitivity: 'base' })
      if (kecamatanCompare !== 0) return kecamatanCompare
      return a.namaDesa.localeCompare(b.namaDesa, 'id', { sensitivity: 'base' })
    })
  }, [items, search])

  const summary = useMemo(() => {
    const desa = filtered.length
    const potensi = filtered.reduce((sum, row) => sum + (Number(row.estimasiPotensiKK) || 0), 0)
    const targetTahunan = filtered.reduce(
      (sum, row) => sum + row.months.reduce((acc, item) => acc + (Number(item.target) || 0), 0),
      0
    )
    return { desa, potensi, targetTahunan }
  }, [filtered])

  const mappedCount = useMemo(
    () => items.filter((row) => Number.isFinite(row.latitude) && Number.isFinite(row.longitude)).length,
    [items]
  )

  const mapRows = useMemo(
    () =>
      filtered.map((row) => ({
        id: row.id,
        year: row.year,
        namaDesa: row.namaDesa,
        kecamatan: row.kecamatan,
        statusPerijinan: row.statusPerijinan,
        statusJaringan: row.statusJaringan,
        picPerijinan: row.picPerijinan,
        targetOpenMonth: row.targetOpenMonth,
        latitude: row.latitude,
        longitude: row.longitude,
      })),
    [filtered]
  )

  const updateFormMonth = (month: number, value: string) => {
    const target = Math.max(0, Math.trunc(Number(value) || 0))
    setForm((prev) =>
      prev
        ? { ...prev, months: prev.months.map((item) => (item.month === month ? { ...item, target } : item)) }
        : prev
    )
  }

  const handleGeocodeAll = async () => {
    if (!canMutate || isGeocoding) return
    setIsGeocoding(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/annual-plan/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, all: true }),
      })
      const payload = (await res.json().catch(() => null)) as
        | { updated?: number; failed?: number; processed?: number; error?: string }
        | null
      if (!res.ok) throw new Error(payload?.error || 'Gagal mencari koordinat desa.')
      setMessage(
        `Geocode selesai. Berhasil: ${payload?.updated ?? 0}, gagal: ${payload?.failed ?? 0} dari ${payload?.processed ?? 0} desa.`
      )
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencari koordinat desa.')
    } finally {
      setIsGeocoding(false)
    }
  }

  const handleFindCoordinates = async () => {
    if (!form || isLocating) return
    if (!form.kecamatan.trim() && !form.namaDesa.trim()) {
      setError('Isi kecamatan atau desa terlebih dahulu sebelum mencari koordinat.')
      return
    }
    setIsLocating(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/annual-plan/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, kecamatan: form.kecamatan, namaDesa: form.namaDesa }),
      })
      const payload = (await res.json().catch(() => null)) as
        | { latitude?: number; longitude?: number; error?: string }
        | null
      if (!res.ok || typeof payload?.latitude !== 'number' || typeof payload?.longitude !== 'number') {
        throw new Error(payload?.error || 'Koordinat tidak ditemukan. Isi manual atau geser marker.')
      }
      setForm((prev) =>
        prev
          ? {
              ...prev,
              latitude: Number(payload.latitude).toFixed(6),
              longitude: Number(payload.longitude).toFixed(6),
            }
          : prev
      )
      setMessage('Koordinat ditemukan. Sesuaikan dengan menggeser marker bila perlu.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Koordinat tidak ditemukan.')
    } finally {
      setIsLocating(false)
    }
  }

  const handleSave = async () => {
    if (!form || isSaving || !canMutate) return
    if (!form.kecamatan.trim() || !form.namaDesa.trim()) {
      setError('Kecamatan dan nama desa wajib diisi.')
      return
    }
    setIsSaving(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/annual-plan/desa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, year }),
      })
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(payload?.error || 'Gagal menyimpan data desa.')
      }
      setForm(null)
      setMessage('Data desa berhasil disimpan.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data desa.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (row: DesaRow) => {
    if (!canMutate) return
    if (!window.confirm(`Hapus desa "${row.namaDesa}" (${row.kecamatan})?`)) return
    setError('')
    setMessage('')
    try {
      const res = await fetch(`/api/annual-plan/desa?id=${row.id}&year=${year}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Gagal menghapus data desa.')
      setMessage('Data desa berhasil dihapus.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus data desa.')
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
      const res = await fetch('/api/annual-plan/import', { method: 'POST', body })
      const payload = (await res.json().catch(() => null)) as
        | { ok?: number; fail?: number; total?: number; year?: number; detectedYear?: number | null; error?: string }
        | null
      if (!res.ok) throw new Error(payload?.error || 'Gagal mengimpor data.')
      const usedYear = typeof payload?.year === 'number' ? payload.year : year
      const autoNote = usedYear !== year ? ` (tahun disesuaikan otomatis mengikuti berkas)` : ''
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
      'Kecamatan',
      'Desa',
      'Status Area',
      'Status Perijinan',
      'PIC Perijinan',
      'Deadline Ijin',
      'Status Jaringan',
      'Target Open Jualan',
      'Estimasi Potensi KK',
      'Catatan',
      ...MONTH_LABELS,
    ]
    const sample = [
      'Contoh Kecamatan',
      'Contoh Desa',
      'Open',
      'Proses',
      '',
      '',
      'Belum',
      `${MONTH_NAMES[0]} ${year}`,
      0,
      '',
      ...MONTH_LABELS.map(() => 0),
    ]
    const sheet = XLSX.utils.aoa_to_sheet([headers, sample])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, 'Peta Target Desa')
    XLSX.writeFile(workbook, `Template_Peta_Target_Desa_${year}.xlsx`)
  }

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
              <MapPinned className="h-4 w-4" />
              Peta Target Desa {year}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Daftar desa beserta status perijinan, status jaringan, dan rincian target aktivasi per bulan.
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
                Tambah Desa
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Jumlah Desa</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.desa)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Estimasi Potensi KK</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.potensi)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Total Target Aktivasi</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.targetTahunan)}</p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
              <MapPin className="h-4 w-4" />
              Sebaran Lokasi Desa
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              {formatNumber(mappedCount)} dari {formatNumber(items.length)} desa sudah memiliki koordinat. Klik
              &quot;Tampilkan Peta&quot; untuk melihat sebaran lokasi desa.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canMutate && (
              <button
                type="button"
                onClick={() => void handleGeocodeAll()}
                disabled={isGeocoding || items.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-50"
              >
                {isGeocoding ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                {isGeocoding ? 'Mencari koordinat...' : 'Geocode Semua'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowMap((value) => !value)}
              aria-expanded={showMap}
              className="inline-flex items-center gap-1.5 self-start rounded-lg border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
            >
              {showMap ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              {showMap ? 'Sembunyikan Peta' : 'Tampilkan Peta'}
            </button>
          </div>
        </div>
        {showMap && (
          <div className="mt-3">
            <AnnualPlanDesaMap rows={mapRows} />
          </div>
        )}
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
            placeholder="Cari kecamatan atau desa..."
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
            Belum ada data desa. Gunakan tombol &quot;Tambah Desa&quot; atau impor dari Excel.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                  <th className="px-3 py-2 font-medium">Kecamatan</th>
                  <th className="px-3 py-2 font-medium">Desa</th>
                  <th className="px-3 py-2 font-medium">Status Perijinan</th>
                  <th className="px-3 py-2 font-medium">PIC</th>
                  <th className="px-3 py-2 font-medium">Status Jaringan</th>
                  <th className="px-3 py-2 font-medium">Target Open Jualan</th>
                  <th className="px-3 py-2 text-right font-medium">Potensi KK</th>
                  <th className="px-3 py-2 text-right font-medium">Target Aktivasi</th>
                  {canMutate && <th className="px-3 py-2 text-right font-medium">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const total = row.months.reduce((sum, item) => sum + (Number(item.target) || 0), 0)
                  return (
                    <tr key={row.id} className="border-b border-line last:border-0 hover:bg-surface-muted/60">
                      <td className="px-3 py-2 text-ink">{row.kecamatan}</td>
                      <td className="px-3 py-2 font-medium text-ink">{row.namaDesa}</td>
                      <td className="px-3 py-2 text-ink-muted">{row.statusPerijinan || '-'}</td>
                      <td className="px-3 py-2 text-ink-muted">{row.picPerijinan || '-'}</td>
                      <td className="px-3 py-2 text-ink-muted">{row.statusJaringan || '-'}</td>
                      <td className="px-3 py-2 text-ink">{formatMonthLabel(row.targetOpenMonth, row.year)}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatNumber(row.estimasiPotensiKK)}</td>
                      <td className="px-3 py-2 text-right font-semibold text-ink">{formatNumber(total)}</td>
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
                              aria-label={`Ubah ${row.namaDesa}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(row)}
                              className="rounded-md p-1.5 text-rose-600 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              aria-label={`Hapus ${row.namaDesa}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })}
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
                {form.id ? 'Ubah Data Desa' : 'Tambah Data Desa'}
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
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Kecamatan *</span>
                  <input
                    type="text"
                    value={form.kecamatan}
                    onChange={(event) => setForm({ ...form, kecamatan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Desa *</span>
                  <input
                    type="text"
                    value={form.namaDesa}
                    onChange={(event) => setForm({ ...form, namaDesa: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Status Area</span>
                  <input
                    type="text"
                    value={form.statusArea}
                    onChange={(event) => setForm({ ...form, statusArea: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Status Perijinan</span>
                  <input
                    type="text"
                    value={form.statusPerijinan}
                    onChange={(event) => setForm({ ...form, statusPerijinan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">PIC Perijinan</span>
                  <input
                    type="text"
                    value={form.picPerijinan}
                    onChange={(event) => setForm({ ...form, picPerijinan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Deadline Ijin</span>
                  <input
                    type="date"
                    value={form.deadlineIjin}
                    onChange={(event) => setForm({ ...form, deadlineIjin: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Status Jaringan</span>
                  <input
                    type="text"
                    value={form.statusJaringan}
                    onChange={(event) => setForm({ ...form, statusJaringan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Target Open Jualan (Bulan)</span>
                  <select
                    value={form.targetOpenMonth}
                    onChange={(event) => setForm({ ...form, targetOpenMonth: event.target.value })}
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
                  <span className="text-xs font-medium text-ink-muted">Estimasi Potensi KK</span>
                  <input
                    type="number"
                    min={0}
                    value={form.estimasiPotensiKK}
                    onChange={(event) =>
                      setForm({ ...form, estimasiPotensiKK: Math.max(0, Math.trunc(Number(event.target.value) || 0)) })
                    }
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

              <div className="rounded-lg border border-line bg-surface-muted/50 p-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs font-medium text-ink-muted">Lokasi Desa (Koordinat)</span>
                  <button
                    type="button"
                    onClick={() => void handleFindCoordinates()}
                    disabled={isLocating}
                    className="inline-flex items-center gap-1.5 self-start rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-50"
                  >
                    {isLocating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LocateFixed className="h-3.5 w-3.5" />}
                    {isLocating ? 'Mencari...' : 'Cari dari Nama'}
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-medium text-ink-muted">Latitude</span>
                    <input
                      type="number"
                      step="any"
                      value={form.latitude}
                      onChange={(event) => setForm({ ...form, latitude: event.target.value })}
                      placeholder="-6.755900"
                      className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-ink-muted">Longitude</span>
                    <input
                      type="number"
                      step="any"
                      value={form.longitude}
                      onChange={(event) => setForm({ ...form, longitude: event.target.value })}
                      placeholder="111.038700"
                      className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                    />
                  </label>
                </div>
                <p className="mt-2 text-[11px] text-ink-muted">
                  Klik pada peta untuk menaruh titik, atau geser marker untuk koreksi manual.
                </p>
                <div className="mt-2">
                  <AnnualPlanLocationPicker
                    latitude={form.latitude.trim() === '' ? null : Number(form.latitude)}
                    longitude={form.longitude.trim() === '' ? null : Number(form.longitude)}
                    onChange={(latitude, longitude) =>
                      setForm((prev) =>
                        prev ? { ...prev, latitude: latitude.toFixed(6), longitude: longitude.toFixed(6) } : prev
                      )
                    }
                  />
                </div>
              </div>

              <div>
                <span className="text-xs font-medium text-ink-muted">Target Aktivasi per Bulan</span>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {form.months.map((item) => (
                    <label key={item.month} className="block">
                      <span className="text-[11px] font-medium text-ink-muted">{MONTH_LABELS[item.month - 1]}</span>
                      <input
                        type="number"
                        min={0}
                        value={item.target}
                        onChange={(event) => updateFormMonth(item.month, event.target.value)}
                        className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-ink outline-none focus:border-brand"
                      />
                    </label>
                  ))}
                </div>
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
