'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Download, Loader2, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { getReportWeekday, toReportDateKey } from '@/lib/report-date'

type SalesDailyReport = {
  date: string
  flyer: number
  prospekDatabase: number
  areaProduktif: string
  kendala: string
  eventName: string
  komunitas: string
  perijinanDesa: string
  perijinanStatus: string
  rtTercover: number
  pengawalanOnsite: number
  pengawalanOnchat: number
  pengawalanTidak: number
}

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

const now = new Date()
const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'
const labelClass = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted'

type FormState = {
  date: string
  flyer: string
  prospekDatabase: string
  areaProduktif: string
  kendala: string
  eventName: string
  komunitas: string
  perijinanDesa: string
  perijinanStatus: string
  rtTercover: string
  pengawalanOnsite: string
  pengawalanOnchat: string
  pengawalanTidak: string
}

function emptyForm(date: string): FormState {
  return {
    date,
    flyer: '',
    prospekDatabase: '',
    areaProduktif: '',
    kendala: '',
    eventName: '',
    komunitas: '',
    perijinanDesa: '',
    perijinanStatus: '',
    rtTercover: '',
    pengawalanOnsite: '',
    pengawalanOnchat: '',
    pengawalanTidak: '',
  }
}

function weekday(date: string) {
  return getReportWeekday(date)
}

function displayDate(date: string) {
  return new Date(`${toReportDateKey(date)}T00:00:00`).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
}

