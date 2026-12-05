import { NextResponse } from 'next/server'
import * as XLSX from 'xlsx'
import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'
import {
  CS_DAILY_REPORT_NUMBER_FIELDS,
  mapCsDailyReportImportHeader,
  parseCsDailyReportImportDate,
  parseCsDailyReportInput,
} from '@/lib/cs-daily-report'
import { ensureCsDailyReportTableOnce } from '@/lib/cs-daily-report-schema'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_IMPORT_ROWS = 3000

type HeaderMap = Array<{ column: number; field: string }>

function valueAt(
  sheet: XLSX.WorkSheet,
  rows: unknown[][],
  row: number,
  column: number,
): unknown {
  const merge = sheet['!merges']?.find(
    (item) =>
      row >= item.s.r &&
      row <= item.e.r &&
      column >= item.s.c &&
      column <= item.e.c,
  )

  if (merge) {
    const anchor = sheet[XLSX.utils.encode_cell(merge.s)]
    return anchor?.v ?? rows[row]?.[column] ?? null
  }

  return rows[row]?.[column] ?? null
}

function findHeaderMap(sheet: XLSX.WorkSheet, rows: unknown[][]) {
  const columnCount = Math.max(0, ...rows.slice(0, 20).map((row) => row.length))

  for (let headerRow = 0; headerRow < Math.min(rows.length, 20); headerRow++) {
    const fields: HeaderMap = []

    for (let column = 0; column < columnCount; column++) {
      const parts: string[] = []
      for (let row = Math.max(0, headerRow - 2); row <= headerRow; row++) {
        const value = valueAt(sheet, rows, row, column)
        if (typeof value === 'string' && value.trim()) parts.push(value.trim())
      }

      const subheader = rows[headerRow + 1]?.[column]
      if (
        typeof subheader === 'string' &&
        ['OPEN', 'CLOSE', 'CLOSED'].includes(subheader.trim().toUpperCase())
      ) {
        parts.push(subheader.trim())
      }

      const field = mapCsDailyReportImportHeader(parts.join(' '))
      if (field) fields.push({ column, field })
    }

    const hasDate = fields.some((item) => item.field === 'date')
    const dataFieldCount = new Set(fields.map((item) => item.field).filter((field) => field !== 'date')).size
    if (hasDate && dataFieldCount >= 2) return { headerRow, fields }
  }

  return null
}

