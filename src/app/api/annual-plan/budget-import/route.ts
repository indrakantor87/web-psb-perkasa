import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuMutation } from '@/lib/access-server'
import { resolveAnnualPlanDivisionFromLabel } from '@/lib/annual-plan-divisions'
import { importAnnualPlanBudget, type AnnualPlanBudgetItemInput } from '@/lib/annual-plan-service'
import { detectAnnualPlanYear } from '@/lib/annual-plan-year'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

type ColumnField = 'subDivisi' | 'program' | 'volume'

// Kolom yang dikenali pada format file anggaran (mis. "Anggaran Master_Plan...").
const FIELD_ALIASES: Array<{ field: ColumnField; keys: string[] }> = [
  { field: 'subDivisi', keys: ['SUB DIVISI', 'SUB-DIVISI', 'SUBDIVISI', 'DIVISI', 'SUB DIV'] },
  { field: 'program', keys: ['PROGRAM / KEGIATAN', 'PROGRAM/KEGIATAN', 'PROGRAM', 'KEGIATAN', 'PROGRAM KEGIATAN'] },
  { field: 'volume', keys: ['QTT / VOLUME', 'QTT/VOLUME', 'QTT', 'VOLUME', 'QTY', 'KUANTITAS'] },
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

const MONTH_FILLERS = new Set(['ANGGARAN', 'BULAN', 'RENCANA', 'PLAN', 'BIAYA', 'TOTAL', 'NO'])

const normalizeHeader = (value: unknown) =>
  typeof value === 'string' ? value.trim().toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ') : ''

/** Deteksi kolom bulan (mis. "Jan 2027", "Februari", "BULAN MAR"). */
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

type BudgetColumnMap = {
  fieldColumns: Partial<Record<ColumnField, number>>
  monthColumns: Record<number, number>
}

function buildColumnMap(headerRow: unknown[]): BudgetColumnMap {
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

const isBudgetHeader = (map: BudgetColumnMap) =>
  map.fieldColumns.program !== undefined && Object.keys(map.monthColumns).length >= 8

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
    let columnMap: BudgetColumnMap | null = null
    for (let i = 0; i < Math.min(aoa.length, 40); i += 1) {
      const candidate = buildColumnMap(aoa[i] ?? [])
      if (isBudgetHeader(candidate)) {
        headerIndex = i
        columnMap = candidate
        break
      }
    }

    if (headerIndex === -1 || !columnMap) {
      return NextResponse.json(
        { error: 'Header tidak dikenali. Pastikan terdapat kolom "Program / Kegiatan" dan kolom bulan (Jan–Des).' },
        { status: 400 }
      )
    }

    // Blok "REKAP" di atas judul "RINCIAN" diabaikan agar anggaran hanya dihitung
    // dari rincian item (mencegah nilai ganda).
    let startIndex = headerIndex + 1
    for (let i = headerIndex + 1; i < aoa.length; i += 1) {
      const text = (aoa[i] ?? []).map((cell) => String(cell ?? '').toUpperCase()).join(' ')
      if (text.includes('RINCIAN')) {
        startIndex = i + 1
        break
      }
    }

    const rows: AnnualPlanBudgetItemInput[] = []
    let skipped = 0

    for (let i = startIndex; i < aoa.length; i += 1) {
      const row = aoa[i] ?? []
      const read = (index?: number) => (index === undefined ? null : row[index])
      const program = String(read(columnMap.fieldColumns.program) ?? '').trim()
      if (!program) continue
      if (/total\s+anggaran/i.test(program) || /^total\b/i.test(program)) continue

      const division = resolveAnnualPlanDivisionFromLabel(read(columnMap.fieldColumns.subDivisi))
      if (!division) {
        skipped += 1
        continue
      }

      const months = Object.entries(columnMap.monthColumns).map(([month, columnIndex]) => ({
        month: Number(month),
        amount: toCellAmount(read(columnIndex)),
      }))

      rows.push({
        year: targetYear,
        division,
        program,
        volume: toCellText(read(columnMap.fieldColumns.volume)),
        months: months.length > 0 ? months : undefined,
      })
    }

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Tidak ada baris rincian anggaran yang dapat diimpor.' }, { status: 400 })
    }

    const result = await importAnnualPlanBudget(targetYear, rows, { replace })
    return NextResponse.json({
      ok: result.ok,
      fail: result.fail,
      skipped,
      total: rows.length,
      year: targetYear,
      detectedYear,
    })
  } catch (error) {
    console.error('Failed to import annual plan budget:', error)
    return NextResponse.json({ error: 'Gagal mengimpor rincian anggaran' }, { status: 500 })
  }
}
