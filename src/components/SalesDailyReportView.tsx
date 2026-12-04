'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, Download, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Card } from '@/components/ui/Card'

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

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']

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
  return DAY_NAMES[new Date(`${date}T00:00:00`).getDay()]
}

function displayDate(date: string) {
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year}`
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

const PERIJINAN_STATUS_STYLES: Record<string, string> = {
  'ACC': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  'ACC!': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  'PROSES': 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  'PROSES!': 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  'DI TOLAK': 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  'DI TOLAK!': 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
}

function perijinanStatusBadge(status: string) {
  const trimmed = (status || '').trim().toUpperCase()
  if (!trimmed) return <span className="text-ink-muted">-</span>
  const style = PERIJINAN_STATUS_STYLES[trimmed] ?? 'bg-surface-muted text-ink-muted'
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${style}`}>
      {status}
    </span>
  )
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

  const loadRows = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/sales-daily-report?month=${month.slice(5)}&year=${month.slice(0, 4)}`, {
        cache: 'no-store',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Gagal memuat laporan.')
      setRows(data)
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
        Event: row.eventName ?? '',
        Komunitas: row.komunitas ?? '',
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
        Event: '',
        Komunitas: '',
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

  const thClass =
    'border border-line bg-surface-muted px-2 py-2 text-center text-[11px] font-semibold text-ink-muted whitespace-nowrap'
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
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs">
            <CalendarDays className="h-4 w-4 text-ink-muted" />
            <span className="sr-only">Pilih bulan</span>
            <select
              aria-label="Pilih bulan laporan"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="bg-transparent font-semibold text-ink outline-none"
            >
              {MONTHS.map((label, index) => (
                <option key={label} value={`${currentMonth.slice(0, 4)}-${String(index + 1).padStart(2, '0')}`}>
                  {label} {currentMonth.slice(0, 4)}
                </option>
              ))}
            </select>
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

      <Card className="overflow-x-auto">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-ink-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Memuat data...
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-ink-muted">
            <CalendarDays className="h-12 w-12 opacity-40" />
            <p>Belum ada data laporan untuk periode ini.</p>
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
        ) : (
          <div className="min-w-[1100px]">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th rowSpan={2} className={thClass}>Hari</th>
                <th rowSpan={2} className={thClass}>Tanggal</th>
                <th rowSpan={2} className={thClass}>Jumlah<br />Flyer</th>
                <th rowSpan={2} className={thClass}>Jumlah Prospek<br />&amp; Database</th>
                <th rowSpan={2} className={thClass}>Area<br />Produktif</th>
                <th rowSpan={2} className={thClass}>Kendala Yang<br />Dialami</th>
                <th colSpan={2} className={thClass}>Event</th>
                <th colSpan={2} className={thClass}>Perijinan</th>
                <th rowSpan={2} className={thClass}>Jumlah RT<br />Tercover</th>
                <th colSpan={3} className={thClass}>Pengawalan</th>
                {!readOnly && <th rowSpan={2} className={thClass}>Aksi</th>}
              </tr>
              <tr>
                <th className={thClass}>Event</th>
                <th className={thClass}>Komunitas</th>
                <th className={thClass}>Desa</th>
                <th className={thClass}>Status</th>
                <th className={thClass}>Onsite</th>
                <th className={thClass}>Onchat</th>
                <th className={thClass}>Tidak</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.date} className="hover:bg-surface-muted/50">
                  <td className={tdClass + ' font-semibold'}>{weekday(row.date)}</td>
                  <td className={tdClass + ' tabular-nums'}>{displayDate(row.date)}</td>
                  <td className={tdClass + ' tabular-nums'}>{displayNum(row.flyer)}</td>
                  <td className={tdClass + ' tabular-nums'}>{displayNum(row.prospekDatabase)}</td>
                  <td className={tdLeftClass}>{displayText(row.areaProduktif)}</td>
                  <td className={tdLeftClass}>{displayText(row.kendala)}</td>
                  <td className={tdLeftClass}>{displayText(row.eventName)}</td>
                  <td className={tdLeftClass}>{displayText(row.komunitas)}</td>
                  <td className={tdLeftClass}>{displayText(row.perijinanDesa)}</td>
                  <td className={tdClass}>{perijinanStatusBadge(row.perijinanStatus)}</td>
                  <td className={tdClass + ' tabular-nums'}>{displayNum(row.rtTercover)}</td>
                  <td className={tdClass + ' tabular-nums'}>{displayNum(row.pengawalanOnsite)}</td>
                  <td className={tdClass + ' tabular-nums'}>{displayNum(row.pengawalanOnchat)}</td>
                  <td className={tdClass + ' tabular-nums'}>{displayNum(row.pengawalanTidak)}</td>
                  {!readOnly && (
                    <td className={tdClass}>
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
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-amber-50 font-bold text-ink dark:bg-amber-500/10">
                <td className={tdClass} colSpan={2}>TOTAL</td>
                <td className={tdClass + ' tabular-nums'}>{totals.flyer}</td>
                <td className={tdClass + ' tabular-nums'}>{totals.prospekDatabase}</td>
                <td className={tdClass} colSpan={4} />
                <td className={tdClass} colSpan={2} />
                <td className={tdClass + ' tabular-nums'}>{totals.rtTercover}</td>
                <td className={tdClass + ' tabular-nums'}>{totals.pengawalanOnsite}</td>
                <td className={tdClass + ' tabular-nums'}>{totals.pengawalanOnchat}</td>
                <td className={tdClass + ' tabular-nums'}>{totals.pengawalanTidak}</td>
                {!readOnly && <td className={tdClass} />}
              </tr>
            </tfoot>
          </table>
          </div>
        )}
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
                  <label className={labelClass}>Event</label>
                  <input
                    type="text"
                    value={form.eventName}
                    onChange={(e) => setForm({ ...form, eventName: e.target.value })}
                    placeholder="Nama event"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Komunitas</label>
                  <input
                    type="text"
                    value={form.komunitas}
                    onChange={(e) => setForm({ ...form, komunitas: e.target.value })}
                    placeholder="Nama komunitas"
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