function num(value: string) {
  const n = parseInt(value, 10)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

function displayNum(value: number | null | undefined) {
  return value === null || value === undefined || value === 0 ? '-' : String(value)
}

function displayText(value: string | null | undefined) {
  return value && value.trim() ? value : '-'
}

function monthLabel(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  return `${MONTHS[monthNumber - 1]} ${year}`
}

export function SalesDailyReportView({ readOnly = false }: { readOnly?: boolean }) {
  const [month, setMonth] = useState(currentMonth)
  const [rows, setRows] = useState<SalesDailyReport[]>([])
  const [form, setForm] = useState<FormState>(emptyForm(localDate(now)))
  const [editingDate, setEditingDate] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)

  const loadRows = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/sales-daily-report?month=${month.slice(5)}&year=${month.slice(0, 4)}`, {
        cache: 'no-store',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Gagal memuat laporan.')
      setRows(
        Array.isArray(data)
          ? data.map((row: SalesDailyReport) => ({ ...row, date: toReportDateKey(row.date) }))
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
    return rows.reduce(
      (acc, row) => ({
        flyer: acc.flyer + Number(row.flyer || 0),
        prospekDatabase: acc.prospekDatabase + Number(row.prospekDatabase || 0),
        rtTercover: acc.rtTercover + Number(row.rtTercover || 0),
        pengawalanOnsite: acc.pengawalanOnsite + Number(row.pengawalanOnsite || 0),
        pengawalanOnchat: acc.pengawalanOnchat + Number(row.pengawalanOnchat || 0),
        pengawalanTidak: acc.pengawalanTidak + Number(row.pengawalanTidak || 0),
      }),
      { flyer: 0, prospekDatabase: 0, rtTercover: 0, pengawalanOnsite: 0, pengawalanOnchat: 0, pengawalanTidak: 0 }
    )
  }, [rows])

  const openCreate = () => {
    setEditingDate(null)
    setForm(emptyForm(`${month}-01`))
    setError('')
    setNotice('')
    setIsOpen(true)
  }

  const openEdit = (row: SalesDailyReport) => {
    setEditingDate(row.date)
    setForm({
      date: row.date,
      flyer: String(row.flyer ?? ''),
      prospekDatabase: String(row.prospekDatabase ?? ''),
      areaProduktif: row.areaProduktif ?? '',
      kendala: row.kendala ?? '',
      eventName: row.eventName ?? '',
      komunitas: row.komunitas ?? '',
      perijinanDesa: row.perijinanDesa ?? '',
      perijinanStatus: row.perijinanStatus ?? '',
      rtTercover: String(row.rtTercover ?? ''),
      pengawalanOnsite: String(row.pengawalanOnsite ?? ''),
      pengawalanOnchat: String(row.pengawalanOnchat ?? ''),
      pengawalanTidak: String(row.pengawalanTidak ?? ''),
    })
    setError('')
    setNotice('')
    setIsOpen(true)
  }

  const handleDelete = async (row: SalesDailyReport) => {
    if (!confirm(`Hapus laporan tanggal ${displayDate(row.date)}?`)) return
    try {
      const response = await fetch(`/api/sales-daily-report/${row.date}`, { method: 'DELETE' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Gagal menghapus laporan.')
      setRows((prev) => prev.filter((item) => item.date !== row.date))
      setNotice('Laporan berhasil dihapus.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus laporan.')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const url = editingDate ? `/api/sales-daily-report/${editingDate}` : '/api/sales-daily-report'
      const method = editingDate ? 'PUT' : 'POST'
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: form.date,
          flyer: num(form.flyer),
          prospekDatabase: num(form.prospekDatabase),
          areaProduktif: form.areaProduktif,
          kendala: form.kendala,
          eventName: form.eventName,
          komunitas: form.komunitas,
          perijinanDesa: form.perijinanDesa,
          perijinanStatus: form.perijinanStatus,
          rtTercover: num(form.rtTercover),
          pengawalanOnsite: num(form.pengawalanOnsite),
          pengawalanOnchat: num(form.pengawalanOnchat),
          pengawalanTidak: num(form.pengawalanTidak),
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Gagal menyimpan laporan.')
      setIsOpen(false)
      setNotice(editingDate ? 'Laporan berhasil diperbarui.' : 'Laporan berhasil ditambahkan.')
      void loadRows()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan laporan.')
    } finally {
      setSaving(false)
    }
  }

  const handleExport = async () => {
    if (isExporting || rows.length === 0) return
    setIsExporting(true)
    try {
      const XLSX = await import('xlsx')
      const exportRows = rows.map((row) => ({
        Hari: weekday(row.date),
        'Tanggal/Bulan/Tahun': displayDate(row.date),
        'Jumlah Flyer': row.flyer ?? 0,
        'Jumlah Prospek & Database': row.prospekDatabase ?? 0,
        'Area Produktif': row.areaProduktif ?? '',
        'Kendala Yang Dialami': row.kendala ?? '',
        'Event Komunitas': row.eventName ?? '',
        'Event Desa': row.komunitas ?? '',
        'Perijinan Desa': row.perijinanDesa ?? '',
        'Perijinan Status': row.perijinanStatus ?? '',
        'Jumlah RT Tercover': row.rtTercover ?? 0,
        'Pengawalan Onsite': row.pengawalanOnsite ?? 0,
        'Pengawalan Onchat': row.pengawalanOnchat ?? 0,
        'Pengawalan Tidak': row.pengawalanTidak ?? 0,
      }))
      exportRows.push({
        Hari: 'TOTAL',
        'Tanggal/Bulan/Tahun': '',
        'Jumlah Flyer': totals.flyer,
        'Jumlah Prospek & Database': totals.prospekDatabase,
        'Area Produktif': '',
        'Kendala Yang Dialami': '',
        'Event Komunitas': '',
        'Event Desa': '',
        'Perijinan Desa': '',
        'Perijinan Status': '',
        'Jumlah RT Tercover': totals.rtTercover,
        'Pengawalan Onsite': totals.pengawalanOnsite,
        'Pengawalan Onchat': totals.pengawalanOnchat,
        'Pengawalan Tidak': totals.pengawalanTidak,
      } as never)
      const worksheet = XLSX.utils.json_to_sheet(exportRows)
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Laporan Penjualan')
      XLSX.writeFile(workbook, `Laporan-Penjualan-Harian-${month}.xlsx`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal export data.')
    } finally {
      setIsExporting(false)
    }
  }

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    setIsImporting(true)
    setError('')
    setNotice('')
    try {
      const formData = new FormData()
      formData.append('file', file)
      const response = await fetch('/api/sales-daily-report/import', {
        method: 'POST',
        body: formData,
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal mengimpor laporan.')

      await loadRows()
      setNotice(result.message || 'Import laporan selesai.')
      if (Array.isArray(result.errors) && result.errors.length) {
        setError(result.errors.join(' '))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor laporan.')
    } finally {
      setIsImporting(false)
      event.target.value = ''
    }
  }

  const thClass =
    'border border-blue-700 bg-blue-600 px-2 py-2 text-center text-xs font-semibold text-white whitespace-nowrap'
  const tdClass =
    'border border-line px-2 py-2 text-center text-xs text-ink whitespace-nowrap'
  const tdLeftClass =
    'border border-line px-2 py-2 text-left text-xs text-ink'

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">Laporan Penjualan &amp; Event Harian</h1>
          <p className="text-sm text-ink-muted">Rekap harian flyer, prospek database, area produktif, event, perijinan, RT tercover, dan pengawalan.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <>
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                aria-label="Pilih file Excel laporan penjualan"
                onChange={handleImport}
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
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs">
            <CalendarDays className="h-4 w-4 text-ink-muted" />
            <span className="sr-only">Pilih bulan</span>
            <input
              aria-label="Pilih bulan laporan"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value || currentMonth)}
              className="bg-transparent font-semibold text-ink outline-none"
            />
          </label>
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting || rows.length === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
          >
            {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Export Excel
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Tambah Laporan
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-[1450px] border-collapse text-sm">
            <thead>
              <tr>
                <th colSpan={readOnly ? 14 : 15} className="border border-blue-900 bg-blue-900 px-3 py-1 text-center text-base font-bold uppercase text-white">
                  Form Harian Penjualan &amp; Event
                </th>
              </tr>
              <tr>
                <th colSpan={readOnly ? 14 : 15} className="border border-blue-700 bg-blue-600 px-3 py-1 text-center text-sm font-semibold text-white">
                  Bulan {monthLabel(month)}
                </th>
              </tr>
              <tr>
                <th rowSpan={2} className="border border-blue-700 bg-blue-600 px-2 py-2 text-center text-xs font-semibold text-white whitespace-nowrap">Hari</th>
                <th rowSpan={2} className="border border-blue-700 bg-blue-600 px-2 py-2 text-center text-xs font-semibold text-white whitespace-nowrap">Tanggal/Bulan/Tahun</th>
                <th rowSpan={2} className="border border-blue-700 bg-blue-600 px-2 py-2 text-center text-xs font-semibold text-white whitespace-nowrap">Jumlah Flyer</th>
                <th rowSpan={2} className="border border-blue-700 bg-blue-600 px-2 py-2 text-center text-xs font-semibold text-white whitespace-nowrap">Jumlah Prospek &amp; Database</th>
                <th rowSpan={2} className="border border-blue-700 bg-blue-600 px-2 py-2 text-center text-xs font-semibold text-white whitespace-nowrap">Area Produktif</th>
                <th rowSpan={2} className="border border-blue-700 bg-blue-600 px-2 py-2 text-center text-xs font-semibold text-white whitespace-nowrap">Kendala Yang Dialami</th>
                <th colSpan={2} className={thClass}>Event</th>
                <th colSpan={2} className={thClass}>Perijinan</th>
                <th rowSpan={2} className="border border-blue-700 bg-blue-600 px-2 py-2 text-center text-xs font-semibold text-white whitespace-nowrap">Jumlah RT<br />Tercover</th>
                <th colSpan={3} className={thClass}>Pengawalan</th>
                {!readOnly && <th rowSpan={2} className={thClass}>Aksi</th>}
              </tr>
              <tr>
                <th className={thClass}>Komunitas</th>
                <th className={thClass}>Desa</th>
                <th className={thClass}>Desa</th>
                <th className={thClass}>Status</th>
                <th className={thClass}>Onsite</th>
                <th className={thClass}>Onchat</th>
                <th className={thClass}>Tidak</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={readOnly ? 14 : 15} className="border border-line px-4 py-10 text-center text-ink-muted"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Memuat data...</td></tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={readOnly ? 14 : 15} className="border border-line px-4 py-10 text-center text-ink-muted">
                    Belum ada data laporan untuk bulan {monthLabel(month)}.
                    {!readOnly && (
                      <button type="button" onClick={openCreate} className="ml-2 font-semibold text-blue-600 hover:underline">
                        Tambah laporan
                      </button>
                    )}
                  </td>
                </tr>
              ) : rows.map((row) => {
                const isSunday = getReportWeekday(row.date) === 'Minggu'
                const rowCellClass = isSunday
                  ? 'border border-line bg-orange-100 px-2 py-2 text-center text-xs text-ink whitespace-nowrap dark:bg-orange-950/30'
                  : tdClass
                const rowLeftClass = isSunday
                  ? 'border border-line bg-orange-100 px-2 py-2 text-left text-xs text-ink dark:bg-orange-950/30'
                  : tdLeftClass
                return (
                <tr key={row.date} className="hover:bg-blue-50/60 dark:hover:bg-blue-950/20">
                  <td className={`${rowCellClass} font-semibold`}>{weekday(row.date)}</td>
                  <td className={`${rowCellClass} tabular-nums`}>{displayDate(row.date)}</td>
                  <td className={`${rowCellClass} tabular-nums`}>{displayNum(row.flyer)}</td>
                  <td className={`${rowCellClass} tabular-nums`}>{displayNum(row.prospekDatabase)}</td>
                  <td className={rowLeftClass}>{displayText(row.areaProduktif)}</td>
                  <td className={rowLeftClass}>{displayText(row.kendala)}</td>
                  <td className={rowLeftClass}>{displayText(row.eventName)}</td>
                  <td className={rowLeftClass}>{displayText(row.komunitas)}</td>
                  <td className={rowLeftClass}>{displayText(row.perijinanDesa)}</td>
                  <td className={rowCellClass}>{displayText(row.perijinanStatus)}</td>
                  <td className={`${rowCellClass} tabular-nums`}>{displayNum(row.rtTercover)}</td>
                  <td className={`${rowCellClass} tabular-nums`}>{displayNum(row.pengawalanOnsite)}</td>
                  <td className={`${rowCellClass} tabular-nums`}>{displayNum(row.pengawalanOnchat)}</td>
                  <td className={`${rowCellClass} tabular-nums`}>{displayNum(row.pengawalanTidak)}</td>
                  {!readOnly && (
                    <td className={rowCellClass}>
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="rounded p-1 text-ink-muted hover:bg-surface-muted hover:text-blue-600"
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(row)}
                          className="rounded p-1 text-ink-muted hover:bg-surface-muted hover:text-rose-600"
                          title="Hapus"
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
            {!loading && rows.length > 0 && (
              <tfoot>
                <tr className="bg-yellow-300 font-bold text-slate-900">
                  <td className="border border-yellow-500 px-2 py-2 text-left" colSpan={2}>TOTAL</td>
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{totals.flyer.toLocaleString('id-ID')}</td>
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{totals.prospekDatabase.toLocaleString('id-ID')}</td>
                  <td className="border border-yellow-500" colSpan={6} />
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{totals.rtTercover.toLocaleString('id-ID')}</td>
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{totals.pengawalanOnsite.toLocaleString('id-ID')}</td>
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{totals.pengawalanOnchat.toLocaleString('id-ID')}</td>
                  <td className="border border-yellow-500 px-2 py-2 text-center tabular-nums">{totals.pengawalanTidak.toLocaleString('id-ID')}</td>
                  {!readOnly && <td className="border border-yellow-500" />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Card>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">
                {editingDate ? 'Edit Laporan Penjualan' : 'Tambah Laporan Penjualan'}
              </h2>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded p-1 text-ink-muted hover:bg-surface-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className={labelClass}>Tanggal</label>
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  required
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className={labelClass}>Jumlah Flyer</label>
                  <input
                    type="number"
                    min={0}
                    value={form.flyer}
                    onChange={(e) => setForm({ ...form, flyer: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Prospek &amp; Database</label>
                  <input
                    type="number"
                    min={0}
                    value={form.prospekDatabase}
                    onChange={(e) => setForm({ ...form, prospekDatabase: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>RT Tercover</label>
                  <input
                    type="number"
                    min={0}
                    value={form.rtTercover}
                    onChange={(e) => setForm({ ...form, rtTercover: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Area Produktif</label>
                  <input
                    type="text"
                    value={form.areaProduktif}
                    onChange={(e) => setForm({ ...form, areaProduktif: e.target.value })}
                    placeholder="Nama area"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>Event - Komunitas</label>
                  <input
                    type="text"
                    value={form.eventName}
                    onChange={(e) => setForm({ ...form, eventName: e.target.value })}
                    placeholder="Nama komunitas/event"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Event - Desa</label>
                  <input
                    type="text"
                    value={form.komunitas}
                    onChange={(e) => setForm({ ...form, komunitas: e.target.value })}
                    placeholder="Nama desa event"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>Perijinan Desa</label>
                  <input
                    type="text"
                    value={form.perijinanDesa}
                    onChange={(e) => setForm({ ...form, perijinanDesa: e.target.value })}
                    placeholder="Nama desa"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Perijinan Status</label>
                  <select
                    value={form.perijinanStatus}
                    onChange={(e) => setForm({ ...form, perijinanStatus: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">-</option>
                    <option value="ACC">ACC</option>
                    <option value="PROSES">PROSES</option>
                    <option value="DI TOLAK">DI TOLAK</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>Pengawalan Onsite</label>
                  <input
                    type="number"
                    min={0}
                    value={form.pengawalanOnsite}
                    onChange={(e) => setForm({ ...form, pengawalanOnsite: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Pengawalan Onchat</label>
                  <input
                    type="number"
                    min={0}
                    value={form.pengawalanOnchat}
                    onChange={(e) => setForm({ ...form, pengawalanOnchat: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Pengawalan Tidak</label>
                  <input
                    type="number"
                    min={0}
                    value={form.pengawalanTidak}
                    onChange={(e) => setForm({ ...form, pengawalanTidak: e.target.value })}
                    placeholder="0"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>Kendala Yang Dialami</label>
                <textarea
                  value={form.kendala}
                  onChange={(e) => setForm({ ...form, kendala: e.target.value })}
                  rows={2}
                  placeholder="Kendala yang dialami..."
                  className={inputClass}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingDate ? 'Simpan' : 'Tambah'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
