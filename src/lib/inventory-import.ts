/**
 * Parser import Excel untuk modul Inventory.
 *
 * Mendukung empat format (auto-detect per sheet):
 *   1. Mutasi stok (ledger In/Out)   — contoh: LAPORAN MODEM DAN ADAPTOR
 *      Header: No | Hari/Tanggal | Kode | Nama | In | Out | Keterangan
 *      Bisa ada beberapa tabel berdampingan dalam satu sheet.
 *
 *   2. Saldo stok harian (stok per hari) — contoh: CEKLIS BARANG GUDANG
 *      Header: No | Nama Barang | Satuan | <tanggal> | <tanggal> | ...
 *      Hanya diambil saldo pada kolom tanggal terakhir tiap barang (stok
 *      terkini setelah dikurangi barang keluar), tanpa riwayat harian.
 *
 *   3. Register aset tetap              — contoh: DATA ASSET 2026
 *      Header: No | Nama Barang | Kode Barang | Unit | Tanggal Pembelian |
 *              Tanggal Pengeluaran | PIC | Lokasi | Ket | Harga
 *      Menghasilkan barang (dengan atribut aset) + mutasi masuk awal.
 *
 *   4. Daftar barang rusak              — contoh: LAPORAN MODEM RUSAK
 *      Header: No | Nama Modem | Keterangan
 *      Menghasilkan daftar unit rusak (nama + alasan), tanpa memengaruhi stok.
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

export type InventoryImportAsset = {
  name: string
  code: string
  unit: string
  quantity: number
  purchaseDate: string | null
  issueDate: string | null
  pic: string
  location: string
  condition: string
  price: number | null
}

export type InventoryImportDamaged = {
  inventoryNo: string
  type: string
  name: string
  reason: string
}

/** Satu titik saldo harian dari format "saldo stok harian". */
export type InventoryImportBalance = {
  itemName: string
  date: string
  value: number
  unit: string
}

export type ParsedImport = {
  movements: InventoryImportMovement[]
  assets: InventoryImportAsset[]
  damaged: InventoryImportDamaged[]
  balances: InventoryImportBalance[]
}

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
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? Math.round(value) : null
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

/**
 * Angka saldo harian boleh 0 (stok habis), jadi berbeda dari parseImportNumber
 * yang menolak nilai <= 0. Mengembalikan null hanya bila sel benar-benar kosong.
 */
function parseBalanceNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '' || value === '-') return null
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? Math.round(value) : null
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
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null
}

