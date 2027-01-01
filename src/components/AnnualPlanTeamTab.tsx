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
  Users,
  X,
} from 'lucide-react'
import { clsx } from 'clsx'
import * as XLSX from 'xlsx'

type TeamRow = {
  id: number
  year: number
  no: number
  kecamatan: string | null
  namaKetua: string | null
  noHpKetua: string | null
  jumlahAnggota: number
  anggota: string | null
  desaBinaan: string | null
  kuotaBulanan: number
  kuotaTahunan: number
  statusRekrutmen: string | null
  simulasiKomisi: number
  catatanPembinaan: string | null
}

type TeamForm = {
  id: number | null
  no: number
  kecamatan: string
  namaKetua: string
  noHpKetua: string
  jumlahAnggota: number
  anggota: string
  desaBinaan: string
  kuotaBulanan: number
  kuotaTahunan: number
  statusRekrutmen: string
  simulasiKomisi: number
  catatanPembinaan: string
}

const formatNumber = (value: number) => new Intl.NumberFormat('id-ID').format(Number(value) || 0)

function blankForm(): TeamForm {
  return {
    id: null,
    no: 0,
    kecamatan: '',
    namaKetua: '',
    noHpKetua: '',
    jumlahAnggota: 0,
    anggota: '',
    desaBinaan: '',
    kuotaBulanan: 0,
    kuotaTahunan: 0,
    statusRekrutmen: '',
    simulasiKomisi: 0,
    catatanPembinaan: '',
  }
}

function toForm(row: TeamRow): TeamForm {
  return {
    id: row.id,
    no: row.no,
    kecamatan: row.kecamatan ?? '',
    namaKetua: row.namaKetua ?? '',
    noHpKetua: row.noHpKetua ?? '',
    jumlahAnggota: row.jumlahAnggota,
    anggota: row.anggota ?? '',
    desaBinaan: row.desaBinaan ?? '',
    kuotaBulanan: row.kuotaBulanan,
    kuotaTahunan: row.kuotaTahunan,
    statusRekrutmen: row.statusRekrutmen ?? '',
    simulasiKomisi: row.simulasiKomisi,
    catatanPembinaan: row.catatanPembinaan ?? '',
  }
}

const toInt = (value: string) => Math.max(0, Math.trunc(Number(value) || 0))

