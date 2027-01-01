'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  Download,
  Loader2,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react'
import { clsx } from 'clsx'

type BudgetMonth = { month: number; amount: number }

type BudgetItemRow = {
  id: number
  year: number
  division: string
  program: string
  volume: string | null
  sortOrder: number
  months: BudgetMonth[]
  total: number
  actualVolume: string | null
  actualMonths: BudgetMonth[]
  actualTotal: number
}

type BudgetForm = {
  id: number | null
  program: string
  volume: string
  months: BudgetMonth[]
}

type BudgetActualForm = {
  program: string
  actualVolume: string
  months: BudgetMonth[]
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

const formatNumber = (value: number) => new Intl.NumberFormat('id-ID').format(Number(value) || 0)
const formatRupiah = (value: number) => `Rp ${formatNumber(value)}`

function emptyMonths(): BudgetMonth[] {
  return Array.from({ length: 12 }, (_, index) => ({ month: index + 1, amount: 0 }))
}

function blankForm(): BudgetForm {
  return { id: null, program: '', volume: '', months: emptyMonths() }
}

function toForm(row: BudgetItemRow): BudgetForm {
  return {
    id: row.id,
    program: row.program,
    volume: row.volume ?? '',
    months: emptyMonths().map((entry) => {
      const found = row.months.find((item) => item.month === entry.month)
      return { month: entry.month, amount: found ? found.amount : 0 }
    }),
  }
}

function toActualForm(row: BudgetItemRow): BudgetActualForm {
  return {
    program: row.program,
    actualVolume: row.actualVolume ?? '',
    months: emptyMonths().map((entry) => {
      const found = row.actualMonths.find((item) => item.month === entry.month)
      return { month: entry.month, amount: found ? found.amount : 0 }
    }),
  }
}

/**
 * Rincian anggaran per sub-divisi (program/kegiatan + nominal Jan–Des).
 * Anggaran tahunan & bulanan sub-divisi diturunkan otomatis dari total rincian ini.
 */
export function AnnualPlanBudgetPanel({
  year,
  division,
  divisionLabel,
  canMutate,
  onChanged,
  onItemsCountChange,
  onYearChange,
}: {
  year: number
  division: string
  divisionLabel: string
  canMutate: boolean
  onChanged?: () => void
  onItemsCountChange?: (count: number) => void
  onYearChange?: (year: number) => void
}) {
  const [items, setItems] = useState<BudgetItemRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')
  const [form, setForm] = useState<BudgetForm | null>(null)
  const [actualForm, setActualForm] = useState<BudgetActualForm | null>(null)
  const [isSavingActual, setIsSavingActual] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const countCallbackRef = useRef(onItemsCountChange)
  countCallbackRef.current = onItemsCountChange

  const load = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const res = await fetch(
        `/api/annual-plan/budget-items?year=${year}&division=${division}`,
        { cache: 'no-store' }
      )
      if (!res.ok) throw new Error('Gagal memuat rincian anggaran.')
      const data = (await res.json()) as { items?: BudgetItemRow[] }
      const nextItems = Array.isArray(data.items) ? data.items : []
      setItems(nextItems)
      countCallbackRef.current?.(nextItems.length)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat rincian anggaran.')
      setItems([])
      countCallbackRef.current?.(0)
    } finally {
      setIsLoading(false)
    }
  }, [year, division])

  useEffect(() => {
    void load()
  }, [load])

  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    if (!keyword) return items
    return items.filter((item) => item.program.toLowerCase().includes(keyword))
  }, [items, search])

  const grandTotal = items.reduce((sum, item) => sum + item.total, 0)
  const grandActual = items.reduce((sum, item) => sum + (item.actualTotal || 0), 0)
  const monthTotals = useMemo(
    () =>
      Array.from({ length: 12 }, (_, index) => ({
        month: index + 1,
        amount: items.reduce((sum, item) => {
          const found = item.months.find((entry) => entry.month === index + 1)
          return sum + (found ? found.amount : 0)
        }, 0),
      })),
    [items]
  )

  const updateFormMonth = (month: number, value: string) => {
    const amount = Math.max(0, Math.trunc(Number(value) || 0))
    setForm((prev) =>
      prev ? { ...prev, months: prev.months.map((item) => (item.month === month ? { ...item, amount } : item)) } : prev
    )
  }

  const handleSave = async () => {
    if (isSaving || !canMutate || !form) return
    if (!form.program.trim()) {
      setError('Nama program/kegiatan wajib diisi.')
      return
    }
    setIsSaving(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/annual-plan/budget-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: form.id,
          year,
          division,
          program: form.program.trim(),
          volume: form.volume.trim() || null,
          months: form.months,
        }),
      })
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(payload?.error || 'Gagal menyimpan rincian anggaran.')
      }
      setForm(null)
      setMessage('Rincian anggaran berhasil disimpan.')
      await load()
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan rincian anggaran.')
    } finally {
      setIsSaving(false)
    }
  }

  const updateActualMonth = (month: number, value: string) => {
    const amount = Math.max(0, Math.trunc(Number(value) || 0))
    setActualForm((prev) =>
      prev ? { ...prev, months: prev.months.map((item) => (item.month === month ? { ...item, amount } : item)) } : prev
    )
  }

  const handleSaveActual = async () => {
    if (isSavingActual || !canMutate || !actualForm) return
    setIsSavingActual(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/annual-plan/budget-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year,
          division,
          program: actualForm.program,
          actualVolume: actualForm.actualVolume.trim() || null,
          actualMonths: actualForm.months,
        }),
      })
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(payload?.error || 'Gagal menyimpan realisasi anggaran.')
      }
      setActualForm(null)
      setMessage(`Realisasi anggaran "${actualForm.program}" berhasil disimpan.`)
      await load()
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan realisasi anggaran.')
    } finally {
      setIsSavingActual(false)
    }
  }

  const handleDelete = async (row: BudgetItemRow) => {
    if (!canMutate) return
    if (!window.confirm(`Hapus rincian "${row.program}"?`)) return
    setError('')
    setMessage('')
    try {
      const res = await fetch(
        `/api/annual-plan/budget-items?year=${year}&division=${division}&id=${row.id}`,
        { method: 'DELETE' }
      )
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(payload?.error || 'Gagal menghapus rincian anggaran.')
      }
      setMessage('Rincian anggaran berhasil dihapus.')
      await load()
      onChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus rincian anggaran.')
    }
  }

  const handleDownloadTemplate = async () => {
    setIsExporting(true)
    setError('')
    try {
      const XLSX = await import('xlsx')
      const header = [
        'No',
        'Sub-Divisi',
        'Program / Kegiatan',
        'QTT / Volume',
        ...MONTH_LABELS.map((label) => `${label} ${year}`),
        `Total Anggaran ${year} (Rp)`,
      ]
      const sheetData: unknown[][] = [
        [`FORMAT ANGGARAN RENCANA TAHUNAN ${year}`],
        [],
        ['RINCIAN ITEM ANGGARAN PER SUB-DIVISI'],
        header,
      ]
      const sheet = XLSX.utils.aoa_to_sheet(sheetData)
      sheet['!cols'] = [
        { wch: 5 },
        { wch: 24 },
        { wch: 42 },
        { wch: 18 },
        ...MONTH_LABELS.map(() => ({ wch: 11 })),
        { wch: 22 },
      ]

      const guide: unknown[][] = [
        [`PETUNJUK PENGISIAN TEMPLATE ANGGARAN ${year}`],
        [],
        ['1. Isi kolom "Sub-Divisi" dengan salah satu dari: Penjualan | CS | NOC | Digital Creator.'],
        ['    Nama seperti "Penjualan - Pemasaran", "Customer Service (CS)", "NOC & Troubleshoots" juga dikenali.'],
        ['2. Isi "Program / Kegiatan" (wajib) dan "QTT / Volume" (opsional).'],
        ['3. Isi nominal rencana pada kolom bulan Jan–Des.'],
        ['4. Kolom "Total Anggaran" boleh dikosongkan — dihitung otomatis oleh web.'],
        ['5. Simpan berkas, lalu impor lewat panel "Rincian Anggaran" pada web.'],
        [],
        ['Contoh baris:'],
        ['No=1 | Sub-Divisi=Penjualan | Program / Kegiatan=Promo Pemasangan Baru | QTT / Volume=200 unit | Jan=5000000 | Feb=5000000 | ... | Total=(kosongkan)'],
        [],
        ['Catatan: satu berkas boleh memuat semua sub-divisi sekaligus.'],
        ['Berkas juga boleh memuat kolom realisasi (mis. "Realisasi Jan", "Realisasi Feb", ...).'],
      ]
      const guideSheet = XLSX.utils.aoa_to_sheet(guide)
      guideSheet['!cols'] = [{ wch: 120 }]

      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, sheet, 'Anggaran')
      XLSX.utils.book_append_sheet(workbook, guideSheet, 'PETUNJUK')
      XLSX.writeFile(workbook, `Template_Anggaran_${year}.xlsx`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat template.')
    } finally {
      setIsExporting(false)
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
      const res = await fetch('/api/annual-plan/budget-import', { method: 'POST', body })
      const payload = (await res.json().catch(() => null)) as
        | { ok?: number; fail?: number; skipped?: number; total?: number; year?: number; detectedYear?: number | null; error?: string }
        | null
      if (!res.ok) throw new Error(payload?.error || 'Gagal mengimpor rincian anggaran.')
      const usedYear = typeof payload?.year === 'number' ? payload.year : year
      const autoNote = usedYear !== year ? ' (tahun disesuaikan otomatis mengikuti berkas)' : ''
      setMessage(
        `Impor selesai ke tahun ${usedYear}${autoNote}: ${payload?.ok ?? 0} item tersimpan${
          payload?.fail ? `, ${payload.fail} gagal` : ''
        }${payload?.skipped ? `, ${payload.skipped} dilewati` : ''}.`
      )
      if (usedYear !== year) {
        onYearChange?.(usedYear)
      } else {
        await load()
        onChanged?.()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor rincian anggaran.')
    } finally {
      setIsImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-ink">Rincian Anggaran {divisionLabel}</h3>
          <p className="mt-1 text-sm text-ink-muted">
            Susun anggaran per program/kegiatan beserta nominal per bulan. Total rincian otomatis menjadi anggaran
            tahunan &amp; bulanan {divisionLabel}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadTemplate()}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-50"
            title="Unduh template Excel sesuai format referensi"
          >
            {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {isExporting ? 'Menyiapkan...' : 'Template'}
          </button>
          {canMutate && (
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-2 text-xs">
              <span className="text-ink-muted">Mode impor</span>
              <select
                value={importMode}
                onChange={(event) => setImportMode(event.target.value === 'replace' ? 'replace' : 'merge')}
                className="bg-transparent font-semibold text-ink outline-none"
              >
                <option value="merge">Gabung</option>
                <option value="replace">Ganti semua</option>
              </select>
            </label>
          )}
          {canMutate && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-50"
              >
                {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {isImporting ? 'Mengimpor...' : 'Impor Excel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setError('')
                  setMessage('')
                  setForm(blankForm())
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white transition-colors hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                Tambah Rincian
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari program/kegiatan..."
            className="w-full rounded-lg border border-line bg-surface py-2 pl-8 pr-3 text-sm text-ink outline-none focus:border-brand"
          />
        </div>
        <div className="text-sm text-ink-muted">
          Total anggaran {year}: <span className="font-semibold text-ink">{formatRupiah(grandTotal)}</span>
          {' · '}
          Realisasi: <span className="font-semibold text-ink">{formatRupiah(grandActual)}</span>
        </div>
      </div>

      {(error || message) && (
        <div className="mt-3 space-y-2">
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
        </div>
      )}

      <div className="mt-3">
        {isLoading ? (
          <div className="inline-flex items-center gap-2 py-6 text-sm text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat rincian anggaran...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line bg-surface-muted/40 px-4 py-8 text-center text-sm text-ink-muted">
            Belum ada rincian anggaran untuk {divisionLabel} tahun {year}.
            {canMutate && ' Tambahkan rincian manual atau impor dari file Excel.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                  <th className="px-2 py-2 font-semibold">#</th>
                  <th className="px-3 py-2 font-semibold">Program / Kegiatan</th>
                  <th className="px-3 py-2 font-semibold">QTT / Volume</th>
                  {MONTH_LABELS.map((label) => (
                    <th key={label} className="px-2 py-2 text-right font-semibold">
                      {label}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right font-semibold">Total</th>
                  <th className="px-3 py-2 text-right font-semibold">Realisasi</th>
                  {canMutate && <th className="px-3 py-2 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((row, index) => (
                  <tr key={row.id} className="border-b border-line last:border-0 hover:bg-surface-muted/60">
                    <td className="px-2 py-2 text-ink-muted">{index + 1}</td>
                    <td className="px-3 py-2 font-medium text-ink">{row.program}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.volume || '-'}</td>
                    {MONTH_LABELS.map((_, monthIndex) => {
                      const found = row.months.find((entry) => entry.month === monthIndex + 1)
                      return (
                        <td key={monthIndex} className="px-2 py-2 text-right text-ink">
                          {found && found.amount > 0 ? formatNumber(found.amount) : '-'}
                        </td>
                      )
                    })}
                    <td className="px-3 py-2 text-right font-semibold text-ink">{formatRupiah(row.total)}</td>
                    <td className="px-3 py-2 text-right text-ink">
                      {row.actualTotal > 0 ? (
                        <div>
                          <div className="font-semibold">{formatRupiah(row.actualTotal)}</div>
                          {row.actualVolume ? (
                            <div className="text-[11px] font-normal text-ink-muted">{row.actualVolume}</div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-ink-muted">-</span>
                      )}
                    </td>
                    {canMutate && (
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setError('')
                              setMessage('')
                              setActualForm(toActualForm(row))
                            }}
                            className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-surface hover:text-ink"
                            aria-label={`Isi realisasi ${row.program}`}
                            title="Isi/Edit Realisasi"
                          >
                            <Wallet className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setError('')
                              setMessage('')
                              setForm(toForm(row))
                            }}
                            className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-surface hover:text-ink"
                            aria-label={`Ubah ${row.program}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(row)}
                            className="rounded-md p-1.5 text-rose-600 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            aria-label={`Hapus ${row.program}`}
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
                <tr className="border-t border-line bg-surface-muted/40 text-sm font-semibold text-ink">
                  <td className="px-2 py-2" />
                  <td className="px-3 py-2" colSpan={2}>
                    Total
                  </td>
                  {monthTotals.map((entry) => (
                    <td key={entry.month} className="px-2 py-2 text-right">
                      {entry.amount > 0 ? formatNumber(entry.amount) : '-'}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right">{formatRupiah(grandTotal)}</td>
                  <td className="px-3 py-2 text-right">{grandActual > 0 ? formatRupiah(grandActual) : '-'}</td>
                  {canMutate && <td className="px-3 py-2" />}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {form && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8">
          <div className="w-full max-w-3xl rounded-xl border border-line bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h3 className="text-base font-semibold text-ink">
                {form.id ? 'Ubah Rincian Anggaran' : 'Tambah Rincian Anggaran'}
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
                  <span className="text-xs font-medium text-ink-muted">Program / Kegiatan *</span>
                  <input
                    type="text"
                    value={form.program}
                    onChange={(event) => setForm({ ...form, program: event.target.value })}
                    placeholder="mis. Pembangunan Jaringan Baru"
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-ink-muted">QTT / Volume</span>
                  <input
                    type="text"
                    value={form.volume}
                    onChange={(event) => setForm({ ...form, volume: event.target.value })}
                    placeholder="mis. 200 unit / 12 bulan"
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
              </div>

              <div>
                <span className="text-xs font-medium text-ink-muted">Anggaran per Bulan (Rp)</span>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {form.months.map((item) => (
                    <label key={item.month} className="block">
                      <span className="text-[11px] font-medium text-ink-muted">{MONTH_LABELS[item.month - 1]}</span>
                      <input
                        type="number"
                        min={0}
                        value={item.amount}
                        onChange={(event) => updateFormMonth(item.month, event.target.value)}
                        className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-ink outline-none focus:border-brand"
                      />
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-muted">
                  Total rincian ini:{' '}
                  <span className="font-semibold text-ink">
                    {formatRupiah(form.months.reduce((sum, item) => sum + item.amount, 0))}
                  </span>
                </p>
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

      {actualForm && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8">
          <div className="w-full max-w-3xl rounded-xl border border-line bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h3 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
                  <Wallet className="h-4 w-4" />
                  Realisasi Anggaran
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">{actualForm.program}</p>
              </div>
              <button
                type="button"
                onClick={() => setActualForm(null)}
                className="rounded-md p-1 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 px-4 py-4">
              <label className="block">
                <span className="text-xs font-medium text-ink-muted">QTT / Volume Realisasi</span>
                <input
                  type="text"
                  value={actualForm.actualVolume}
                  onChange={(event) => setActualForm({ ...actualForm, actualVolume: event.target.value })}
                  placeholder="mis. 150 unit / 10 bulan"
                  className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                />
              </label>

              <div>
                <span className="text-xs font-medium text-ink-muted">Realisasi Anggaran per Bulan (Rp)</span>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {actualForm.months.map((item) => (
                    <label key={item.month} className="block">
                      <span className="text-[11px] font-medium text-ink-muted">{MONTH_LABELS[item.month - 1]}</span>
                      <input
                        type="number"
                        min={0}
                        value={item.amount}
                        onChange={(event) => updateActualMonth(item.month, event.target.value)}
                        className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-ink outline-none focus:border-brand"
                      />
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-muted">
                  Total realisasi ini:{' '}
                  <span className="font-semibold text-ink">
                    {formatRupiah(actualForm.months.reduce((sum, item) => sum + item.amount, 0))}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
              <button
                type="button"
                onClick={() => setActualForm(null)}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSaveActual()}
                disabled={isSavingActual}
                className={clsx(
                  'inline-flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white transition-colors hover:opacity-90',
                  isSavingActual && 'opacity-50'
                )}
              >
                {isSavingActual ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isSavingActual ? 'Menyimpan...' : 'Simpan Realisasi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