function parseImportPrice(value: unknown): number | null {
  if (value === null || value === undefined || value === '' || value === '-') return null
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? Math.round(value) : null
  const text = String(value).trim().replace(/[^\d,-]/g, '')
  if (!text) return null
  let normalized = text
  if (text.includes(',') && text.includes('.')) {
    normalized = text.replace(/\./g, '').replace(',', '')
  } else if (text.includes(',')) {
    normalized = text.replace(',', '')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    normalized = text.replace(/\./g, '')
  }
  const num = Number(normalized)
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null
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
  if (!text || text === '-') return null
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  const local = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/)
  const monthText = text.match(/^(\d{1,2})[- ]?([A-Za-z]{3,})[- ]?(\d{2,4})$/)
  let year: number
  let month: number
  let day: number
  if (iso) {
    year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3])
  } else if (local) {
    day = Number(local[1]); month = Number(local[2]); year = Number(local[3])
    if (year < 100) year += 2000
  } else if (monthText) {
    day = Number(monthText[1])
    const monthNames = ['jan','feb','mar','apr','mei','jun','jul','agu','sep','okt','nov','des']
    const m = monthText[2].toLowerCase().slice(0, 3)
    month = monthNames.indexOf(m) + 1
    year = Number(monthText[3])
    if (month <= 0) return null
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

// ===========================================================================
// 1. FORMAT MUTASI (ledger In/Out) — multi-tabel per sheet
// ===========================================================================

type MovementHeader = {
  row: number
  fields: Array<{ column: number; field: InventoryMovementField }>
}

/** Cari semua blok header mutasi In+Out+Tanggal dalam satu sheet. */
function findAllMovementHeaders(sheet: WorkSheet, utils: XLSX$Utils, rows: unknown[][]): MovementHeader[] {
  const headers: MovementHeader[] = []
  const columnCount = Math.max(0, ...rows.slice(0, 30).map((row) => row.length))
  const maxRow = Math.min(rows.length, 60)

  for (let headerRow = 0; headerRow < maxRow; headerRow++) {
    const fields: Array<{ column: number; field: InventoryMovementField }> = []
    for (let column = 0; column < columnCount; column++) {
      const label = normalizeHeader(cellValue(sheet, utils, headerRow, column))
      const field = mapMovementHeader(label)
      if (field) fields.push({ column, field })
    }
    const hasIn = fields.some((f) => f.field === 'in')
    const hasOut = fields.some((f) => f.field === 'out')
    const hasDate = fields.some((f) => f.field === 'date')
    if (hasIn && hasOut && hasDate) {
      headers.push({ row: headerRow, fields })
    }
  }
  return headers
}

/**
 * Parse satu blok tabel mutasi (dari header tertentu).
 * `currentItem` = nama barang saat ini (dari baris "Nama Item:" sebelumnya).
 */
function parseMovementBlock(
  sheet: WorkSheet,
  utils: XLSX$Utils,
  rows: unknown[][],
  header: MovementHeader,
  nextHeaderRow: number,
  defaultItemName: string
): InventoryImportMovement[] {
  const dateCol = header.fields.find((f) => f.field === 'date')?.column
  const inCol = header.fields.find((f) => f.field === 'in')?.column
  const outCol = header.fields.find((f) => f.field === 'out')?.column
  const codeCol = header.fields.find((f) => f.field === 'code')?.column
  const nameCol = header.fields.find((f) => f.field === 'partyName')?.column
  const noteCol = header.fields.find((f) => f.field === 'note')?.column
  if (dateCol === undefined || inCol === undefined || outCol === undefined) return []

  // Rentang kolom blok ini sampai header berikutnya.
  const minCol = Math.min(...header.fields.map((f) => f.column))
  const maxCol = Math.max(...header.fields.map((f) => f.column)) + 3

  const movements: InventoryImportMovement[] = []
  let currentItem = defaultItemName.trim()

  // Cari nama item di baris di atas header dalam rentang kolom blok ini.
  for (let r = header.row - 1; r >= Math.max(0, header.row - 4); r--) {
    for (let c = minCol; c <= maxCol && c < (rows[r]?.length ?? 0); c++) {
      const val = String(rows[r][c] ?? '').trim()
      if (!val) continue
      if (/NAMA\s*ITEM/i.test(val)) continue
      if (/(^|\s)(NO|HARI|TANGGAL|TGL|KODE|NAMA|IN|OUT|KETERANGAN|TOTAL|SISA|STOK)(\s|$)/i.test(val)) continue
      if (/^\d+$/.test(val)) continue
      if (val.length > 2 && val.length < 80) {
        currentItem = val
        break
      }
    }
    if (currentItem && currentItem !== defaultItemName.trim()) break
  }

  for (let rowIndex = header.row + 1; rowIndex < nextHeaderRow; rowIndex++) {
    const row = rows[rowIndex] ?? []
    const firstCell = String(row[0] ?? '').trim()

    // Cek baris "Nama Item:" di kolom manapun dalam blok ini.
    let itemLabel: string | null = null
    for (let c = minCol; c < Math.min(row.length, maxCol); c++) {
      const cell = String(row[c] ?? '').trim()
      if (/NAMA\s*ITEM/i.test(cell)) {
        const fromThis = extractItemNameFromLabel(cell)
        if (fromThis) {
          itemLabel = fromThis
          break
        }
        const next = row[c + 1]
        const fromNext = extractItemNameFromLabel(next)
        if (fromNext) {
          itemLabel = fromNext
          break
        }
      }
    }
    if (itemLabel) {
      currentItem = itemLabel
      continue
    }

    if (/TOTAL|SISA/i.test(firstCell)) continue

    const date = parseImportDate(cellValue(sheet, utils, rowIndex, dateCol))
    if (!date) continue

    const inQty = parseImportNumber(cellValue(sheet, utils, rowIndex, inCol))
    const outQty = parseImportNumber(cellValue(sheet, utils, rowIndex, outCol))
    if (inQty === null && outQty === null) continue

    const code = codeCol !== undefined ? String(cellValue(sheet, utils, rowIndex, codeCol) ?? '').trim() : ''
    const partyName = nameCol !== undefined ? String(cellValue(sheet, utils, rowIndex, nameCol) ?? '').trim() : ''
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

/** Parse semua tabel mutasi dalam sheet. Nama item diambil dari ringkasan atas bila perlu. */
export function parseInventoryImportSheet(
  sheet: WorkSheet,
  utils: XLSX$Utils,
  sheetName: string
): ParsedImport {
  const empty: ParsedImport = { movements: [], assets: [], damaged: [], balances: [] }
  const rows = utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: null,
    raw: true,
    blankrows: true,
  })
  if (!rows.length) return empty

  // Cek format daftar barang rusak lebih dulu (header khas "Nama Modem").
  const damaged = parseDamagedSheet(sheet, utils, rows, sheetName)
  if (damaged.damaged.length > 0) return damaged

  // Cek format aset lebih dulu (header khas PIC/Lokasi/Harga).
  const asset = parseAssetSheet(sheet, utils, rows)
  if (asset.assets.length > 0) return asset

  // Cek format saldo stok harian.
  const balance = parseStockBalanceSheet(sheet, utils, rows)
  if (balance.balances.length > 0) return balance

  // Fallback ke format mutasi (ledger In/Out).
  const headers = findAllMovementHeaders(sheet, utils, rows)
  if (headers.length === 0) return empty

  const movements: InventoryImportMovement[] = []
  for (let i = 0; i < headers.length; i++) {
    const nextRow = i + 1 < headers.length ? headers[i + 1].row : rows.length
    movements.push(...parseMovementBlock(sheet, utils, rows, headers[i], nextRow, sheetName))
  }

  // Filter mutasi tanpa nama item (baris kosong di tabel tanpa label).
  return { movements: movements.filter((m) => m.itemName.trim() !== ''), assets: [], damaged: [], balances: [] }
}

// ===========================================================================
// 2. FORMAT SALDO STOK HARIAN (Ceklis Barang Gudang)
// ===========================================================================

function parseStockBalanceSheet(
  sheet: WorkSheet,
  utils: XLSX$Utils,
  rows: unknown[][]
): ParsedImport {
  const empty: ParsedImport = { movements: [], assets: [], damaged: [], balances: [] }
  const columnCount = Math.max(0, ...rows.slice(0, 15).map((row) => row.length))
  // Cari baris header: kolom "Nama Barang" + "Satuan".
  let headerRow = -1
  let nameCol = -1
  let unitCol = -1
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    for (let c = 0; c < columnCount; c++) {
      const label = normalizeHeader(cellValue(sheet, utils, r, c))
      if (label === 'NAMA BARANG') nameCol = c
      else if (label === 'SATUAN') unitCol = c
    }
    if (nameCol >= 0 && unitCol >= 0) {
      headerRow = r
      break
    }
  }
  if (headerRow < 0) return empty

  // Kolom tanggal = semua kolom setelah unitCol yang bisa diparse sebagai tanggal.
  const dateColumns: Array<{ col: number; date: string }> = []
  for (let c = unitCol + 1; c < columnCount; c++) {
    const val = cellValue(sheet, utils, headerRow + 1, c) ?? cellValue(sheet, utils, headerRow, c)
    const date = parseImportDate(val)
    if (date) dateColumns.push({ col: c, date })
  }
  if (dateColumns.length < 2) return empty

  const balances: InventoryImportBalance[] = []
  for (let r = headerRow + 2; r < rows.length; r++) {
    const name = String(cellValue(sheet, utils, r, nameCol) ?? '').trim().replace(/\s+/g, ' ')
    if (!name) continue
    if (/TOTAL|REKAP|JUMLAH/i.test(name)) continue

    const unit = String(cellValue(sheet, utils, r, unitCol) ?? '').trim() || 'pcs'
    for (const { col, date } of dateColumns) {
      const stock = parseBalanceNumber(cellValue(sheet, utils, r, col))
      if (stock === null) continue
      balances.push({ itemName: name, date, value: stock, unit })
    }
  }

  return { movements: [], assets: [], damaged: [], balances }
}