function parseImportNumber(value: unknown, isPercent: boolean) {
  if (value === null || value === undefined || value === '' || value === '-') return 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : Number.NaN

  let text = String(value).trim().replace(/\s|%/g, '')
  if (!text || text === '-') return 0
  if (text.includes(',') && text.includes('.')) {
    text = text.replace(/\./g, '').replace(',', '.')
  } else if (text.includes(',')) {
    text = text.replace(',', '.')
  } else if (!isPercent && /^\d{1,3}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, '')
  }

  const number = Number(text)
  return Number.isFinite(number) ? number : Number.NaN
}

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (
    !canAccessMenu(
      session.user.role,
      'cs-report',
      session.user.position,
      session.user.subdivision,
      session.user.division
    ) ||
    !canMutateMenu(
      session.user.role,
      'cs-report',
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  ) {
    return NextResponse.json({ error: 'Tidak memiliki akses mengimpor laporan CS.' }, { status: 403 })
  }

  try {
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Pilih file Excel terlebih dahulu.' }, { status: 400 })
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'Ukuran file maksimal 10 MB.' }, { status: 413 })
    }
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      return NextResponse.json({ error: 'Gunakan file .xlsx, .xls, atau .csv.' }, { status: 400 })
    }

    const workbook = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: 'buffer', cellDates: true })
    const firstSheetName = workbook.SheetNames[0]
    if (!firstSheetName) return NextResponse.json({ error: 'File tidak memiliki lembar kerja.' }, { status: 400 })
    const sheet = workbook.Sheets[firstSheetName]
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: null,
      raw: true,
      blankrows: true,
    })
    const nonEmptyRowCount = rows.filter((row) => row.some((value) => value !== null && value !== '')).length
    if (nonEmptyRowCount > MAX_IMPORT_ROWS + 20) {
      return NextResponse.json({ error: 'File melebihi batas 3.000 baris.' }, { status: 413 })
    }

    const header = findHeaderMap(sheet, rows)
    if (!header) {
      return NextResponse.json(
        { error: 'Header laporan tidak dikenali. Pastikan file memiliki kolom Tanggal dan kolom data laporan CS.' },
        { status: 400 },
      )
    }

    await ensureCsDailyReportTableOnce()

    const dateColumn = header.fields.find((item) => item.field === 'date')?.column
    if (dateColumn === undefined) {
      return NextResponse.json({ error: 'Kolom Tanggal tidak ditemukan.' }, { status: 400 })
    }

    const result = { imported: 0, duplicates: 0, failed: 0, errors: [] as string[] }
    const numberFields = new Set<string>(CS_DAILY_REPORT_NUMBER_FIELDS)
    const dataRows = rows.slice(header.headerRow + 1)

    for (let index = 0; index < dataRows.length; index++) {
      const rowNumber = header.headerRow + index + 2
      const rawDate = dataRows[index]?.[dateColumn]
      if (rawDate === null || rawDate === undefined || rawDate === '') continue

      const date = parseCsDailyReportImportDate(rawDate)
      const input: Record<string, unknown> = { date }

      for (const { column, field } of header.fields) {
        if (field === 'date') continue
        const worksheetRow = header.headerRow + index + 1
        const cell = sheet[XLSX.utils.encode_cell({ r: worksheetRow, c: column })]
        const cellValue = dataRows[index]?.[column]
        if (field === 'notes') {
          input.notes = cellValue === null || cellValue === undefined ? '' : String(cellValue).trim()
        } else if (numberFields.has(field)) {
          const isPercent = field.endsWith('Percent')
          const value = isPercent && typeof cell?.v === 'number' && String(cell.z ?? '').includes('%')
            ? cell.v * 100
            : cellValue
          input[field] = parseImportNumber(value, isPercent)
        }
      }

      const parsed = date ? parseCsDailyReportInput(input) : null
      if (!parsed) {
        result.failed++
        if (result.errors.length < 5) result.errors.push(`Baris ${rowNumber}: tanggal atau nilai tidak valid.`)
        continue
      }

      try {
        const inserted = await prisma.$queryRaw<Array<{ date: string }>>`
          INSERT INTO "CsDailyReport" (
            "date", "totalChat", "totalCalls", "paymentLink", "productInquiry",
            "passwordChange", "issue", "dataChange", "dismantleOpen", "dismantleClose",
            "psbOpen", "psbClose", "telegramPsbPercent", "operationalFormPercent",
            "notes", "createdById"
          )
          VALUES (
            CAST(${parsed.date} AS DATE), ${parsed.totalChat}, ${parsed.totalCalls},
            ${parsed.paymentLink}, ${parsed.productInquiry}, ${parsed.passwordChange},
            ${parsed.issue}, ${parsed.dataChange}, ${parsed.dismantleOpen}, ${parsed.dismantleClose},
            ${parsed.psbOpen}, ${parsed.psbClose}, ${parsed.telegramPsbPercent},
            ${parsed.operationalFormPercent}, ${parsed.notes}, ${session.user.id}
          )
          ON CONFLICT ("date") DO NOTHING
          RETURNING to_char("date", 'YYYY-MM-DD') AS "date"
        `

        if (inserted.length) result.imported++
        else result.duplicates++
      } catch {
        result.failed++
        if (result.errors.length < 5) result.errors.push(`Baris ${rowNumber}: gagal disimpan.`)
      }
    }

    const message = `Import selesai. Berhasil: ${result.imported}, duplikat dilewati: ${result.duplicates}, gagal: ${result.failed}.`
    return NextResponse.json({ ...result, message })
  } catch (error) {
    console.error('Import laporan CS gagal:', error)
    return NextResponse.json({ error: 'File gagal diproses. Pastikan format Excel valid.' }, { status: 400 })
  }
}
