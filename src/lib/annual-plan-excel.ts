import { resolveAnnualPlanDivisionFromLabel, type AnnualPlanDivisionCode } from '@/lib/annual-plan-divisions'

/**
 * Parser berkas Excel anggaran Rencana Tahunan. Satu berkas dapat memuat
 * **rencana** dan **realisasi** sekaligus:
 * - kolom bulan yang memuat kata `REALISASI`/`ACTUAL`/`AKTUAL` → kelompok realisasi;
 * - kolom bulan lainnya (termasuk `Jan` polos / `Anggaran Jan`) → kelompok rencana.
 *
 * Modul ini murni (tanpa Prisma) agar dapat diuji langsung dan dipakai oleh route
 * impor.
 */

export type AnnualPlanBudgetCell = { month: number; amount: number }

export type ParsedAnnualPlanBudgetRow = {
  subDivisi: string | null
  program: string
  volume: string | null
  actualVolume: string | null
  /** Rencana per bulan; hanya ada bila berkas memuat kolom bulan rencana. */
  planMonths?: AnnualPlanBudgetCell[]
  /** Realisasi per bulan; hanya ada bila berkas memuat kolom bulan realisasi. */
  actualMonths?: AnnualPlanBudgetCell[]
}

export type ParsedAnnualPlanBudgetSheet = {
  headerIndex: number
  hasPlanColumns: boolean
  hasActualColumns: boolean
  rows: ParsedAnnualPlanBudgetRow[]
}

type ColumnField = 'subDivisi' | 'program' | 'volume' | 'actualVolume'

// Kolom yang dikenali pada format file anggaran (mis. "Anggaran Master_Plan...").
const FIELD_ALIASES: Array<{ field: ColumnField; keys: string[] }> = [
  { field: 'subDivisi', keys: ['SUB DIVISI', 'SUB-DIVISI', 'SUBDIVISI', 'DIVISI', 'SUB DIV'] },
  { field: 'program', keys: ['PROGRAM / KEGIATAN', 'PROGRAM/KEGIATAN', 'PROGRAM', 'KEGIATAN', 'PROGRAM KEGIATAN'] },
  { field: 'volume', keys: ['QTT / VOLUME', 'QTT/VOLUME', 'QTT', 'VOLUME', 'QTY', 'KUANTITAS'] },
  {
    field: 'actualVolume',
    keys: [
      'QTT / VOLUME REALISASI',
      'QTT/VOLUME REALISASI',
      'VOLUME REALISASI',
      'QTT REALISASI',
      'QTY REALISASI',
      'KUANTITAS REALISASI',
    ],
  },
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

const MONTH_FILLERS = new Set([
  'ANGGARAN',
  'BULAN',
  'RENCANA',
  'PLAN',
  'BIAYA',
  'TOTAL',
  'NO',
  'REALISASI',
  'ACTUAL',
  'AKTUAL',
])

const normalizeHeader = (value: unknown) =>
  typeof value === 'string' ? value.trim().toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ') : ''

/** Deteksi kolom bulan (mis. "Jan 2027", "Februari", "Realisasi Mar"). */
function detectMonth(header: string): number | null {
  const cleaned = header.replace(/[-_/]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!cleaned) return null
  const tokens = cleaned.split(' ')

  let detected: number | null = null
  for (const token of tokens) {
    const month = Object.entries(MONTH_TOKENS).find(([, names]) => names.includes(token))?.[0]
    if (!month) continue
    if (detected !== null) return null
    detected = Number(month)
  }
  if (detected === null) return null

  const others = tokens.filter((token) => !Object.values(MONTH_TOKENS).some((names) => names.includes(token)))
  const othersAllowed = others.every(
    (token) => MONTH_FILLERS.has(token) || /^\d{2,4}$/.test(token.replace(/[^0-9]/g, ''))
  )
  return othersAllowed ? detected : null
}

const isActualHeader = (header: string) => /REALISASI|ACTUAL|AKTUAL/.test(header)

type BudgetColumnMap = {
  fieldColumns: Partial<Record<ColumnField, number>>
  planMonths: Record<number, number>
  actualMonths: Record<number, number>
}

function buildColumnMap(headerRow: unknown[]): BudgetColumnMap {
  const fieldColumns: Partial<Record<ColumnField, number>> = {}
  const planMonths: Record<number, number> = {}
  const actualMonths: Record<number, number> = {}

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
    if (!month) return
    if (isActualHeader(header)) {
      if (actualMonths[month] === undefined) actualMonths[month] = index
    } else if (planMonths[month] === undefined) {
      planMonths[month] = index
    }
  })

  return { fieldColumns, planMonths, actualMonths }
}