/**
 * Ambil saldo terakhir tiap barang dari seluruh sheet, lalu jadikan satu mutasi
 * stok awal (IN) senilai saldo tersebut. Dengan begitu stok akhir = kolom tanggal
 * terakhir (sisa stok terkini) dan daftar mutasi tetap bersih tanpa riwayat harian.
 */
export function buildBalanceMovements(balances: InventoryImportBalance[]): InventoryImportMovement[] {
  const byItem = new Map<string, { name: string; unit: string; points: Array<{ date: string; value: number }> }>()
  for (const row of balances) {
    const name = row.itemName.replace(/\s+/g, ' ').trim()
    if (!name) continue
    const key = name.toLowerCase()
    let entry = byItem.get(key)
    if (!entry) {
      entry = { name, unit: row.unit, points: [] }
      byItem.set(key, entry)
    }
    entry.points.push({ date: row.date, value: row.value })
  }

  const movements: InventoryImportMovement[] = []
  for (const entry of byItem.values()) {
    const last = entry.points
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .pop()
    if (!last || last.value <= 0) continue
    movements.push({ itemName: entry.name, date: last.date, code: '', partyName: '', type: 'IN', quantity: last.value, note: `Saldo ${entry.unit}` })
  }

  return movements
}

// ===========================================================================
// 3. FORMAT REGISTER ASET (Data Asset)
// ===========================================================================

