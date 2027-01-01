'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  Download,
  Loader2,
  Megaphone,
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

type BillboardRow = {
  id: number
  year: number
  no: number
  kode: string | null
  kecamatan: string | null
  desa: string | null
  lokasi: string | null
  jenisMedia: string | null
  tujuan: string | null
  jadwalPasang: string | null
  durasi: string | null
  statusPerijinan: string | null
  estimasiBiaya: number
  statusPemasangan: string | null
  catatan: string | null
}

type BillboardForm = {
  id: number | null
  no: number
  kode: string
  kecamatan: string
  desa: string
  lokasi: string
  jenisMedia: string
  tujuan: string
  jadwalPasang: string
  durasi: string
  statusPerijinan: string
  estimasiBiaya: number
  statusPemasangan: string
  catatan: string
}

const formatNumber = (value: number) => new Intl.NumberFormat('id-ID').format(Number(value) || 0)

function blankForm(): BillboardForm {
  return {
    id: null,
    no: 0,
    kode: '',
    kecamatan: '',
    desa: '',
    lokasi: '',
    jenisMedia: '',
    tujuan: '',
    jadwalPasang: '',
    durasi: '',
    statusPerijinan: '',
    estimasiBiaya: 0,
    statusPemasangan: '',
    catatan: '',
  }
}

function toForm(row: BillboardRow): BillboardForm {
  return {
    id: row.id,
    no: row.no,
    kode: row.kode ?? '',
    kecamatan: row.kecamatan ?? '',
    desa: row.desa ?? '',
    lokasi: row.lokasi ?? '',
    jenisMedia: row.jenisMedia ?? '',
    tujuan: row.tujuan ?? '',
    jadwalPasang: row.jadwalPasang ?? '',
    durasi: row.durasi ?? '',
    statusPerijinan: row.statusPerijinan ?? '',
    estimasiBiaya: row.estimasiBiaya,
    statusPemasangan: row.statusPemasangan ?? '',
    catatan: row.catatan ?? '',
  }
}

const toInt = (value: string) => Math.max(0, Math.trunc(Number(value) || 0))

