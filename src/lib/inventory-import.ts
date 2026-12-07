/**
 * Parser import Excel untuk laporan stok barang (format ledger per item).
 *
 * Format file yang didukung (sesuai laporan harian stok yang dikirim ke grup):
 *   Baris "Nama Item: <nama barang>" (opsional, bila tidak ada pakai nama sheet)
 *   Header: No | Hari/Tanggal | Kode | Nama | In | Out | Keterangan
 *   Baris data
 *   Baris "TOTAL SISA" (diabaikan)
 *
 * Satu file bisa memuat banyak tabel barang (dibatasi dengan "Nama Item:")
 * dan/atau banyak sheet.
 */

import type { XLSX$Utils, WorkSheet } from 'xlsx'

export type InventoryImportMovement = {
  itemName: string
  date: string
  code: string
  partyName: string
  type: 'IN' | 'OUT'
  quantity: number
  note: string
}

type HeaderMap = Array<{ column: number; field: InventoryMovementField }>

type InventoryMovementField = 'date' | 'code' | 'partyName' | 'in' | 'out' | 'note'

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9/]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function mapMovementHeader(label: string): InventoryMovementField | null {
  if (!label) return null
  if (/(HARI|TANGGAL|TGL|DATE)/.test(label)) return 'date'
  if (label === 'KODE') return 'code'
  if (label === 'NAMA') return 'partyName'
  if (label === 'IN' || /(MASUK|STOK MASUK)/.test(label)) return 'in'
  if (label === 'OUT' || /(KELUAR|STOK KELUAR)/.test(label)) return 'out'
  if (/(KETERANGAN|CATATAN|NOTE|NOTES)/.test(label)) return 'note'
  return null
}

function cellValue(sheet: WorkSheet, utils: XLSX$Utils, row: number, column: number): unknown {
  const merge = sheet['!merges']?.find(
    (item) =>
      row >= item.s.r &&
      row <= item.e.r &&
      column >= item.s.c &&
      column <= item.e.c
  )
  if (merge) {
    const anchor = sheet[utils.encode_cell(merge.s)]
    return anchor?.v ?? null
  }
  const cell = sheet[utils.encode_cell({ r: row, c: column })]
  return cell?.v ?? null
}

function parseImportNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '' || value === '-') return null
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : null
  let text = String(value).trim().replace(/[^\d,-]/g, '')
  if (!text) return null
  if (text.includes(',') && text.includes('.')) {
    text = text.replace(/\./g, '').replace(',', '.')
  } else if (text.includes(',')) {
    text = text.replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, '')
  }
  const num = Number(text)
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null
}

function parseImportDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const yyyy = value.getFullYear()
    const mm = String(value.getMonth() + 1).padStart(2, '0')
    const dd = String(value.getDate()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd}`
  }
  if (typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 2958465) {
    const date = new Date(Math.round((value - 25569) * 86400 * 1000))
    if (Number.isNaN(date.getTime())) return null
    const yyyy = date.getFullYear()
    const mm = String(date.getMonth() + 1).padStart(2, '0')
    const dd = String(date.getDate()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd}`
  }
  const text = String(value ?? '').trim()
  if (!text) return null
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  const local = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/)
  let year: number
  let month: number
  let day: number
  if (iso) {
    year = Number(iso[1])
    month = Number(iso[2])
    day = Number(iso[3])
  } else if (local) {
    day = Number(local[1])
    month = Number(local[2])
    year = Number(local[3])
    if (year < 100) year += 2000
  } else {
    return null
  }
  const date = new Date(year, month - 1, day)
  if (
    !Number.isFinite(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null
  }
  const mm = String(month).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  return `${year}-${mm}-${dd}`
}

/** Normalisasi nama barang dari label "Nama Item: ..." atau sel nama item. */
export function extractItemNameFromLabel(value: unknown): string | null {
  const text = String(value ?? '').trim()
  if (!text) return null
  const match = text.match(/NAMA\s*ITEM\s*[:\-]?\s*(.+)/i)
  if (match) {
    const name = match[1].trim()
    return name || null
  }
  return text || null
}

