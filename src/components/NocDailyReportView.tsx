'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Download, Loader2, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { formatReportDate, getReportWeekday, toReportDateKey } from '@/lib/report-date'

type NocDailyReport = {
  date: string
  statusMetroPercent: number
  activationPsb: number
  activationLainnya: number
  troubleshootOpen: number
  troubleshootClose: number
  troubleshootPending: number
  troubleshootOverdue: number
  troubleshootBerulang: number
  troubleshootJalurPutus: number
  preventiveOpen: number
  preventiveClose: number
  preventivePending: number
  preventiveOverdue: number
  checkingJumlah: number
  checkingRusak: number
  hapusUser: number
  keterangan: string
}

type ValueKey = Exclude<keyof NocDailyReport, 'date' | 'keterangan'>
type FormState = Record<ValueKey, string> & { date: string; keterangan: string }

const VALUE_FIELDS: { key: ValueKey; label: string; percent?: boolean }[] = [
  { key: 'statusMetroPercent', label: 'Status Metro (%)', percent: true },
  { key: 'activationPsb', label: 'Aktivasi PSB' },
  { key: 'activationLainnya', label: 'Aktivasi Lainnya' },
  { key: 'troubleshootOpen', label: 'Troubleshoot Open' },
  { key: 'troubleshootClose', label: 'Troubleshoot Close' },
  { key: 'troubleshootPending', label: 'Troubleshoot Pending' },
  { key: 'troubleshootOverdue', label: 'Troubleshoot Overdue' },
  { key: 'troubleshootBerulang', label: 'Troubleshoot Berulang' },
  { key: 'troubleshootJalurPutus', label: 'Jumlah TT Jalur Putus' },
  { key: 'preventiveOpen', label: 'Preventive Open' },
  { key: 'preventiveClose', label: 'Preventive Close' },
  { key: 'preventivePending', label: 'Preventive Pending' },
  { key: 'preventiveOverdue', label: 'Preventive Overdue' },
  { key: 'checkingJumlah', label: 'Pengecekan Jumlah' },
  { key: 'checkingRusak', label: 'Pengecekan Rusak' },
  { key: 'hapusUser', label: 'Hapus User' },
]

const TABLE_FIELDS: { key: ValueKey; label: string; percent?: boolean }[] = [
  { key: 'statusMetroPercent', label: 'Status Metro (%)', percent: true },
  { key: 'activationPsb', label: 'PSB' },
  { key: 'activationLainnya', label: 'Lainnya' },
  { key: 'troubleshootOpen', label: 'Open' },
  { key: 'troubleshootClose', label: 'Close' },
  { key: 'troubleshootPending', label: 'Pending' },
  { key: 'troubleshootOverdue', label: 'Overdue' },
  { key: 'troubleshootBerulang', label: 'Berulang' },
  { key: 'troubleshootJalurPutus', label: 'Jumlah TT Jalur Putus' },
  { key: 'preventiveOpen', label: 'Open' },
  { key: 'preventiveClose', label: 'Close' },
  { key: 'preventivePending', label: 'Pending' },
  { key: 'preventiveOverdue', label: 'Overdue' },
  { key: 'checkingJumlah', label: 'Jumlah' },
  { key: 'checkingRusak', label: 'Rusak' },
  { key: 'hapusUser', label: 'Hapus User' },
]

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
const thClass = 'border border-blue-700 bg-blue-600 px-2 py-2 text-center text-xs font-semibold text-white whitespace-nowrap'
const tdClass = 'border border-line px-2 py-2 text-center text-xs text-ink whitespace-nowrap'

function emptyForm(date: string): FormState {
  return {
    date,
    keterangan: '',
    ...Object.fromEntries(VALUE_FIELDS.map(({ key }) => [key, ''])),
  } as FormState
}

function weekday(date: string) {
  return getReportWeekday(date)
}

function displayDate(date: string) {
  return formatReportDate(date)
}

function displayValue(value: number, percent = false) {
  if (percent) return `${Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`
  return value === 0 ? '-' : Number(value).toLocaleString('id-ID')
}

function getMonthLabel(month: string) {
  const [year, monthNum] = month.split('-').map(Number)
  return `${MONTHS[monthNum - 1]} ${year}`
}