function parseAssetSheet(
  sheet: WorkSheet,
  utils: XLSX$Utils,
  rows: unknown[][]
): ParsedImport {
  const columnCount = Math.max(0, ...rows.slice(0, 10).map((row) => row.length))
  let headerRow = -1
  const cols: Record<string, number> = {}
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    for (let c = 0; c < columnCount; c++) {
      const label = normalizeHeader(cellValue(sheet, utils, r, c))
      if (label === 'NAMA BARANG') cols.name = c
      else if (label === 'KODE BARANG') cols.code = c
      else if (label === 'UNIT') cols.unit = c
      else if (/(TANGGAL PEMBELIAN|TGL BELI)/.test(label)) cols.purchaseDate = c
      else if (/(TANGGAL PENGELUARAN|TGL KELUAR)/.test(label)) cols.issueDate = c
      else if (label === 'PIC') cols.pic = c
      else if (label === 'LOKASI') cols.location = c
      else if (label === 'KET' || label === 'KETERANGAN') cols.condition = c
      else if (label === 'HARGA') cols.price = c
    }
    if (cols.name !== undefined && cols.unit !== undefined && (cols.pic !== undefined || cols.location !== undefined || cols.price !== undefined)) {
      headerRow = r
      break
    }
  }
  if (headerRow < 0) return { movements: [], assets: [], damaged: [], balances: [] }

  const assets: InventoryImportAsset[] = []
  for (let r = headerRow + 1; r < rows.length; r++) {
    const name = String(cellValue(sheet, utils, r, cols.name) ?? '').trim()
    if (!name) continue
    if (/TOTAL|JUMLAH/i.test(name)) continue

    const code = cols.code !== undefined ? String(cellValue(sheet, utils, r, cols.code) ?? '').trim() : ''
    const unitRaw = cols.unit !== undefined ? String(cellValue(sheet, utils, r, cols.unit) ?? '').trim() : '1'
    const quantity = parseImportNumber(unitRaw) ?? 1
    const unit = parseImportNumber(unitRaw) === null ? unitRaw : 'unit'
    const purchaseDate = cols.purchaseDate !== undefined ? parseImportDate(cellValue(sheet, utils, r, cols.purchaseDate)) : null
    const issueDate = cols.issueDate !== undefined ? parseImportDate(cellValue(sheet, utils, r, cols.issueDate)) : null
    const pic = cols.pic !== undefined ? String(cellValue(sheet, utils, r, cols.pic) ?? '').trim() : ''
    const location = cols.location !== undefined ? String(cellValue(sheet, utils, r, cols.location) ?? '').trim() : ''
    const condition = cols.condition !== undefined ? String(cellValue(sheet, utils, r, cols.condition) ?? '').trim() : ''
    const price = cols.price !== undefined ? parseImportPrice(cellValue(sheet, utils, r, cols.price)) : null

    assets.push({
      name,
      code,
      unit: unit || 'pcs',
      quantity: quantity > 0 ? quantity : 1,
      purchaseDate,
      issueDate,
      pic,
      location,
      condition,
      price,
    })
  }

  return { movements: [], assets, damaged: [], balances: [] }
}

