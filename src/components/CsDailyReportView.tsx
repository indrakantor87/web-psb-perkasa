'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Download, Loader2, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { formatReportDate, getReportWeekday, toReportDateKey } from '@/lib/report-date'

const numericFields = [
  { key: 'totalChat', label: 'Total Chat', percent: false },
  { key: 'totalCalls', label: 'Total Panggilan', percent: false },
  { key: 'paymentLink', label: 'Link Pembayaran', percent: false },
  { key: 'productInquiry', label: 'Tanya Produk / Pemasangan', percent: false },
  { key: 'passwordChange', label: 'Ganti Password', percent: false },
  { key: 'issue', label: 'Kendala', percent: false },
  { key: 'dataChange', label: 'Rubah Data', percent: false },
  { key: 'dismantleOpen', label: 'Dismantle Open', percent: false },
  { key: 'dismantleClose', label: 'Dismantle Close', percent: false },
  { key: 'psbOpen', label: 'PSB Open', percent: false },
  { key: 'psbClose', label: 'PSB Close', percent: false },
  { key: 'telegramPsbPercent', label: 'Data Telegram PSB (%)', percent: true },
  { key: 'operationalFormPercent', label: 'Form Operasional (%)', percent: true },
] as const

type NumericField = (typeof numericFields)[number]['key']
type CsDailyReport = {
  date: string
  notes: string
} & Record<NumericField, number>
type FormState = Record<NumericField, string> & { date: string; notes: string }

const now = new Date()
const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'

function emptyForm(date: string): FormState {
  return {
    date,
    notes: '',
    totalChat: '',
    totalCalls: '',
    paymentLink: '',
    productInquiry: '',
    passwordChange: '',
    issue: '',
    dataChange: '',
    dismantleOpen: '',
    dismantleClose: '',
    psbOpen: '',
    psbClose: '',
    telegramPsbPercent: '',
    operationalFormPercent: '',
  }
}

function weekday(date: string) {
  return getReportWeekday(date)
}

function displayDate(date: string) {
  return formatReportDate(date)
}