/**
 * Mendeteksi baris header tabel mutasi (harus ada kolom In dan Out).
 * Mengembalikan indeks baris dan peta kolom, atau null bila tidak ketemu.
 */
export function findMovementHeader(
  sheet: WorkSheet,
  utils: XLSX$Utils,
  rows: unknown[][]
): { row: number; fields: HeaderMap } | null {
  const columnCount = Math.max(0, ...rows.slice(0, 25).map((row) => row.length))
  for (let headerRow = 0; headerRow < Math.min(rows.length, 40); headerRow++) {
    const fields: HeaderMap = []
    for (let column = 0; column < columnCount; column++) {
      const label = normalizeHeader(cellValue(sheet, utils, headerRow, column))
      const field = mapMovementHeader(label)
      if (field) fields.push({ column, field })
    }
    const hasIn = fields.some((f) => f.field === 'in')
    const hasOut = fields.some((f) => f.field === 'out')
    const hasDate = fields.some((f) => f.field === 'date')
    if (hasIn && hasOut && hasDate) return { row: headerRow, fields }
  }
  return null
}

/**
 * Memindai sheet dan mengembalikan daftar mutasi yang berhasil diparse.
 * Mendukung banyak tabel barang dalam satu sheet (dibatasi baris "Nama Item:").
 */
export function parseInventoryImportSheet(
  sheet: WorkSheet,
  utils: XLSX$Utils,
  sheetName: string
): InventoryImportMovement[] {
  const rows = utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: null,
    raw: true,
    blankrows: true,
  })
  if (!rows.length) return []

  const movements: InventoryImportMovement[] = []
  const header = findMovementHeader(sheet, utils, rows)
  if (!header) return movements

  const dateCol = header.fields.find((f) => f.field === 'date')?.column
  const inCol = header.fields.find((f) => f.field === 'in')?.column
  const outCol = header.fields.find((f) => f.field === 'out')?.column
  const codeCol = header.fields.find((f) => f.field === 'code')?.column
  const nameCol = header.fields.find((f) => f.field === 'partyName')?.column
  const noteCol = header.fields.find((f) => f.field === 'note')?.column
  if (dateCol === undefined || inCol === undefined || outCol === undefined) return movements

  let currentItem = sheetName.trim()

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex] ?? []
    const firstCell = String(row[0] ?? '').trim()

    // Cek apakah baris ini mendeklarasikan nama item baru.
    if (/NAMA\s*ITEM/i.test(firstCell)) {
      const fromFirst = extractItemNameFromLabel(firstCell)
      if (fromFirst) {
        currentItem = fromFirst
        continue
      }
      const nextCell = row[1]
      const fromNext = extractItemNameFromLabel(nextCell)
      if (fromNext) {
        currentItem = fromNext
        continue
      }
    }

    // Lewati baris header dan baris TOTAL.
    if (rowIndex <= header.row) continue
    if (/TOTAL|SISA/.test(firstCell.toUpperCase())) continue

    const date = parseImportDate(cellValue(sheet, utils, rowIndex, dateCol))
    if (!date) continue

    const inQty = parseImportNumber(cellValue(sheet, utils, rowIndex, inCol))
    const outQty = parseImportNumber(cellValue(sheet, utils, rowIndex, outCol))
    if (inQty === null && outQty === null) continue

    const code = codeCol !== undefined ? String(cellValue(sheet, utils, rowIndex, codeCol) ?? '').trim() : ''
    const partyName =
      nameCol !== undefined ? String(cellValue(sheet, utils, rowIndex, nameCol) ?? '').trim() : ''
    const note = noteCol !== undefined ? String(cellValue(sheet, utils, rowIndex, noteCol) ?? '').trim() : ''

    if (inQty !== null) {
      movements.push({
        itemName: currentItem,
        date,
        code: code === '-' ? '' : code,
        partyName: partyName === '-' ? '' : partyName,
        type: 'IN',
        quantity: inQty,
        note,
      })
    }
    if (outQty !== null) {
      movements.push({
        itemName: currentItem,
        date,
        code: code === '-' ? '' : code,
        partyName: partyName === '-' ? '' : partyName,
        type: 'OUT',
        quantity: outQty,
        note,
      })
    }
  }

  return movements
}
