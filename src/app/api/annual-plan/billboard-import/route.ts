import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuMutation } from '@/lib/access-server'
import { importAnnualPlanBillboards, type AnnualPlanBillboardInput } from '@/lib/annual-plan-service'
import { detectAnnualPlanYear } from '@/lib/annual-plan-year'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type ColumnField =
  | 'no'
  | 'kode'
  | 'kecamatan'
  | 'desa'
  | 'lokasi'
  | 'jenisMedia'
  | 'tujuan'
  | 'jadwalPasang'
  | 'durasi'
  | 'statusPerijinan'
  | 'estimasiBiaya'
  | 'statusPemasangan'
  | 'catatan'

const FIELD_ALIASES: Array<{ field: ColumnField; keys: string[] }> = [
  { field: 'no', keys: ['NO', 'NOMOR', 'NO.'] },
  { field: 'kode', keys: ['KODE', 'KODE BALIHO', 'ID', 'CODE'] },
  { field: 'kecamatan', keys: ['KECAMATAN', 'KEC'] },
  { field: 'desa', keys: ['DESA', 'NAMA DESA', 'KELURAHAN', 'DESA/KELURAHAN', 'DESA KELURAHAN'] },
  { field: 'lokasi', keys: ['LOKASI', 'TITIK', 'TITIK LOKASI', 'POSISI', 'LOCATION'] },
  { field: 'jenisMedia', keys: ['JENIS MEDIA', 'MEDIA', 'JENIS', 'TYPE', 'TIPE'] },
  { field: 'tujuan', keys: ['TUJUAN', 'PURPOSE', 'GOAL', 'SASARAN'] },
  { field: 'jadwalPasang', keys: ['JADWAL PASANG', 'JADWAL', 'WAKTU PASANG', 'TANGGAL PASANG'] },
  { field: 'durasi', keys: ['DURASI', 'PERIODE', 'LAMA PASANG', 'DURATION'] },
  { field: 'statusPerijinan', keys: ['STATUS PERIJINAN', 'STATUS PERIZINAN', 'PERIJINAN', 'PERIZINAN', 'IZIN'] },
  { field: 'estimasiBiaya', keys: ['ESTIMASI BIAYA', 'BIAYA', 'ANGGARAN', 'BUDGET', 'COST'] },
  { field: 'statusPemasangan', keys: ['STATUS PEMASANGAN', 'STATUS PASANG', 'STATUS'] },
  { field: 'catatan', keys: ['CATATAN', 'KETERANGAN', 'NOTE', 'NOTES', 'REMARKS'] },
]

const normalizeHeader = (value: unknown) =>
  typeof value === 'string' ? value.trim().toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ') : ''

function buildColumnMap(headerRow: unknown[]): Partial<Record<ColumnField, number>> {
  const fieldColumns: Partial<Record<ColumnField, number>> = {}
  headerRow.forEach((cell, index) => {
    const header = normalizeHeader(cell)
    if (!header) return
    const matched = FIELD_ALIASES.find((entry) => entry.keys.includes(header))
    if (matched && fieldColumns[matched.field] === undefined) {
      fieldColumns[matched.field] = index
    }
  })
  return fieldColumns
}

function isHeaderRow(map: Partial<Record<ColumnField, number>>) {
  return (
    map.kode !== undefined ||
    map.lokasi !== undefined ||
    map.desa !== undefined ||
    map.jenisMedia !== undefined
  )
}

export async function POST(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  try {
    const XLSX = await import('xlsx')
    const form = await request.formData()
    const file = form.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'File tidak ditemukan' }, { status: 400 })

    const year = Number(form.get('year'))
    const providedYear = Number.isFinite(year) && year > 2000 ? Math.trunc(year) : new Date().getFullYear()
    const replace = String(form.get('mode') ?? 'merge') === 'replace'

    const buffer = Buffer.from(await file.arrayBuffer())
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true })
    const sheet = workbook.Sheets[workbook.SheetNames[0]]
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null })

    const detectedYear = detectAnnualPlanYear([
      file.name,
      workbook.SheetNames.join(' '),
      aoa
        .slice(0, 6)
        .map((row) => (row ?? []).map((cell) => String(cell ?? '')).join(' '))
        .join(' '),
    ])
    const targetYear = detectedYear ?? providedYear

    let headerIndex = -1
    let columnMap: Partial<Record<ColumnField, number>> | null = null
    for (let i = 0; i < Math.min(aoa.length, 15); i += 1) {
      const candidate = buildColumnMap(aoa[i] ?? [])
      if (isHeaderRow(candidate)) {
        headerIndex = i
        columnMap = candidate
        break
      }
    }

    if (headerIndex === -1 || !columnMap) {
      return NextResponse.json(
        { error: 'Header tidak dikenali. Pastikan terdapat kolom "Kode", "Lokasi", "Desa", atau "Jenis Media".' },
        { status: 400 }
      )
    }

    const toCellText = (value: unknown): string | null => {
      if (value === null || value === undefined) return null
      const text = String(value).trim()
      return text ? text : null
    }

    const toCellInt = (value: unknown): number => {
      if (value instanceof Date) return 0
      const parsed = Math.trunc(Number(value) || 0)
      if (!Number.isFinite(parsed)) return 0
      return Math.max(0, Math.min(2147483647, parsed))
    }

    const toCellMoney = (value: unknown): number => {
      if (value instanceof Date) return 0
      const parsed = Math.trunc(Number(value) || 0)
      if (!Number.isFinite(parsed)) return 0
      return Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, parsed))
    }

    const rows: AnnualPlanBillboardInput[] = []
    for (let i = headerIndex + 1; i < aoa.length; i += 1) {
      const row = aoa[i] ?? []
      const read = (index?: number) => (index === undefined ? null : row[index])
      const kode = toCellText(read(columnMap.kode))
      const lokasi = toCellText(read(columnMap.lokasi))
      const desa = toCellText(read(columnMap.desa))
      const kecamatan = toCellText(read(columnMap.kecamatan))
      const jenisMedia = toCellText(read(columnMap.jenisMedia))
      if (!kode && !lokasi && !desa && !kecamatan && !jenisMedia) continue

      rows.push({
        year: targetYear,
        no: toCellInt(read(columnMap.no)),
        kode,
        kecamatan,
        desa,
        lokasi,
        jenisMedia,
        tujuan: toCellText(read(columnMap.tujuan)),
        jadwalPasang: toCellText(read(columnMap.jadwalPasang)),
        durasi: toCellText(read(columnMap.durasi)),
        statusPerijinan: toCellText(read(columnMap.statusPerijinan)),
        estimasiBiaya: toCellMoney(read(columnMap.estimasiBiaya)),
        statusPemasangan: toCellText(read(columnMap.statusPemasangan)),
        catatan: toCellText(read(columnMap.catatan)),
      })
    }

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Tidak ada baris data yang dapat diimpor.' }, { status: 400 })
    }

    const result = await importAnnualPlanBillboards(targetYear, rows, { replace })
    return NextResponse.json({ ...result, total: rows.length, year: targetYear, detectedYear })
  } catch (error) {
    console.error('Failed to import annual plan billboards:', error)
    return NextResponse.json({ error: 'Gagal mengimpor data baliho' }, { status: 500 })
  }
}
