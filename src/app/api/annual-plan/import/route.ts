import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuMutation } from '@/lib/access-server'
import { importAnnualPlanDesa, type AnnualPlanDesaInput } from '@/lib/annual-plan-service'
import { detectAnnualPlanYear } from '@/lib/annual-plan-year'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type ColumnField =
  | 'kecamatan'
  | 'namaDesa'
  | 'statusArea'
  | 'statusPerijinan'
  | 'picPerijinan'
  | 'deadlineIjin'
  | 'statusJaringan'
  | 'targetOpenMonth'
  | 'estimasiPotensiKK'
  | 'catatan'

const FIELD_ALIASES: Array<{ field: ColumnField; keys: string[] }> = [
  { field: 'kecamatan', keys: ['KECAMATAN'] },
  { field: 'namaDesa', keys: ['DESA', 'NAMA DESA', 'KELURAHAN', 'DESA/KELURAHAN', 'DESA KELURAHAN'] },
  { field: 'statusArea', keys: ['STATUS AREA', 'AREA', 'STATUS WILAYAH'] },
  {
    field: 'statusPerijinan',
    keys: ['STATUS PERIJINAN', 'STATUS PERIZINAN', 'PERIJINAN', 'PERIZINAN', 'STATUS IZIN', 'IZIN'],
  },
  { field: 'picPerijinan', keys: ['PIC PERIJINAN', 'PIC PERIZINAN', 'PIC IZIN', 'PIC'] },
  {
    field: 'deadlineIjin',
    keys: ['DEADLINE IJIN', 'DEADLINE IZIN', 'DEADLINE', 'TGL DEADLINE', 'TANGGAL DEADLINE'],
  },
  { field: 'statusJaringan', keys: ['STATUS JARINGAN', 'JARINGAN'] },
  {
    field: 'targetOpenMonth',
    keys: ['TARGET OPEN JUALAN', 'TARGET OPEN', 'OPEN JUALAN', 'TARGET OPENJUALAN', 'TARGET OPEN JUAL'],
  },
  {
    field: 'estimasiPotensiKK',
    keys: ['ESTIMASI POTENSI KK', 'POTENSI KK', 'ESTIMASI KK', 'POTENSI', 'ESTIMASI'],
  },
  { field: 'catatan', keys: ['CATATAN', 'KETERANGAN', 'NOTE', 'NOTES', 'REMARKS'] },
]

const MONTH_TOKENS: Record<number, string[]> = {
  1: ['JAN', 'JANUARI', 'JANUARY'],
  2: ['FEB', 'FEBRUARI', 'FEBRUARY'],
  3: ['MAR', 'MARET', 'MARCH'],
  4: ['APR', 'APRIL'],
  5: ['MEI', 'MAY'],
  6: ['JUN', 'JUNI', 'JUNE'],
  7: ['JUL', 'JULI', 'JULY'],
  8: ['AGU', 'AGS', 'AGUSTUS', 'AUG', 'AUGUST'],
  9: ['SEP', 'SEPT', 'SEPTEMBER'],
  10: ['OKT', 'OKTOBER', 'OCT', 'OCTOBER'],
  11: ['NOV', 'NOVEMBER'],
  12: ['DES', 'DESEMBER', 'DEC', 'DECEMBER'],
}

const normalizeHeader = (value: unknown) =>
  typeof value === 'string' ? value.trim().toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ') : ''

// Kata pelengkap yang boleh menyertai nama bulan pada header (mis. "TARGET JAN", "RENCANA FEB 2027").
const MONTH_FILLERS = new Set([
  'TARGET',
  'AKTIVASI',
  'RENCANA',
  'PLAN',
  'PENJUALAN',
  'PSB',
  'BULAN',
  'B',
  'REALISASI',
  'NO',
  'TOTAL',
  'UNIT',
  'SATUAN',
])

/** Deteksi kolom bulan (mis. "JAN", "Januari", "JAN-27", "TARGET JAN 2027"). */
function detectMonth(header: string): number | null {
  const cleaned = header.replace(/[-_/]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!cleaned) return null
  const tokens = cleaned.split(' ')

  let detected: number | null = null
  for (const token of tokens) {
    const month = Object.entries(MONTH_TOKENS).find(([, names]) => names.includes(token))?.[0]
    if (!month) continue
    // "DESA" tidak boleh tertangkap karena token harus sama persis dengan "DES".
    if (detected !== null) return null // lebih dari satu nama bulan -> ambigu
    detected = Number(month)
  }
  if (detected === null) return null

  const others = tokens.filter(
    (token) => !Object.values(MONTH_TOKENS).some((names) => names.includes(token))
  )
  const othersAllowed = others.every(
    (token) => MONTH_FILLERS.has(token) || /^\d{2,4}$/.test(token.replace(/[^0-9]/g, ''))
  )
  return othersAllowed ? detected : null
}

type ColumnMap = {
  fieldColumns: Partial<Record<ColumnField, number>>
  monthColumns: Record<number, number>
}