// ===========================================================================
// 4. FORMAT DAFTAR BARANG RUSAK (mis. Laporan Modem Rusak)
// ===========================================================================

/**
 * Parse sheet daftar barang rusak.
 * Header: No | Nama Modem | Keterangan  → menghasilkan daftar unit rusak.
 * Sheet ringkasan (header "Type Modem" + "Total") dilewati agar tidak dobel.
 */
function parseDamagedSheet(
  sheet: WorkSheet,
  utils: XLSX$Utils,
  rows: unknown[][],
  sheetName: string
): ParsedImport {
  const columnCount = Math.max(0, ...rows.slice(0, 15).map((row) => row.length))
  let headerRow = -1
  let nameCol = -1
  let summaryCol = -1
  let inventoryNoCol = -1
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    for (let c = 0; c < columnCount; c++) {
      const label = normalizeHeader(cellValue(sheet, utils, r, c))
      if (label === 'NAMA MODEM') nameCol = c
      else if (label === 'TYPE MODEM' || label === 'TIPE MODEM' || label === 'TOTAL MODEM') summaryCol = c
      else if (/^(NO INVENTORY|NOMOR INVENTORY|INVENTORY NO|INVENTORY NUMBER)$/.test(label)) inventoryNoCol = c
    }
    if (nameCol >= 0 || summaryCol >= 0) {
      headerRow = r
      break
    }
  }
  // Hanya proses sheet detail (punya "Nama Modem"); lewati sheet ringkasan.
  if (headerRow < 0 || nameCol < 0) return { movements: [], assets: [], damaged: [], balances: [] }

  let reasonCol = -1
  for (let c = 0; c < columnCount; c++) {
    const label = normalizeHeader(cellValue(sheet, utils, headerRow, c))
    if (/(KETERANGAN|KERUSAKAN|CATATAN)/.test(label)) {
      reasonCol = c
      break
    }
  }

  const damaged: InventoryImportDamaged[] = []
  for (let r = headerRow + 1; r < rows.length; r++) {
    const name = String(cellValue(sheet, utils, r, nameCol) ?? '').trim()
    if (!name) continue
    if (/^(TOTAL|JUMLAH|NAMA MODEM|NO)$/i.test(name)) continue
    const inventoryNo = inventoryNoCol >= 0
      ? String(cellValue(sheet, utils, r, inventoryNoCol) ?? '').trim()
      : ''
    const reason = reasonCol >= 0 ? String(cellValue(sheet, utils, r, reasonCol) ?? '').trim() : ''
    damaged.push({ inventoryNo, type: sheetName.trim(), name, reason })
  }

  return { movements: [], assets: [], damaged, balances: [] }
}