export function AnnualPlanBillboardTab({
  year,
  canMutate,
  onYearChange,
}: {
  year: number
  canMutate: boolean
  onYearChange?: (year: number) => void
}) {
  const [items, setItems] = useState<BillboardRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')
  const [form, setForm] = useState<BillboardForm | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/annual-plan/billboards?year=${year}`, { cache: 'no-store' })
      if (!res.ok) throw new Error('Gagal memuat data baliho.')
      const data = (await res.json()) as BillboardRow[]
      setItems(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data baliho.')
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
          `${row.kode ?? ''} ${row.kecamatan ?? ''} ${row.desa ?? ''} ${row.lokasi ?? ''} ${row.jenisMedia ?? ''}`
            .toLowerCase()
            .includes(keyword)
        )
      : items
    return [...base].sort((a, b) => (a.no || 0) - (b.no || 0))
  }, [items, search])

  const summary = useMemo(() => {
    const total = filtered.length
    const biaya = filtered.reduce((sum, row) => sum + (Number(row.estimasiBiaya) || 0), 0)
    const terpasang = filtered.filter((row) =>
      (row.statusPemasangan ?? '').toLowerCase().includes('terpasang')
    ).length
    const perijinan = filtered.filter((row) =>
      (row.statusPerijinan ?? '').toLowerCase().includes('proses')
    ).length
    return { total, biaya, terpasang, perijinan }
  }, [filtered])

  const handleSave = async () => {
    if (!form || isSaving || !canMutate) return
    if (!form.kode.trim() && !form.lokasi.trim() && !form.desa.trim() && !form.kecamatan.trim() && !form.jenisMedia.trim()) {
      setError('Isi minimal kode, lokasi, desa, kecamatan, atau jenis media.')
      return
    }
    setIsSaving(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/annual-plan/billboards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, year }),
      })
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(payload?.error || 'Gagal menyimpan data baliho.')
      }
      setForm(null)
      setMessage('Data baliho berhasil disimpan.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data baliho.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (row: BillboardRow) => {
    if (!canMutate) return
    const label = row.kode || row.lokasi || row.desa || `#${row.no}`
    if (!window.confirm(`Hapus baliho "${label}"?`)) return
    setError('')
    setMessage('')
    try {
      const res = await fetch(`/api/annual-plan/billboards?id=${row.id}&year=${year}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Gagal menghapus data baliho.')
      setMessage('Data baliho berhasil dihapus.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus data baliho.')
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
      const res = await fetch('/api/annual-plan/billboard-import', { method: 'POST', body })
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
      'Kode',
      'Kecamatan',
      'Desa',
      'Lokasi',
      'Jenis Media',
      'Tujuan',
      'Jadwal Pasang',
      'Durasi',
      'Status Perijinan',
      'Estimasi Biaya',
      'Status Pemasangan',
      'Catatan',
    ]
    const sample = [1, 'BLH-01', '', '', 'Jl. Raya Utama', 'Baliho', 'Branding', '', '', 'Proses', 0, 'Rencana', '']
    const sheet = XLSX.utils.aoa_to_sheet([headers, sample])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, 'Peta Baliho')
    XLSX.writeFile(workbook, `Template_Peta_Baliho_${year}.xlsx`)
  }

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
              <Megaphone className="h-4 w-4" />
              Peta Baliho &amp; Atribut {year}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Rencana pemasangan baliho dan atribut promosi beserta status perijinan dan realisasi pemasangan.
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
                Tambah Baliho
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Jumlah Titik</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.total)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Total Estimasi Biaya</span>
            <p className="mt-1 text-sm font-semibold text-ink">Rp {formatNumber(summary.biaya)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Terpasang</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.terpasang)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Perijinan Proses</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.perijinan)}</p>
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
            placeholder="Cari kode, kecamatan, desa, lokasi, atau jenis media..."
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
            Belum ada data baliho. Gunakan tombol &quot;Tambah Baliho&quot; atau impor dari Excel.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                  <th className="px-3 py-2 font-medium">Kode</th>
                  <th className="px-3 py-2 font-medium">Kecamatan</th>
                  <th className="px-3 py-2 font-medium">Desa</th>
                  <th className="px-3 py-2 font-medium">Lokasi</th>
                  <th className="px-3 py-2 font-medium">Jenis Media</th>
                  <th className="px-3 py-2 font-medium">Status Perijinan</th>
                  <th className="px-3 py-2 text-right font-medium">Estimasi Biaya</th>
                  <th className="px-3 py-2 font-medium">Status Pasang</th>
                  {canMutate && <th className="px-3 py-2 text-right font-medium">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id} className="border-b border-line last:border-0 hover:bg-surface-muted/60">
                    <td className="px-3 py-2 font-medium text-ink">{row.kode || '-'}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.kecamatan || '-'}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.desa || '-'}</td>
                    <td className="px-3 py-2 text-ink">{row.lokasi || '-'}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.jenisMedia || '-'}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.statusPerijinan || '-'}</td>
                    <td className="px-3 py-2 text-right text-ink">{formatNumber(row.estimasiBiaya)}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.statusPemasangan || '-'}</td>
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
                            aria-label="Ubah baliho"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(row)}
                            className="rounded-md p-1.5 text-rose-600 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            aria-label="Hapus baliho"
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
                {form.id ? 'Ubah Data Baliho' : 'Tambah Data Baliho'}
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
                  <span className="text-xs font-medium text-ink-muted">Kode</span>
                  <input
                    type="text"
                    value={form.kode}
                    onChange={(event) => setForm({ ...form, kode: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Jenis Media</span>
                  <input
                    type="text"
                    value={form.jenisMedia}
                    onChange={(event) => setForm({ ...form, jenisMedia: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Kecamatan</span>
                  <input
                    type="text"
                    value={form.kecamatan}
                    onChange={(event) => setForm({ ...form, kecamatan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Desa</span>
                  <input
                    type="text"
                    value={form.desa}
                    onChange={(event) => setForm({ ...form, desa: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-ink-muted">Lokasi</span>
                  <input
                    type="text"
                    value={form.lokasi}
                    onChange={(event) => setForm({ ...form, lokasi: event.target.value })}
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
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Jadwal Pasang</span>
                  <input
                    type="text"
                    value={form.jadwalPasang}
                    onChange={(event) => setForm({ ...form, jadwalPasang: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Durasi</span>
                  <input
                    type="text"
                    value={form.durasi}
                    onChange={(event) => setForm({ ...form, durasi: event.target.value })}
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
                  <span className="text-xs font-medium text-ink-muted">Status Pemasangan</span>
                  <input
                    type="text"
                    value={form.statusPemasangan}
                    onChange={(event) => setForm({ ...form, statusPemasangan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Estimasi Biaya (Rp)</span>
                  <input
                    type="number"
                    min={0}
                    value={form.estimasiBiaya}
                    onChange={(event) => setForm({ ...form, estimasiBiaya: toInt(event.target.value) })}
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
