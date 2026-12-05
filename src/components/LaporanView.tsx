'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Download, Loader2, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { formatReportDate, getReportWeekday, toReportDateKey } from '@/lib/report-date'

type DigitalCreatorReport = {
  id: number
  date: string
  ratingGoogleMaps: number | null
  followersInstagram: number | null
  posterProduksi: number | null
  posterPosting: number | null
  videoProduksi: number | null
  videoPosting: number | null
  highPerformingIg: number | null
  highPerformingTiktok: number | null
  messageIg: number | null
  messageGoogleReview: number | null
  kendalaTeknis: string | null
  kendalaNonTeknis: string | null
  keterangan: string | null
}

type FormState = {
  date: string
  ratingGoogleMaps: string
  followersInstagram: string
  posterProduksi: string
  posterPosting: string
  videoProduksi: string
  videoPosting: string
  highPerformingIg: string
  highPerformingTiktok: string
  messageIg: string
  messageGoogleReview: string
  kendalaTeknis: string
  kendalaNonTeknis: string
  keterangan: string
}

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]
const COUNT_FIELDS = [
  'posterProduksi', 'posterPosting', 'videoProduksi', 'videoPosting',
] as const
type CountField = (typeof COUNT_FIELDS)[number]

const now = new Date()
const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'
const thClass = 'border border-blue-700 bg-blue-600 px-2 py-2 text-center text-xs font-semibold text-white whitespace-nowrap'
const tdClass = 'border border-line px-2 py-2 text-center text-xs text-ink whitespace-nowrap'

function emptyForm(date: string): FormState {
  return {
    date,
    ratingGoogleMaps: '',
    followersInstagram: '',
    posterProduksi: '',
    posterPosting: '',
    videoProduksi: '',
    videoPosting: '',
    highPerformingIg: '',
    highPerformingTiktok: '',
    messageIg: '',
    messageGoogleReview: '',
    kendalaTeknis: '',
    kendalaNonTeknis: '',
    keterangan: '',
  }
}

function formatNumber(value: number | null | undefined, decimals = 0) {
  if (value === null || value === undefined) return '-'
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)
}

function displayValue(value: number | null | undefined, decimals = 0) {
  if (value === null || value === undefined || value === 0) return '-'
  return formatNumber(value, decimals)
}

function getMonthLabel(month: string) {
  const [year, monthNum] = month.split('-').map(Number)
  return `${MONTHS[monthNum - 1]} ${year}`
}