const isBudgetHeader = (map: BudgetColumnMap) =>
  map.fieldColumns.program !== undefined &&
  (Object.keys(map.planMonths).length >= 8 || Object.keys(map.actualMonths).length >= 8)

const toCellText = (value: unknown): string | null => {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text ? text : null
}

const toCellAmount = (value: unknown): number => {
  if (value instanceof Date) return 0
  const parsed = Math.trunc(Number(value) || 0)
  if (!Number.isFinite(parsed) || parsed < 0) return 0
  return Math.min(parsed, Number.MAX_SAFE_INTEGER)
}

const isTotalRow = (program: string) => /total\s+anggaran/i.test(program) || /^total\b/i.test(program)

/**
 * Baca sheet anggaran (array-of-arrays) menjadi baris rencana + realisasi.
 * Mengembalikan `null` bila header tidak dikenali.
 */
export function parseAnnualPlanBudgetSheet(aoa: unknown[]): ParsedAnnualPlanBudgetSheet | null {
  let headerIndex = -1
  let columnMap: BudgetColumnMap | null = null
  for (let i = 0; i < Math.min(aoa.length, 40); i += 1) {
    const candidate = buildColumnMap((aoa[i] as unknown[]) ?? [])
    if (isBudgetHeader(candidate)) {
      headerIndex = i
      columnMap = candidate
      break
    }
  }
  if (headerIndex === -1 || !columnMap) return null

  // Blok "REKAP" di atas judul "RINCIAN" diabaikan agar anggaran hanya dihitung
  // dari rincian item (mencegah nilai ganda).
  let startIndex = headerIndex + 1
  for (let i = headerIndex + 1; i < aoa.length; i += 1) {
    const text = ((aoa[i] as unknown[]) ?? []).map((cell) => String(cell ?? '').toUpperCase()).join(' ')
    if (text.includes('RINCIAN')) {
      startIndex = i + 1
      break
    }
  }

  const hasPlanColumns = Object.keys(columnMap.planMonths).length > 0
  const hasActualColumns = Object.keys(columnMap.actualMonths).length > 0

  const rows: ParsedAnnualPlanBudgetRow[] = []
  for (let i = startIndex; i < aoa.length; i += 1) {
    const row = (aoa[i] as unknown[]) ?? []
    const read = (index?: number) => (index === undefined ? null : row[index])
    const program = String(read(columnMap.fieldColumns.program) ?? '').trim()
    if (!program) continue
    if (isTotalRow(program)) continue

    const parsedRow: ParsedAnnualPlanBudgetRow = {
      subDivisi: toCellText(read(columnMap.fieldColumns.subDivisi)),
      program,
      volume: toCellText(read(columnMap.fieldColumns.volume)),
      actualVolume: toCellText(read(columnMap.fieldColumns.actualVolume)),
    }

    if (hasPlanColumns) {
      parsedRow.planMonths = Object.entries(columnMap.planMonths).map(([month, columnIndex]) => ({
        month: Number(month),
        amount: toCellAmount(read(columnIndex)),
      }))
    }
    if (hasActualColumns) {
      parsedRow.actualMonths = Object.entries(columnMap.actualMonths).map(([month, columnIndex]) => ({
        month: Number(month),
        amount: toCellAmount(read(columnIndex)),
      }))
    }

    rows.push(parsedRow)
  }

  return { headerIndex, hasPlanColumns, hasActualColumns, rows }
}

/** Resolusi label sub-divisi pada baris Excel ke kode sub-divisi. */
export function resolveBudgetRowDivision(row: ParsedAnnualPlanBudgetRow): AnnualPlanDivisionCode | null {
  return resolveAnnualPlanDivisionFromLabel(row.subDivisi)
}
