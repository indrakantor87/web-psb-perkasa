import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuMutation } from '@/lib/access-server'
import { importAnnualPlanEvents, type AnnualPlanEventInput } from '@/lib/annual-plan-service'
import { detectAnnualPlanYear } from '@/lib/annual-plan-year'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type ColumnField =
  | 'no'
  | 'bulan'
  | 'minggu'
  | 'kategori'
  | 'nama'
  | 'lokasi'
  | 'tujuan'
  | 'biaya'
  | 'logistik'
  | 'targetLeads'
  | 'targetClosing'
  | 'realisasiLeads'
  | 'realisasiClosing'
  | 'pic'
  | 'statusPersiapan'
  | 'tanggalEvent'
  | 'catatan'

const FIELD_ALIASES: Array<{ field: ColumnField; keys: string[] }> = [
  { field: 'no', keys: ['NO', 'NOMOR', 'NO.'] },
  { field: 'bulan', keys: ['BULAN', 'MONTH'] },
  { field: 'minggu', keys: ['MINGGU', 'WEEK', 'PEKAN'] },
  { field: 'kategori', keys: ['KATEGORI', 'CATEGORY', 'JENIS'] },
  { field: 'nama', keys: ['NAMA EVENT', 'NAMA KEGIATAN', 'EVENT', 'KEGIATAN', 'NAMA'] },
  { field: 'lokasi', keys: ['LOKASI', 'TEMPAT', 'VENUE', 'LOCATION'] },
  { field: 'tujuan', keys: ['TUJUAN', 'PURPOSE', 'GOAL', 'TARGET SASARAN'] },
  { field: 'biaya', keys: ['BIAYA', 'ANGGARAN', 'BUDGET', 'COST'] },
  { field: 'logistik', keys: ['LOGISTIK', 'LOGISTICS', 'KEBUTUHAN', 'PERLENGKAPAN'] },
  { field: 'targetLeads', keys: ['TARGET LEADS', 'TARGET LEAD', 'LEADS', 'TARGET PROSPEK'] },
  { field: 'targetClosing', keys: ['TARGET CLOSING', 'TARGET CLOSE', 'TARGET PENJUALAN'] },
  { field: 'realisasiLeads', keys: ['REALISASI LEADS', 'REAL LEADS', 'LEADS REALISASI'] },
  { field: 'realisasiClosing', keys: ['REALISASI CLOSING', 'REAL CLOSING', 'CLOSING REALISASI'] },
  { field: 'pic', keys: ['PIC', 'PENANGGUNG JAWAB', 'PENANGGUNGJAWAB'] },
  { field: 'statusPersiapan', keys: ['STATUS PERSIAPAN', 'STATUS', 'PROGRESS', 'STATUS KEGIATAN'] },
  { field: 'tanggalEvent', keys: ['TANGGAL EVENT', 'TANGGAL', 'TGL EVENT', 'TGL', 'DATE'] },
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
  return map.nama !== undefined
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
        { error: 'Header tidak dikenali. Pastikan terdapat kolom "Nama Event" atau "Kegiatan".' },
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

    const toCellDate = (value: unknown): string | null => {
      if (value instanceof Date && !Number.isNaN(value.getTime())) {
        const yearPart = value.getUTCFullYear()
        const monthPart = String(value.getUTCMonth() + 1).padStart(2, '0')
        const dayPart = String(value.getUTCDate()).padStart(2, '0')
        return `${yearPart}-${monthPart}-${dayPart}`
      }
      return toCellText(value)
    }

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

    const rows: AnnualPlanEventInput[] = []
    for (let i = headerIndex + 1; i < aoa.length; i += 1) {
      const row = aoa[i] ?? []
      const read = (index?: number) => (index === undefined ? null : row[index])
      const nama = String(read(columnMap.nama) ?? '').trim()
      if (!nama) continue

      rows.push({
        year: targetYear,
        no: toCellInt(read(columnMap.no)),
        bulan: toCellMonth(read(columnMap.bulan)),
        minggu: toCellText(read(columnMap.minggu)),
        kategori: toCellText(read(columnMap.kategori)),
        nama,
        lokasi: toCellText(read(columnMap.lokasi)),
        tujuan: toCellText(read(columnMap.tujuan)),
        biaya: toCellMoney(read(columnMap.biaya)),
        logistik: toCellText(read(columnMap.logistik)),
        targetLeads: toCellInt(read(columnMap.targetLeads)),
        targetClosing: toCellInt(read(columnMap.targetClosing)),
        realisasiLeads: toCellInt(read(columnMap.realisasiLeads)),
        realisasiClosing: toCellInt(read(columnMap.realisasiClosing)),
        pic: toCellText(read(columnMap.pic)),
        statusPersiapan: toCellText(read(columnMap.statusPersiapan)),
        tanggalEvent: toCellDate(read(columnMap.tanggalEvent)),
        catatan: toCellText(read(columnMap.catatan)),
      })
    }

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Tidak ada baris data yang dapat diimpor.' }, { status: 400 })
    }

    const result = await importAnnualPlanEvents(targetYear, rows, { replace })
    return NextResponse.json({ ...result, total: rows.length, year: targetYear, detectedYear })
  } catch (error) {
    console.error('Failed to import annual plan events:', error)
    return NextResponse.json({ error: 'Gagal mengimpor data kalender event' }, { status: 500 })
  }
}