function monthRange(month: string) {
  const [year, monthNum] = month.split('-').map(Number)
  const start = `${year}-${String(monthNum).padStart(2, '0')}-01`
  const lastDay = new Date(year, monthNum, 0).getDate()
  const end = `${year}-${String(monthNum).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  return { start, end }
}

export function LaporanView({
  userRole,
  readOnly: readOnlyProp,
}: {
  userRole: string
  readOnly?: boolean
}) {
  const roleUpper = (userRole || '').toUpperCase()
  const readOnly =
    readOnlyProp ??
    !(roleUpper === 'CREATOR_DIGITAL' || roleUpper === 'ADMIN' || roleUpper === 'DEVELOPER')

  const [month, setMonth] = useState(currentMonth)
  const [rows, setRows] = useState<DigitalCreatorReport[]>([])
  const [form, setForm] = useState<FormState>(emptyForm(localDate(now)))
  const [editId, setEditId] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)

  const loadRows = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { start, end } = monthRange(month)
      const response = await fetch(`/api/laporan?startDate=${start}&endDate=${end}`, {
        cache: 'no-store',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Gagal memuat laporan.')
      setRows(
        Array.isArray(data)
          ? data.map((row: DigitalCreatorReport) => ({ ...row, date: toReportDateKey(row.date) }))
          : [],
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan.')
    } finally {
      setLoading(false)
    }
  }, [month])

  useEffect(() => {
    void loadRows()
  }, [loadRows])

  const totals = useMemo(() => {
    const result = Object.fromEntries(COUNT_FIELDS.map((key) => [key, 0])) as Record<CountField, number>
    let ratingSum = 0
    let ratingCount = 0
    for (const row of rows) {
      for (const key of COUNT_FIELDS) result[key] += Number(row[key] || 0)
      if (row.ratingGoogleMaps !== null && row.ratingGoogleMaps !== undefined) {
        ratingSum += row.ratingGoogleMaps
        ratingCount++
      }
    }
    const averageRating = ratingCount ? ratingSum / ratingCount : 0
    return { ...result, averageRating }
  }, [rows])

  const openCreate = () => {
    setEditId(null)
    setForm(emptyForm(month === currentMonth ? localDate(now) : `${month}-01`))
    setError('')
    setNotice('')
    setIsOpen(true)
  }

  const openEdit = (row: DigitalCreatorReport) => {
    const next = emptyForm(toReportDateKey(row.date))
    next.ratingGoogleMaps = row.ratingGoogleMaps !== null ? String(row.ratingGoogleMaps) : ''
    next.followersInstagram = row.followersInstagram !== null ? String(row.followersInstagram) : ''
    next.posterProduksi = row.posterProduksi !== null ? String(row.posterProduksi) : ''
    next.posterPosting = row.posterPosting !== null ? String(row.posterPosting) : ''
    next.videoProduksi = row.videoProduksi !== null ? String(row.videoProduksi) : ''
    next.videoPosting = row.videoPosting !== null ? String(row.videoPosting) : ''
    next.highPerformingIg = row.highPerformingIg !== null ? String(row.highPerformingIg) : ''
    next.highPerformingTiktok = row.highPerformingTiktok !== null ? String(row.highPerformingTiktok) : ''
    next.messageIg = row.messageIg !== null ? String(row.messageIg) : ''
    next.messageGoogleReview = row.messageGoogleReview !== null ? String(row.messageGoogleReview) : ''
    next.kendalaTeknis = row.kendalaTeknis ?? ''
    next.kendalaNonTeknis = row.kendalaNonTeknis ?? ''
    next.keterangan = row.keterangan ?? ''
    setEditId(row.id)
    setForm(next)
    setError('')
    setNotice('')
    setIsOpen(true)
  }

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(editId ? `/api/laporan/${editId}` : '/api/laporan', {
        method: editId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal menyimpan laporan.')
      setIsOpen(false)
      setNotice(editId ? 'Laporan berhasil diperbarui.' : 'Laporan berhasil ditambahkan.')
      await loadRows()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan laporan.')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (row: DigitalCreatorReport) => {
    if (!window.confirm(`Hapus laporan tanggal ${formatReportDate(row.date)}?`)) return
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/laporan/${row.id}`, { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal menghapus laporan.')
      setRows((current) => current.filter((item) => item.id !== row.id))
      setNotice('Laporan berhasil dihapus.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus laporan.')
    }
  }

  const exportExcel = async () => {
    if (!rows.length || isExporting) return
    setIsExporting(true)
    setError('')
    try {
      const XLSX = await import('xlsx')
      const exportRows = rows.map((row) => ({
        Hari: getReportWeekday(row.date),
        'Tanggal/Bulan/Tahun': formatReportDate(row.date),
        'Rating Google Maps': row.ratingGoogleMaps ?? '',
        'Followers Instagram': row.followersInstagram ?? '',
        'Poster Produksi': row.posterProduksi ?? '',
        'Poster Posting': row.posterPosting ?? '',
        'Video Produksi': row.videoProduksi ?? '',
        'Video Posting': row.videoPosting ?? '',
        'Konten IG': row.highPerformingIg ?? '',
        'Konten TikTok': row.highPerformingTiktok ?? '',
        'Message IG': row.messageIg ?? '',
        'Message Google Review': row.messageGoogleReview ?? '',
        'Kendala Teknis': row.kendalaTeknis ?? '',
        'Kendala Non-Teknis': row.kendalaNonTeknis ?? '',
        Keterangan: row.keterangan ?? '',
      }))
      exportRows.push({
        Hari: 'TOTAL',
        'Tanggal/Bulan/Tahun': '',
        'Rating Google Maps': Number(totals.averageRating.toFixed(1)),
        'Followers Instagram': '',
        'Poster Produksi': totals.posterProduksi,
        'Poster Posting': totals.posterPosting,
        'Video Produksi': totals.videoProduksi,
        'Video Posting': totals.videoPosting,
        'Konten IG': '',
        'Konten TikTok': '',
        'Message IG': '',
        'Message Google Review': '',
        'Kendala Teknis': '',
        'Kendala Non-Teknis': '',
        Keterangan: '',
      })
      const worksheet = XLSX.utils.json_to_sheet(exportRows)
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Monitoring Digital Creator')
      XLSX.writeFile(workbook, `Laporan-Digital-Creator-${month}.xlsx`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor laporan.')
    } finally {
      setIsExporting(false)
    }
  }

  const importExcel = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setIsImporting(true)
    setError('')
    setNotice('')
    try {
      const formData = new FormData()
      formData.append('file', file)
      const response = await fetch('/api/laporan/import', { method: 'POST', body: formData })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal mengimpor laporan.')
      await loadRows()
      setNotice(result.message || 'Import laporan selesai.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor laporan.')
    } finally {
      setIsImporting(false)
      event.target.value = ''
    }
  }

  const columnCount = 15 + (readOnly ? 0 : 1)

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">Monitoring Harian Digital Creator</h1>
          <p className="mt-1 text-sm text-ink-muted">Rekap harian rating, followers, produksi konten, message, dan kendala.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs">
            <CalendarDays className="h-4 w-4 text-ink-muted" />
            <span className="sr-only">Pilih bulan laporan</span>
            <input
              type="month"
              aria-label="Pilih bulan laporan"
              value={month}
              onChange={(event) => setMonth(event.target.value || currentMonth)}
              className="bg-transparent font-semibold text-ink outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => void exportExcel()}
            disabled={!rows.length || isExporting}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
          >
            {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Export Excel
          </button>
          {!readOnly && (
            <>
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                aria-label="Pilih file Excel laporan Digital Creator"
                onChange={importExcel}
              />
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                disabled={isImporting}
                className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
              >
                {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {isImporting ? 'Mengimpor...' : 'Import Excel'}
              </button>
            </>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" /> Tambah Laporan
            </button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</p>}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-[1600px] border-collapse text-sm">
            <thead>
              <tr>
                <th colSpan={columnCount} className="border border-blue-900 bg-blue-900 px-3 py-1 text-center text-base font-bold uppercase tracking-wide text-white">
                  Form Monitoring Harian Digital Creator
                </th>
              </tr>
              <tr>
                <th colSpan={columnCount} className="border border-blue-700 bg-blue-600 px-3 py-1 text-center text-sm font-semibold text-white">
                  Bulan {getMonthLabel(month)}
                </th>
              </tr>
              <tr>
                <th rowSpan={2} className={thClass}>Hari</th>
                <th rowSpan={2} className={thClass}>Tanggal/Bulan/Tahun</th>
                <th rowSpan={2} className={thClass}>Rating Google Maps</th>
                <th rowSpan={2} className={thClass}>Followers Instagram</th>
                <th colSpan={2} className={thClass}>Poster</th>
                <th colSpan={2} className={thClass}>Video</th>
                <th colSpan={2} className={thClass}>Konten</th>
                <th colSpan={2} className={thClass}>Message</th>
                <th colSpan={2} className={thClass}>Kendala</th>
                <th rowSpan={2} className={thClass}>Keterangan</th>
                {!readOnly && <th rowSpan={2} className={thClass}>Aksi</th>}
              </tr>
              <tr>
                {[
                  'Produksi', 'Posting',
                  'Produksi', 'Posting',
                  'IG', 'TikTok',
                  'IG', 'Google Review',
                  'Teknis', 'Non-Teknis',
                ].map((label, idx) => (
                  <th key={idx} className={thClass}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={columnCount} className="border border-line px-4 py-10 text-center text-ink-muted"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Memuat laporan...</td></tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={columnCount} className="border border-line px-4 py-10 text-center text-ink-muted">
                    Belum ada laporan untuk bulan {getMonthLabel(month)}.
                    {!readOnly && (
                      <button type="button" onClick={openCreate} className="ml-2 font-semibold text-blue-600 hover:underline">
                        Tambah laporan
                      </button>
                    )}
                  </td>
                </tr>
              ) : rows.map((row) => (
                <tr key={row.id} className="text-ink hover:bg-blue-50/60 dark:hover:bg-blue-950/20">
                  <td className={tdClass}>{getReportWeekday(row.date)}</td>
                  <td className={tdClass}>{formatReportDate(row.date)}</td>
                  <td className={tdClass}>{displayValue(row.ratingGoogleMaps, 1)}</td>
                  <td className={tdClass}>{displayValue(row.followersInstagram)}</td>
                  <td className={tdClass}>{displayValue(row.posterProduksi)}</td>
                  <td className={tdClass}>{displayValue(row.posterPosting)}</td>
                  <td className={tdClass}>{displayValue(row.videoProduksi)}</td>
                  <td className={tdClass}>{displayValue(row.videoPosting)}</td>
                  <td className={tdClass}>{displayValue(row.highPerformingIg)}</td>
                  <td className={tdClass}>{displayValue(row.highPerformingTiktok)}</td>
                  <td className={tdClass}>{displayValue(row.messageIg)}</td>
                  <td className={tdClass}>{displayValue(row.messageGoogleReview)}</td>
                  <td className="max-w-40 whitespace-normal border border-line px-3 py-2 text-left text-xs text-ink">{row.kendalaTeknis || '-'}</td>
                  <td className="max-w-40 whitespace-normal border border-line px-3 py-2 text-left text-xs text-ink">{row.kendalaNonTeknis || '-'}</td>
                  <td className="max-w-80 whitespace-normal border border-line px-3 py-2 text-left text-xs text-ink">{row.keterangan || '-'}</td>
                  {!readOnly && (
                    <td className="border border-line px-2 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" onClick={() => openEdit(row)} aria-label={`Ubah laporan ${formatReportDate(row.date)}`} className="rounded-md p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"><Pencil className="h-4 w-4" /></button>
                        <button type="button" onClick={() => void remove(row)} aria-label={`Hapus laporan ${formatReportDate(row.date)}`} className="rounded-md p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {!loading && rows.length > 0 && (
                <tr className="bg-yellow-300 font-bold text-slate-900">
                  <td colSpan={2} className="border border-yellow-500 px-3 py-2 text-left">TOTAL</td>
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{formatNumber(totals.averageRating, 1)}</td>
                  <td className="border border-yellow-500" />
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{totals.posterProduksi || '-'}</td>
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{totals.posterPosting || '-'}</td>
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{totals.videoProduksi || '-'}</td>
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{totals.videoPosting || '-'}</td>
                  <td className="border border-yellow-500" />
                  <td className="border border-yellow-500" />
                  <td className="border border-yellow-500" />
                  <td className="border border-yellow-500" />
                  <td className="border border-yellow-500" />
                  <td className="border border-yellow-500" />
                  <td className="border border-yellow-500" />
                  {!readOnly && <td className="border border-yellow-500" />}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setIsOpen(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="laporan-form-title" className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-surface p-4 shadow-2xl sm:max-w-4xl sm:rounded-2xl sm:p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 id="laporan-form-title" className="text-lg font-bold text-ink">{editId ? 'Ubah Laporan Digital Creator' : 'Tambah Laporan Digital Creator'}</h2>
                <p className="mt-1 text-sm text-ink-muted">Satu laporan dapat dicatat untuk setiap tanggal.</p>
              </div>
              <button type="button" onClick={() => setIsOpen(false)} disabled={saving} aria-label="Tutup form" className="rounded-lg p-2 text-ink-muted hover:bg-surface-muted"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={save} className="space-y-5">
              <label className="block text-sm font-medium text-ink">
                Tanggal
                <input type="date" required value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} className={`${inputClass} mt-1`} />
              </label>

              <section>
                <h3 className="mb-3 text-sm font-bold text-ink">Rating &amp; Followers</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-sm font-medium text-ink">
                    Rating Google Maps
                    <input type="number" min="0" max="5" step="0.1" value={form.ratingGoogleMaps} onChange={(event) => setForm({ ...form, ratingGoogleMaps: event.target.value })} className={`${inputClass} mt-1`} />
                  </label>
                  <label className="text-sm font-medium text-ink">
                    Followers Instagram
                    <input type="number" min="0" step="1" value={form.followersInstagram} onChange={(event) => setForm({ ...form, followersInstagram: event.target.value })} className={`${inputClass} mt-1`} />
                  </label>
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-sm font-bold text-ink">Poster &amp; Video</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { key: 'posterProduksi', label: 'Poster Produksi' },
                    { key: 'posterPosting', label: 'Poster Posting' },
                    { key: 'videoProduksi', label: 'Video Produksi' },
                    { key: 'videoPosting', label: 'Video Posting' },
                  ].map(({ key, label }) => (
                    <label key={key} className="text-sm font-medium text-ink">
                      {label}
                      <input type="number" min="0" step="1" value={form[key as keyof FormState]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-sm font-bold text-ink">Konten &amp; Message</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { key: 'highPerformingIg', label: 'Konten IG' },
                    { key: 'highPerformingTiktok', label: 'Konten TikTok' },
                    { key: 'messageIg', label: 'Message IG' },
                    { key: 'messageGoogleReview', label: 'Message Google Review' },
                  ].map(({ key, label }) => (
                    <label key={key} className="text-sm font-medium text-ink">
                      {label}
                      <input type="number" min="0" step="1" value={form[key as keyof FormState]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-sm font-bold text-ink">Kendala</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-sm font-medium text-ink">
                    Kendala Teknis
                    <input type="text" value={form.kendalaTeknis} onChange={(event) => setForm({ ...form, kendalaTeknis: event.target.value })} className={`${inputClass} mt-1`} />
                  </label>
                  <label className="text-sm font-medium text-ink">
                    Kendala Non-Teknis
                    <input type="text" value={form.kendalaNonTeknis} onChange={(event) => setForm({ ...form, kendalaNonTeknis: event.target.value })} className={`${inputClass} mt-1`} />
                  </label>
                </div>
              </section>

              <label className="block text-sm font-medium text-ink">
                Keterangan
                <textarea maxLength={2000} value={form.keterangan} onChange={(event) => setForm({ ...form, keterangan: event.target.value })} className={`${inputClass} mt-1 min-h-24 resize-y`} />
              </label>

              {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <button type="button" onClick={() => setIsOpen(false)} disabled={saving} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink">Batal</button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {saving ? 'Menyimpan...' : 'Simpan Laporan'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
