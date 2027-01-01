import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuMutation } from '@/lib/access-server'
import { importAnnualPlanTeams, type AnnualPlanTeamInput } from '@/lib/annual-plan-service'
import { detectAnnualPlanYear } from '@/lib/annual-plan-year'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type ColumnField =
  | 'no'
  | 'kecamatan'
  | 'namaKetua'
  | 'noHpKetua'
  | 'jumlahAnggota'
  | 'anggota'
  | 'desaBinaan'
  | 'kuotaBulanan'
  | 'kuotaTahunan'
  | 'statusRekrutmen'
  | 'simulasiKomisi'
  | 'catatanPembinaan'

const FIELD_ALIASES: Array<{ field: ColumnField; keys: string[] }> = [
  { field: 'no', keys: ['NO', 'NOMOR', 'NO.'] },
  { field: 'kecamatan', keys: ['KECAMATAN', 'KEC'] },
  { field: 'namaKetua', keys: ['NAMA KETUA', 'KETUA', 'KETUA PASUKAN', 'NAMA KOORDINATOR', 'KOORDINATOR'] },
  { field: 'noHpKetua', keys: ['NO HP KETUA', 'NO HP', 'HP KETUA', 'KONTAK', 'NO TELP', 'TELEPON', 'WA'] },
  { field: 'jumlahAnggota', keys: ['JUMLAH ANGGOTA', 'JML ANGGOTA', 'ANGGOTA', 'JUMLAH TIM'] },
  { field: 'anggota', keys: ['DAFTAR ANGGOTA', 'NAMA ANGGOTA', 'PERSONIL', 'ANGGOTA TIM'] },
  { field: 'desaBinaan', keys: ['DESA BINAAN', 'BINAAN', 'DESA', 'WILAYAH BINAAN'] },
  { field: 'kuotaBulanan', keys: ['KUOTA BULANAN', 'TARGET BULANAN', 'KUOTA BULAN', 'KUOTA/BULAN'] },
  { field: 'kuotaTahunan', keys: ['KUOTA TAHUNAN', 'TARGET TAHUNAN', 'KUOTA TAHUN', 'KUOTA/Tahun'] },
  { field: 'statusRekrutmen', keys: ['STATUS REKRUTMEN', 'REKRUTMEN', 'STATUS', 'STATUS TIM'] },
  { field: 'simulasiKomisi', keys: ['SIMULASI KOMISI', 'KOMISI', 'SIMULASI', 'POTENSI KOMISI'] },
  { field: 'catatanPembinaan', keys: ['CATATAN PEMBINAAN', 'PEMBINAAN', 'CATATAN', 'KETERANGAN', 'NOTE'] },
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
  return map.kecamatan !== undefined || map.namaKetua !== undefined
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
        { error: 'Header tidak dikenali. Pastikan terdapat kolom "Kecamatan" atau "Nama Ketua".' },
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

    const rows: AnnualPlanTeamInput[] = []
    for (let i = headerIndex + 1; i < aoa.length; i += 1) {
      const row = aoa[i] ?? []
      const read = (index?: number) => (index === undefined ? null : row[index])
      const kecamatan = toCellText(read(columnMap.kecamatan))
      const namaKetua = toCellText(read(columnMap.namaKetua))
      const desaBinaan = toCellText(read(columnMap.desaBinaan))
      if (!kecamatan && !namaKetua && !desaBinaan) continue

      rows.push({
        year: targetYear,
        no: toCellInt(read(columnMap.no)),
        kecamatan,
        namaKetua,
        noHpKetua: toCellText(read(columnMap.noHpKetua)),
        jumlahAnggota: toCellInt(read(columnMap.jumlahAnggota)),
        anggota: toCellText(read(columnMap.anggota)),
        desaBinaan,
        kuotaBulanan: toCellInt(read(columnMap.kuotaBulanan)),
        kuotaTahunan: toCellInt(read(columnMap.kuotaTahunan)),
        statusRekrutmen: toCellText(read(columnMap.statusRekrutmen)),
        simulasiKomisi: toCellMoney(read(columnMap.simulasiKomisi)),
        catatanPembinaan: toCellText(read(columnMap.catatanPembinaan)),
      })
    }

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Tidak ada baris data yang dapat diimpor.' }, { status: 400 })
    }

    const result = await importAnnualPlanTeams(targetYear, rows, { replace })
    return NextResponse.json({ ...result, total: rows.length, year: targetYear, detectedYear })
  } catch (error) {
    console.error('Failed to import annual plan teams:', error)
    return NextResponse.json({ error: 'Gagal mengimpor data pasukan kecamatan' }, { status: 500 })
  }
}