export function NocDailyReportView({ readOnly = false }: { readOnly?: boolean }) {
  const [month, setMonth] = useState(currentMonth)
  const [rows, setRows] = useState<NocDailyReport[]>([])
  const [form, setForm] = useState<FormState>(emptyForm(localDate(now)))
  const [editingDate, setEditingDate] = useState<string | null>(null)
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
      const response = await fetch(`/api/noc-daily-reports?month=${month.slice(5)}&year=${month.slice(0, 4)}`, {
        cache: 'no-store',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Gagal memuat laporan NOC.')
      setRows(
        Array.isArray(data)
          ? data.map((row: NocDailyReport) => ({ ...row, date: toReportDateKey(row.date) }))
          : [],
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan NOC.')
    } finally {
      setLoading(false)
    }
  }, [month])

  useEffect(() => {
    void loadRows()
  }, [loadRows])

  const totals = useMemo(() => {
    const result = Object.fromEntries(VALUE_FIELDS.map(({ key }) => [key, 0])) as Record<ValueKey, number>
    for (const row of rows) {
      for (const key of VALUE_FIELDS.map((field) => field.key)) result[key] += Number(row[key] || 0)
    }
    return result
  }, [rows])

  const openCreate = () => {
    setEditingDate(null)
    setForm(emptyForm(month === currentMonth ? localDate(now) : `${month}-01`))
    setError('')
    setNotice('')
    setIsOpen(true)
  }

  const openEdit = (row: NocDailyReport) => {
    const next = emptyForm(row.date)
    next.keterangan = row.keterangan || ''
    for (const { key } of VALUE_FIELDS) next[key] = String(row[key] ?? 0)
    setEditingDate(row.date)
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
      const payload = {
        date: form.date,
        keterangan: form.keterangan,
        ...Object.fromEntries(VALUE_FIELDS.map(({ key }) => [key, Number(form[key] || 0)])),
      }
      const response = await fetch(
        editingDate ? `/api/noc-daily-reports/${editingDate}` : '/api/noc-daily-reports',
        {
          method: editingDate ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      )
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal menyimpan laporan NOC.')
      setIsOpen(false)
      setNotice(editingDate ? 'Laporan berhasil diperbarui.' : 'Laporan berhasil ditambahkan.')
      await loadRows()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan laporan NOC.')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (row: NocDailyReport) => {
    if (!window.confirm(`Hapus laporan tanggal ${displayDate(row.date)}?`)) return
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/noc-daily-reports/${row.date}`, { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal menghapus laporan NOC.')
      setRows((current) => current.filter((item) => item.date !== row.date))
      setNotice('Laporan berhasil dihapus.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus laporan NOC.')
    }
  }

  const exportExcel = async () => {
    if (!rows.length || isExporting) return
    setIsExporting(true)
    setError('')
    try {
      const XLSX = await import('xlsx')
      const exportRows = rows.map((row) => ({
        Hari: weekday(row.date),
        'Tanggal/Bulan/Tahun': displayDate(row.date),
        'Status Metro (%)': row.statusMetroPercent,
        'Aktivasi PSB': row.activationPsb,
        'Aktivasi Lainnya': row.activationLainnya,
        'Troubleshoot Open': row.troubleshootOpen,
        'Troubleshoot Close': row.troubleshootClose,
        'Troubleshoot Pending': row.troubleshootPending,
        'Troubleshoot Overdue': row.troubleshootOverdue,
        'Troubleshoot Berulang': row.troubleshootBerulang,
        'Jumlah TT Jalur Putus': row.troubleshootJalurPutus,
        'Preventive Open': row.preventiveOpen,
        'Preventive Close': row.preventiveClose,
        'Preventive Pending': row.preventivePending,
        'Preventive Overdue': row.preventiveOverdue,
        'Pengecekan Jumlah': row.checkingJumlah,
        'Pengecekan Rusak': row.checkingRusak,
        'Hapus User': row.hapusUser,
        Keterangan: row.keterangan,
      }))
      exportRows.push({
        Hari: 'TOTAL',
        'Tanggal/Bulan/Tahun': '',
        'Status Metro (%)': Number((totals.statusMetroPercent / rows.length).toFixed(2)),
        'Aktivasi PSB': totals.activationPsb,
        'Aktivasi Lainnya': totals.activationLainnya,
        'Troubleshoot Open': totals.troubleshootOpen,
        'Troubleshoot Close': totals.troubleshootClose,
        'Troubleshoot Pending': totals.troubleshootPending,
        'Troubleshoot Overdue': totals.troubleshootOverdue,
        'Troubleshoot Berulang': totals.troubleshootBerulang,
        'Jumlah TT Jalur Putus': totals.troubleshootJalurPutus,
        'Preventive Open': totals.preventiveOpen,
        'Preventive Close': totals.preventiveClose,
        'Preventive Pending': totals.preventivePending,
        'Preventive Overdue': totals.preventiveOverdue,
        'Pengecekan Jumlah': totals.checkingJumlah,
        'Pengecekan Rusak': totals.checkingRusak,
        'Hapus User': totals.hapusUser,
        Keterangan: '',
      })
      const worksheet = XLSX.utils.json_to_sheet(exportRows)
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Monitoring NOC')
      XLSX.writeFile(workbook, `Laporan-NOC-Harian-${month}.xlsx`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor laporan NOC.')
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
      const response = await fetch('/api/noc-daily-reports/import', { method: 'POST', body: formData })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal mengimpor laporan NOC.')

      await loadRows()
      setNotice(result.message || 'Import laporan selesai.')
      if (Array.isArray(result.errors) && result.errors.length) {
        setError(result.errors.join(' '))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor laporan NOC.')
    } finally {
      setIsImporting(false)
      event.target.value = ''
    }
  }

  const averageMetro = rows.length ? totals.statusMetroPercent / rows.length : 0
  const columnCount = 19 + (readOnly ? 0 : 1)
  const fieldInput = (key: ValueKey) => VALUE_FIELDS.find((field) => field.key === key)!

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">Monitoring Harian NOC &amp; Troubleshoots</h1>
          <p className="mt-1 text-sm text-ink-muted">Rekap aktivasi, tiket troubleshoot dan preventive, pengecekan, serta hapus user.</p>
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
                aria-label="Pilih file Excel laporan NOC"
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
          <table className="min-w-[1750px] border-collapse text-sm">
            <thead>
              <tr>
                <th colSpan={columnCount} className="border border-blue-900 bg-blue-900 px-3 py-1 text-center text-base font-bold uppercase tracking-wide text-white">
                  Monitoring Harian NOC &amp; Troubleshoots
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
                <th rowSpan={2} className={thClass}>Status Metro (%)</th>
                <th colSpan={2} className={thClass}>Aktivasi</th>
                <th colSpan={6} className={thClass}>Ticket Troubleshoots</th>
                <th colSpan={4} className={thClass}>Ticket Preventive</th>
                <th colSpan={2} className={thClass}>Pengecekan</th>
                <th rowSpan={2} className={thClass}>Hapus User</th>
                <th rowSpan={2} className={thClass}>Keterangan</th>
                {!readOnly && <th rowSpan={2} className={thClass}>Aksi</th>}
              </tr>
              <tr>
                {TABLE_FIELDS.slice(1, -1).map(({ key, label }) => (
                  <th key={key} className={thClass}>{label}</th>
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
                <tr key={row.date} className="text-ink hover:bg-blue-50/60 dark:hover:bg-blue-950/20">
                  <td className={tdClass}>{weekday(row.date)}</td>
                  <td className={tdClass}>{displayDate(row.date)}</td>
                  {TABLE_FIELDS.map(({ key, percent }) => (
                    <td key={key} className={tdClass}>{displayValue(Number(row[key] || 0), percent)}</td>
                  ))}
                  <td className="max-w-80 whitespace-normal border border-line px-3 py-2 text-left text-xs text-ink">{row.keterangan || '-'}</td>
                  {!readOnly && (
                    <td className="border border-line px-2 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" onClick={() => openEdit(row)} aria-label={`Ubah laporan ${displayDate(row.date)}`} className="rounded-md p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"><Pencil className="h-4 w-4" /></button>
                        <button type="button" onClick={() => void remove(row)} aria-label={`Hapus laporan ${displayDate(row.date)}`} className="rounded-md p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {!loading && rows.length > 0 && (
                <tr className="bg-yellow-300 font-bold text-slate-900">
                  <td colSpan={2} className="border border-yellow-500 px-3 py-2 text-left">TOTAL</td>
                  {TABLE_FIELDS.map(({ key, percent }) => (
                    <td key={key} className="border border-yellow-500 px-2 py-2 text-center tabular-nums">
                      {displayValue(percent ? averageMetro : totals[key], percent)}
                    </td>
                  ))}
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
          <section role="dialog" aria-modal="true" aria-labelledby="noc-report-form-title" className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-surface p-4 shadow-2xl sm:max-w-4xl sm:rounded-2xl sm:p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 id="noc-report-form-title" className="text-lg font-bold text-ink">{editingDate ? 'Ubah Laporan Harian NOC' : 'Tambah Laporan Harian NOC'}</h2>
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
                <h3 className="mb-3 text-sm font-bold text-ink">Status Metro &amp; Aktivasi</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {[fieldInput('statusMetroPercent'), fieldInput('activationPsb'), fieldInput('activationLainnya')].map(({ key, label, percent }) => (
                    <label key={key} className="text-sm font-medium text-ink">
                      {label}
                      <input type="number" min="0" max={percent ? 100 : 1000000} step={percent ? '0.01' : '1'} required value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-sm font-bold text-ink">Ticket Troubleshoots</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {VALUE_FIELDS.filter(({ key }) => key.startsWith('troubleshoot')).map(({ key, label }) => (
                    <label key={key} className="text-sm font-medium text-ink">
                      {label.replace('Troubleshoot ', '').replace('Jumlah TT ', '')}
                      <input type="number" min="0" max="1000000" step="1" value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-sm font-bold text-ink">Ticket Preventive</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {VALUE_FIELDS.filter(({ key }) => key.startsWith('preventive')).map(({ key, label }) => (
                    <label key={key} className="text-sm font-medium text-ink">
                      {label.replace('Preventive ', '')}
                      <input type="number" min="0" max="1000000" step="1" value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-sm font-bold text-ink">Pengecekan &amp; Hapus User</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {VALUE_FIELDS.filter(({ key }) => key.startsWith('checking') || key === 'hapusUser').map(({ key, label }) => (
                    <label key={key} className="text-sm font-medium text-ink">
                      {label.replace('Pengecekan ', '')}
                      <input type="number" min="0" max="1000000" step="1" value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} className={`${inputClass} mt-1`} />
                    </label>
                  ))}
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