export function AnnualPlanTeamTab({
  year,
  canMutate,
  onYearChange,
}: {
  year: number
  canMutate: boolean
  onYearChange?: (year: number) => void
}) {
  const [items, setItems] = useState<TeamRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')
  const [form, setForm] = useState<TeamForm | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/annual-plan/teams?year=${year}`, { cache: 'no-store' })
      if (!res.ok) throw new Error('Gagal memuat data pasukan kecamatan.')
      const data = (await res.json()) as TeamRow[]
      setItems(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data pasukan kecamatan.')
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
          `${row.kecamatan ?? ''} ${row.namaKetua ?? ''} ${row.desaBinaan ?? ''} ${row.statusRekrutmen ?? ''}`
            .toLowerCase()
            .includes(keyword)
        )
      : items
    return [...base].sort((a, b) => (a.no || 0) - (b.no || 0))
  }, [items, search])

  const summary = useMemo(() => {
    const total = filtered.length
    const anggota = filtered.reduce((sum, row) => sum + (Number(row.jumlahAnggota) || 0), 0)
    const kuotaBulanan = filtered.reduce((sum, row) => sum + (Number(row.kuotaBulanan) || 0), 0)
    const komisi = filtered.reduce((sum, row) => sum + (Number(row.simulasiKomisi) || 0), 0)
    return { total, anggota, kuotaBulanan, komisi }
  }, [filtered])

  const handleSave = async () => {
    if (!form || isSaving || !canMutate) return
    if (!form.kecamatan.trim() && !form.namaKetua.trim() && !form.desaBinaan.trim()) {
      setError('Isi minimal kecamatan, nama ketua, atau desa binaan.')
      return
    }
    setIsSaving(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/annual-plan/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, year }),
      })
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(payload?.error || 'Gagal menyimpan data pasukan kecamatan.')
      }
      setForm(null)
      setMessage('Data pasukan kecamatan berhasil disimpan.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data pasukan kecamatan.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (row: TeamRow) => {
    if (!canMutate) return
    const label = row.kecamatan || row.namaKetua || `#${row.no}`
    if (!window.confirm(`Hapus pasukan "${label}"?`)) return
    setError('')
    setMessage('')
    try {
      const res = await fetch(`/api/annual-plan/teams?id=${row.id}&year=${year}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Gagal menghapus data pasukan kecamatan.')
      setMessage('Data pasukan kecamatan berhasil dihapus.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus data pasukan kecamatan.')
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
      const res = await fetch('/api/annual-plan/team-import', { method: 'POST', body })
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
      'Kecamatan',
      'Nama Ketua',
      'No HP Ketua',
      'Jumlah Anggota',
      'Daftar Anggota',
      'Desa Binaan',
      'Kuota Bulanan',
      'Kuota Tahunan',
      'Status Rekrutmen',
      'Simulasi Komisi',
      'Catatan Pembinaan',
    ]
    const sample = [1, '', '', '', 0, '', '', 0, 0, 'Rekrutmen', 0, '']
    const sheet = XLSX.utils.aoa_to_sheet([headers, sample])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, 'Pasukan Kecamatan')
    XLSX.writeFile(workbook, `Template_Pasukan_Kecamatan_${year}.xlsx`)
  }

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="inline-flex items-center gap-2 text-base font-semibold text-ink">
              <Users className="h-4 w-4" />
              Pasukan Kecamatan {year}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Data pasukan per kecamatan beserta ketua, anggota, desa binaan, kuota, dan simulasi komisi.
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
                Tambah Pasukan
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Jumlah Pasukan</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.total)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Total Anggota</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.anggota)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Total Kuota Bulanan</span>
            <p className="mt-1 text-sm font-semibold text-ink">{formatNumber(summary.kuotaBulanan)}</p>
          </div>
          <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
            <span className="text-xs font-medium text-ink-muted">Total Simulasi Komisi</span>
            <p className="mt-1 text-sm font-semibold text-ink">Rp {formatNumber(summary.komisi)}</p>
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
            placeholder="Cari kecamatan, ketua, desa binaan, atau status..."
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
            Belum ada data pasukan kecamatan. Gunakan tombol &quot;Tambah Pasukan&quot; atau impor dari Excel.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                  <th className="px-3 py-2 font-medium">Kecamatan</th>
                  <th className="px-3 py-2 font-medium">Ketua</th>
                  <th className="px-3 py-2 font-medium">No HP</th>
                  <th className="px-3 py-2 text-right font-medium">Anggota</th>
                  <th className="px-3 py-2 font-medium">Desa Binaan</th>
                  <th className="px-3 py-2 text-right font-medium">Kuota Bulanan</th>
                  <th className="px-3 py-2 text-right font-medium">Kuota Tahunan</th>
                  <th className="px-3 py-2 font-medium">Status Rekrutmen</th>
                  {canMutate && <th className="px-3 py-2 text-right font-medium">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id} className="border-b border-line last:border-0 hover:bg-surface-muted/60">
                    <td className="px-3 py-2 font-medium text-ink">{row.kecamatan || '-'}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.namaKetua || '-'}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.noHpKetua || '-'}</td>
                    <td className="px-3 py-2 text-right text-ink">{formatNumber(row.jumlahAnggota)}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.desaBinaan || '-'}</td>
                    <td className="px-3 py-2 text-right text-ink">{formatNumber(row.kuotaBulanan)}</td>
                    <td className="px-3 py-2 text-right text-ink">{formatNumber(row.kuotaTahunan)}</td>
                    <td className="px-3 py-2 text-ink-muted">{row.statusRekrutmen || '-'}</td>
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
                            aria-label="Ubah pasukan"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(row)}
                            className="rounded-md p-1.5 text-rose-600 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            aria-label="Hapus pasukan"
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
                {form.id ? 'Ubah Data Pasukan' : 'Tambah Data Pasukan'}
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
                  <span className="text-xs font-medium text-ink-muted">Kecamatan</span>
                  <input
                    type="text"
                    value={form.kecamatan}
                    onChange={(event) => setForm({ ...form, kecamatan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Desa Binaan</span>
                  <input
                    type="text"
                    value={form.desaBinaan}
                    onChange={(event) => setForm({ ...form, desaBinaan: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Nama Ketua</span>
                  <input
                    type="text"
                    value={form.namaKetua}
                    onChange={(event) => setForm({ ...form, namaKetua: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">No HP Ketua</span>
                  <input
                    type="text"
                    value={form.noHpKetua}
                    onChange={(event) => setForm({ ...form, noHpKetua: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Jumlah Anggota</span>
                  <input
                    type="number"
                    min={0}
                    value={form.jumlahAnggota}
                    onChange={(event) => setForm({ ...form, jumlahAnggota: toInt(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Status Rekrutmen</span>
                  <input
                    type="text"
                    value={form.statusRekrutmen}
                    onChange={(event) => setForm({ ...form, statusRekrutmen: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Kuota Bulanan</span>
                  <input
                    type="number"
                    min={0}
                    value={form.kuotaBulanan}
                    onChange={(event) => setForm({ ...form, kuotaBulanan: toInt(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Kuota Tahunan</span>
                  <input
                    type="number"
                    min={0}
                    value={form.kuotaTahunan}
                    onChange={(event) => setForm({ ...form, kuotaTahunan: toInt(event.target.value) })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Simulasi Komisi (Rp)</span>
                  <input
                    type="number"
                    min={0}
                    value={form.simulasiKomisi}
                    onChange={(event) => setForm({ ...form, simulasiKomisi: toInt(event.target.value) })}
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
                  <span className="text-xs font-medium text-ink-muted">Daftar Anggota</span>
                  <textarea
                    rows={2}
                    value={form.anggota}
                    onChange={(event) => setForm({ ...form, anggota: event.target.value })}
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-ink-muted">Catatan Pembinaan</span>
                  <textarea
                    rows={2}
                    value={form.catatanPembinaan}
                    onChange={(event) => setForm({ ...form, catatanPembinaan: event.target.value })}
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