export function CsDailyReportView({ readOnly = false }: { readOnly?: boolean }) {
  const [month, setMonth] = useState(currentMonth)
  const [rows, setRows] = useState<CsDailyReport[]>([])
  const [form, setForm] = useState<FormState>(emptyForm(localDate(now)))
  const [editingDate, setEditingDate] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)

  const loadRows = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/cs-reports?month=${month.slice(5)}&year=${month.slice(0, 4)}`, {
        cache: 'no-store',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Gagal memuat laporan.')
      setRows(
        Array.isArray(data)
          ? data.map((row: CsDailyReport) => ({ ...row, date: toReportDateKey(row.date) }))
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
    const result: Record<NumericField, number> = Object.fromEntries(
      numericFields.map(({ key }) => [key, 0]),
    ) as Record<NumericField, number>
    for (const row of rows) {
      for (const { key } of numericFields) result[key] += Number(row[key] || 0)
    }
    return result
  }, [rows])

  const openCreate = () => {
    setEditingDate(null)
    setForm(emptyForm(`${month}-01`))
    setError('')
    setNotice('')
    setIsOpen(true)
  }

  const openEdit = (row: CsDailyReport) => {
    const next = emptyForm(row.date)
    next.notes = row.notes || ''
    for (const { key } of numericFields) next[key] = String(row[key] ?? 0)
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
    try {
      const payload = Object.fromEntries(
        Object.entries(form).map(([key, value]) => [key, key === 'date' || key === 'notes' ? value : Number(value || 0)]),
      )
      const response = await fetch(editingDate ? `/api/cs-reports/${editingDate}` : '/api/cs-reports', {
        method: editingDate ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal menyimpan laporan.')
      setIsOpen(false)
      setNotice('Laporan berhasil disimpan.')
      await loadRows()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan laporan.')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (row: CsDailyReport) => {
    if (!window.confirm(`Hapus laporan tanggal ${displayDate(row.date)}?`)) return
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/cs-reports/${row.date}`, { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal menghapus laporan.')
      setRows((current) => current.filter((item) => item.date !== row.date))
      setNotice('Laporan berhasil dihapus.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus laporan.')
    }
  }

  const exportExcel = async () => {
    if (!rows.length) return
    const XLSX = await import('xlsx')
    const data = rows.map((row) => ({
      Hari: weekday(row.date),
      Tanggal: displayDate(row.date),
      'Total Chat': row.totalChat,
      'Total Panggilan': row.totalCalls,
      'Link Pembayaran': row.paymentLink,
      'Tanya Produk / Pemasangan': row.productInquiry,
      'Ganti Password': row.passwordChange,
      Kendala: row.issue,
      'Rubah Data': row.dataChange,
      'Dismantle Open': row.dismantleOpen,
      'Dismantle Close': row.dismantleClose,
      'PSB Open': row.psbOpen,
      'PSB Close': row.psbClose,
      'Data Telegram PSB (%)': row.telegramPsbPercent,
      'Form Operasional (%)': row.operationalFormPercent,
      Keterangan: row.notes,
    }))
    const sheet = XLSX.utils.json_to_sheet(data)
    const book = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book, sheet, 'Monitoring CS')
    XLSX.writeFile(book, `Laporan-CS-${month}.xlsx`)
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
      const response = await fetch('/api/cs-reports/import', { method: 'POST', body: formData })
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

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-blue-600 dark:text-blue-400">
            <CalendarDays className="h-4 w-4" />
            Customer Service
          </div>
          <h1 className="mt-1 text-2xl font-bold text-ink">Laporan Monitoring Harian</h1>
          <p className="mt-1 text-sm text-ink-muted">Monitoring operasional CS & Admin CS per hari.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            aria-label="Pilih file Excel laporan CS"
            onChange={importExcel}
          />
          <label className="sr-only" htmlFor="cs-report-month">Pilih bulan</label>
          <input
            id="cs-report-month"
            aria-label="Pilih bulan laporan"
            className={inputClass}
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value || currentMonth)}
          />
          <button
            type="button"
            onClick={() => void exportExcel()}
            disabled={!rows.length}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Export
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              disabled={isImporting}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink disabled:opacity-50"
            >
              {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {isImporting ? 'Mengimpor...' : 'Import Excel'}
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" /> Tambah Laporan
            </button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</p>}

      <Card className="overflow-hidden">
        <div className="hidden overflow-x-auto md:block">
          <table className="min-w-[1500px] border-collapse text-left text-xs">
            <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <tr>
                <th rowSpan={2} className="sticky left-0 z-20 border border-line bg-slate-100 px-3 py-3 dark:bg-slate-800">Hari</th>
                <th rowSpan={2} className="sticky left-24 z-20 border border-line bg-slate-100 px-3 py-3 dark:bg-slate-800">Tanggal</th>
                <th colSpan={2} className="border border-line px-3 py-2 text-center">Komunikasi</th>
                <th colSpan={5} className="border border-line px-3 py-2 text-center">Kategori Chat</th>
                <th colSpan={2} className="border border-line px-3 py-2 text-center">Ticket Dismantle</th>
                <th colSpan={2} className="border border-line px-3 py-2 text-center">Ticket PSB</th>
                <th colSpan={2} className="border border-line px-3 py-2 text-center">Kepatuhan Data</th>
                <th rowSpan={2} className="border border-line px-3 py-3">Keterangan</th>
                {!readOnly && <th rowSpan={2} className="sticky right-0 z-20 border border-line bg-slate-100 px-3 py-3 dark:bg-slate-800">Aksi</th>}
              </tr>
              <tr>
                {numericFields.map(({ key, label }) => (
                  <th key={key} className="min-w-24 border border-line px-3 py-2 text-center font-medium">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={readOnly ? 16 : 17} className="px-4 py-12 text-center text-ink-muted"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Memuat laporan...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={readOnly ? 16 : 17} className="px-4 py-12 text-center text-ink-muted">Belum ada laporan untuk bulan ini.</td></tr>
              ) : rows.map((row) => (
                <tr key={row.date} className="text-ink hover:bg-blue-50/60 dark:hover:bg-blue-950/20">
                  <td className="sticky left-0 z-10 border border-line bg-surface px-3 py-2 font-medium">{weekday(row.date)}</td>
                  <td className="sticky left-24 z-10 border border-line bg-surface px-3 py-2 tabular-nums">{displayDate(row.date)}</td>
                  {numericFields.map(({ key, percent }) => (
                    <td key={key} className="border border-line px-3 py-2 text-center tabular-nums">
                      {Number(row[key] ?? 0).toLocaleString('id-ID')}{percent ? '%' : ''}
                    </td>
                  ))}
                  <td className="max-w-64 border border-line px-3 py-2">{row.notes || '-'}</td>
                  {!readOnly && (
                    <td className="sticky right-0 z-10 border border-line bg-surface px-2 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" onClick={() => openEdit(row)} aria-label={`Ubah laporan ${displayDate(row.date)}`} className="rounded-md p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"><Pencil className="h-4 w-4" /></button>
                        <button type="button" onClick={() => void remove(row)} aria-label={`Hapus laporan ${displayDate(row.date)}`} className="rounded-md p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {!loading && rows.length > 0 && (
                <tr className="bg-slate-50 font-semibold text-ink dark:bg-slate-800/70">
                  <td colSpan={2} className="sticky left-0 z-10 border border-line bg-slate-50 px-3 py-2 dark:bg-slate-800">Total bulan ini</td>
                  {numericFields.map(({ key, percent }) => (
                    <td key={key} className="border border-line px-3 py-2 text-center tabular-nums">
                      {percent ? `${(totals[key] / rows.length).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%` : totals[key].toLocaleString('id-ID')}
                    </td>
                  ))}
                  <td colSpan={readOnly ? 1 : 2} className="border border-line px-3 py-2 text-ink-muted">Persentase menampilkan rata-rata harian.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 p-3 md:hidden">
          {loading ? (
            <div className="px-4 py-8 text-center text-ink-muted"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Memuat laporan...</div>
          ) : rows.length === 0 ? (
            <div className="px-4 py-8 text-center text-ink-muted">Belum ada laporan untuk bulan ini.</div>
          ) : rows.map((row) => (
            <div key={row.date} className="rounded-lg border border-line p-3">
              <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
                <span className="text-sm font-semibold text-ink">{weekday(row.date)}</span>
                <span className="text-xs tabular-nums text-ink-muted">{displayDate(row.date)}</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                {numericFields.map(({ key, label, percent }) => (
                  <div key={key}>
                    <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">{label}</span>
                    <span className="tabular-nums text-ink">{Number(row[key] ?? 0).toLocaleString('id-ID')}{percent ? '%' : ''}</span>
                  </div>
                ))}
                <div className="col-span-2">
                  <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">Keterangan</span>
                  <span className="text-ink">{row.notes || '-'}</span>
                </div>
              </div>
              {!readOnly && (
                <div className="mt-3 flex items-center justify-end gap-1 border-t border-line pt-2">
                  <button type="button" onClick={() => openEdit(row)} aria-label={`Ubah laporan ${displayDate(row.date)}`} className="rounded-md p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"><Pencil className="h-4 w-4" /></button>
                  <button type="button" onClick={() => void remove(row)} aria-label={`Hapus laporan ${displayDate(row.date)}`} className="rounded-md p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"><Trash2 className="h-4 w-4" /></button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setIsOpen(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="cs-report-form-title" className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-surface p-4 shadow-2xl sm:max-w-3xl sm:rounded-2xl sm:p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 id="cs-report-form-title" className="text-lg font-bold text-ink">{editingDate ? 'Ubah Laporan Harian' : 'Tambah Laporan Harian'}</h2>
                <p className="mt-1 text-sm text-ink-muted">Satu laporan dapat dicatat untuk setiap tanggal.</p>
              </div>
              <button type="button" onClick={() => setIsOpen(false)} disabled={saving} aria-label="Tutup form" className="rounded-lg p-2 text-ink-muted hover:bg-surface-muted"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={save} className="space-y-5">
              <label className="block text-sm font-medium text-ink">
                Tanggal
                <input className={`${inputClass} mt-1`} type="date" required value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
              </label>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {numericFields.map(({ key, label, percent }) => (
                  <label key={key} className="block text-sm font-medium text-ink">
                    {label}
                    <input
                      className={`${inputClass} mt-1`}
                      type="number"
                      min="0"
                      max={percent ? 100 : 1000000}
                      step={percent ? '0.1' : '1'}
                      required
                      value={form[key]}
                      onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                    />
                  </label>
                ))}
              </div>
              <label className="block text-sm font-medium text-ink">
                Keterangan
                <textarea className={`${inputClass} mt-1 min-h-20 resize-y`} maxLength={2000} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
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