function buildColumnMap(headerRow: unknown[]): ColumnMap {
  const fieldColumns: Partial<Record<ColumnField, number>> = {}
  const monthColumns: Record<number, number> = {}

  headerRow.forEach((cell, index) => {
    const header = normalizeHeader(cell)
    if (!header) return
    const matchedField = FIELD_ALIASES.find((entry) => entry.keys.includes(header))
    if (matchedField) {
      if (fieldColumns[matchedField.field] === undefined) {
        fieldColumns[matchedField.field] = index
      }
      return
    }
    const month = detectMonth(header)
    if (month && monthColumns[month] === undefined) {
      monthColumns[month] = index
    }
  })

  return { fieldColumns, monthColumns }
}

function isHeaderRow(map: ColumnMap) {
  return map.fieldColumns.kecamatan !== undefined && map.fieldColumns.namaDesa !== undefined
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

    // Tahun diambil dari berkas (nama file -> nama sheet -> baris judul) bila
    // terdeteksi, agar impor tidak salah tahun hanya karena selector di UI.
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
    let columnMap: ColumnMap | null = null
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
        { error: 'Header tidak dikenali. Pastikan terdapat kolom "Kecamatan" dan "Desa".' },
        { status: 400 }
      )
    }

    const toCellText = (value: unknown): string | null => {
      if (value === null || value === undefined) return null
      const text = String(value).trim()
      return text ? text : null
    }

    // Kolom angka harus membatasi diri ke rentang INTEGER PostgreSQL. Bila sel
    // terformat tanggal (Excel), Date dikonversi menjadi 0 alih-alih timestamp
    // epoch yang dapat melebihi batas INTEGER.
    const toCellInt = (value: unknown): number => {
      if (value instanceof Date) return 0
      const parsed = Math.trunc(Number(value) || 0)
      if (!Number.isFinite(parsed)) return 0
      return Math.max(0, Math.min(2147483647, parsed))
    }

    const toCellDate = (value: unknown): string | null => {
      if (value instanceof Date && !Number.isNaN(value.getTime())) {
        const yearPart = value.getUTCFullYear()
        const monthPart = String(value.getUTCMonth() + 1).padStart(2, '0')
        const dayPart = String(value.getUTCDate()).padStart(2, '0')
        return `${yearPart}-${monthPart}-${dayPart}`
      }
      return toCellText(value)
    }

    // Kolom "Target Open Jualan" berisi BULAN target (mis. "Januari 2027",
    // "Jan-27", atau angka 1–12). Sel bertipe tanggal dibaca bulannya.
    const toCellMonth = (value: unknown): number | null => {
      if (value instanceof Date && !Number.isNaN(value.getTime())) return value.getUTCMonth() + 1
      if (typeof value === 'number' && Number.isFinite(value)) {
        const numericMonth = Math.trunc(value)
        return numericMonth >= 1 && numericMonth <= 12 ? numericMonth : null
      }
      const text = toCellText(value)
      if (!text) return null
      const tokens = text.toUpperCase().replace(/[-_/]/g, ' ').replace(/\s+/g, ' ').trim().split(' ')
      for (const token of tokens) {
        const month = Object.entries(MONTH_TOKENS).find(([, names]) => names.includes(token))?.[0]
        if (month) return Number(month)
      }
      const numericMonth = Math.trunc(Number(text) || 0)
      return numericMonth >= 1 && numericMonth <= 12 ? numericMonth : null
    }

    const rows: AnnualPlanDesaInput[] = []
    for (let i = headerIndex + 1; i < aoa.length; i += 1) {
      const row = aoa[i] ?? []
      const read = (index?: number) => (index === undefined ? null : row[index])
      const kecamatan = String(read(columnMap.fieldColumns.kecamatan) ?? '').trim()
      const namaDesa = String(read(columnMap.fieldColumns.namaDesa) ?? '').trim()
      if (!kecamatan || !namaDesa) continue

      const months = Object.entries(columnMap.monthColumns).map(([month, columnIndex]) => ({
        month: Number(month),
        target: toCellInt(read(columnIndex)),
      }))

      rows.push({
        year: targetYear,
        kecamatan,
        namaDesa,
        statusArea: toCellText(read(columnMap.fieldColumns.statusArea)),
        statusPerijinan: toCellText(read(columnMap.fieldColumns.statusPerijinan)),
        picPerijinan: toCellText(read(columnMap.fieldColumns.picPerijinan)),
        deadlineIjin: toCellDate(read(columnMap.fieldColumns.deadlineIjin)),
        statusJaringan: toCellText(read(columnMap.fieldColumns.statusJaringan)),
        targetOpenMonth: toCellMonth(read(columnMap.fieldColumns.targetOpenMonth)),
        estimasiPotensiKK: toCellInt(read(columnMap.fieldColumns.estimasiPotensiKK)),
        catatan: toCellText(read(columnMap.fieldColumns.catatan)),
        months: months.length > 0 ? months : undefined,
      })
    }

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Tidak ada baris data yang dapat diimpor.' }, { status: 400 })
    }

    const result = await importAnnualPlanDesa(targetYear, rows, { replace })
    return NextResponse.json({ ...result, total: rows.length, year: targetYear, detectedYear })
  } catch (error) {
    console.error('Failed to import annual plan desa:', error)
    return NextResponse.json({ error: 'Gagal mengimpor data peta target desa' }, { status: 500 })
  }
}
