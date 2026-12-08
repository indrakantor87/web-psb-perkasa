/**
 * Aturan & validasi modul GA Inventory (master barang, mutasi stok, permintaan).
 * Dipakai bersama oleh API route dan test agar perilaku konsisten.
 */

import { jakartaDayKey } from '@/lib/jakarta-time'

/** Batas jumlah baris mutasi/permintaan yang dikembalikan endpoint daftar. */
export const INVENTORY_LIST_LIMIT = 500

export const INVENTORY_MOVEMENT_TYPES = ['IN', 'OUT'] as const
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number]

export const INVENTORY_REQUEST_STATUSES = ['OPEN', 'DONE', 'CANCEL'] as const
export type InventoryRequestStatus = (typeof INVENTORY_REQUEST_STATUSES)[number]

export const INVENTORY_REQUEST_STATUS_LABELS: Record<InventoryRequestStatus, string> = {
  OPEN: 'Menunggu Diproses',
  DONE: 'Selesai',
  CANCEL: 'Dibatalkan',
}

export const INVENTORY_DEFAULT_UNIT = 'pcs'
export const INVENTORY_MAX_QUANTITY = 1_000_000

export type InventoryCategoryInput = { name: string }
export type InventoryItemInput = {
  code: string
  name: string
  unit: string
  categoryId: number | null
  minStock: number
  notes: string
  pic: string
  location: string
  condition: string
  purchaseDate: string | null
  issueDate: string | null
  price: number | null
  needsTracking: boolean
}

/** Status tracking per-unit barang yang ditempatkan di lapangan. */
export const INVENTORY_DEPLOYMENT_STATUSES = [
  'GUDANG',
  'SIAP_KELUAR',
  'DALAM_PERJALANAN',
  'TERPASANG',
  'DALAM_PERBAIKAN',
  'DIPINJAM',
  'HILANG_RUSAK',
] as const
export type InventoryDeploymentStatus = (typeof INVENTORY_DEPLOYMENT_STATUSES)[number]

export const INVENTORY_DEPLOYMENT_STATUS_LABELS: Record<InventoryDeploymentStatus, string> = {
  GUDANG: 'Di Gudang',
  SIAP_KELUAR: 'Siap Keluar',
  DALAM_PERJALANAN: 'Dalam Perjalanan',
  TERPASANG: 'Terpasang / Digunakan',
  DALAM_PERBAIKAN: 'Dalam Perbaikan',
  DIPINJAM: 'Dipinjam',
  HILANG_RUSAK: 'Hilang / Rusak',
}

export type InventoryDeploymentInput = {
  itemId: number
  inventoryNo: string
  status: InventoryDeploymentStatus
  currentHolder: string
  currentLocation: string
  latitude: number | null
  longitude: number | null
  deployedToRef: string
  notes: string
}

export type InventoryDeploymentStatusUpdate = {
  status: InventoryDeploymentStatus
  holder: string
  location: string
  latitude: number | null
  longitude: number | null
  note: string
}
/** Pola No. Inventory per jenis barang (mis. Modem → MDM-{0000}). */
export type InventoryNumberFormatInput = {
  jenis: string
  pattern: string
  nextNumber: number
}
export type InventoryMovementInput = {
  itemId: number
  type: InventoryMovementType
  quantity: number
  date: string
  code: string
  partyName: string
  note: string
  // Daftar No. Inventory spesifik untuk Stok Keluar barang tracking (opsional).
  inventoryNos?: string[]
}
export type InventoryRequestInput = {
  itemId: number
  quantity: number
  requesterName: string
  requesterDivision: string
  note: string
}

export function isInventoryMovementType(value: unknown): value is InventoryMovementType {
  return (INVENTORY_MOVEMENT_TYPES as readonly string[]).includes(String(value ?? '').trim().toUpperCase())
}

export function isInventoryRequestStatus(value: unknown): value is InventoryRequestStatus {
  return (INVENTORY_REQUEST_STATUSES as readonly string[]).includes(String(value ?? '').trim().toUpperCase())
}

export function isInventoryDeploymentStatus(value: unknown): value is InventoryDeploymentStatus {
  return (INVENTORY_DEPLOYMENT_STATUSES as readonly string[]).includes(String(value ?? '').trim().toUpperCase())
}

function toPositiveInt(value: unknown): number | null {
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  const rounded = Math.floor(num)
  if (rounded < 0 || rounded > INVENTORY_MAX_QUANTITY) return null
  return rounded
}

/** Tanggal kalender (YYYY-MM-DD) tanpa bagian waktu. */
export function isEmptyOrValidInventoryDate(value: unknown): value is string {
  const text = String(value ?? '').trim()
  if (!text) return false
  const parsed = new Date(`${text}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text
}

export function parseInventoryCategoryInput(input: unknown): InventoryCategoryInput | null {
  if (!input || typeof input !== 'object') return null
  const value = input as Record<string, unknown>
  const name = String(value.name ?? '').trim()
  if (!name || name.length > 120) return null
  return { name }
}

/** Token yang dikenali pada pola No. Inventory. */
export const INVENTORY_NUMBER_TOKENS = ['{0000}', '{YYYY}', '{MM}', '{JENIS}'] as const

export function parseInventoryNumberFormatInput(input: unknown): InventoryNumberFormatInput | null {
  if (!input || typeof input !== 'object') return null
  const value = input as Record<string, unknown>

  const jenis = String(value.jenis ?? '').trim()
  if (!jenis || jenis.length > 80) return null

  const pattern = String(value.pattern ?? '').trim()
  if (!pattern || pattern.length > 80) return null
  // Pola wajib memuat token nomor urut agar tiap barang memperoleh nomor berbeda.
  if (!/\{0+\}/.test(pattern)) return null
  // Tolak token tak dikenal agar salah ketik tidak lolos diam-diam.
  const stripped = pattern.replace(/\{(0+|YYYY|MM|JENIS)\}/g, '')
  if (stripped.includes('{') || stripped.includes('}')) return null

  const nextNumber = toPositiveInt(value.nextNumber ?? 1)
  if (nextNumber === null || nextNumber <= 0) return null

  return { jenis, pattern, nextNumber }
}

/**
 * Susun No. Inventory dari pola. Nomor urut mengisi token `{0000}`
 * (jumlah digit mengikuti jumlah nol). Tanggal memakai zona Asia/Jakarta.
 */
export function buildInventoryNumber(
  pattern: string,
  jenis: string,
  nextNumber: number,
  date: Date = new Date()
): string {
  const dayKey = jakartaDayKey(date)
  const [year, month] = dayKey.split('-')
  const code = jenis.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  const sequence = Math.max(1, Math.floor(Number(nextNumber) || 1))

  return pattern
    .replace(/\{JENIS\}/g, () => code || 'ITEM')
    .replace(/\{YYYY\}/g, () => year || '')
    .replace(/\{MM\}/g, () => month || '')
    .replace(/\{(0+)\}/g, (_match, zeros: string) => String(sequence).padStart(zeros.length, '0'))
}

function parseOptionalDate(value: unknown): string | null {
  const text = String(value ?? '').trim()
  if (!text || text === '-') return null
  return isEmptyOrValidInventoryDate(text) ? text : null
}

function parseOptionalPrice(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? Math.round(value) : null
  const text = String(value).trim().replace(/[^\d,-]/g, '')
  if (!text) return null
  let normalized = text
  if (text.includes(',') && text.includes('.')) {
    normalized = text.replace(/\./g, '').replace(',', '.')
  } else if (text.includes(',')) {
    normalized = text.replace(',', '')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    normalized = text.replace(/\./g, '')
  }
  const num = Number(normalized)
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null
}

export function parseInventoryItemInput(input: unknown): InventoryItemInput | null {
  if (!input || typeof input !== 'object') return null
  const value = input as Record<string, unknown>

  const code = String(value.code ?? '').trim()
  const name = String(value.name ?? '').trim()
  if (!code || code.length > 60) return null
  if (!name || name.length > 160) return null

  const unitRaw = String(value.unit ?? '').trim() || INVENTORY_DEFAULT_UNIT
  if (unitRaw.length > 24) return null

  const minStock = toPositiveInt(value.minStock ?? 0)
  if (minStock === null) return null

  let categoryId: number | null = null
  if (value.categoryId !== null && value.categoryId !== undefined && String(value.categoryId).trim() !== '') {
    const parsed = Number(value.categoryId)
    if (!Number.isInteger(parsed) || parsed <= 0) return null
    categoryId = parsed
  }

  const notes = String(value.notes ?? '')
  if (notes.length > 500) return null

  const pic = String(value.pic ?? '').trim()
  if (pic.length > 120) return null
  const location = String(value.location ?? '').trim()
  if (location.length > 160) return null
  const condition = String(value.condition ?? '').trim()
  if (condition.length > 120) return null

  const purchaseDate = parseOptionalDate(value.purchaseDate)
  const issueDate = parseOptionalDate(value.issueDate)
  const price = parseOptionalPrice(value.price)
  const needsTracking = value.needsTracking === true || value.needsTracking === 'true' || value.needsTracking === 1 || value.needsTracking === '1'

  return { code, name, unit: unitRaw, categoryId, minStock, notes, pic, location, condition, purchaseDate, issueDate, price, needsTracking }
}

export function parseInventoryMovementInput(input: unknown): InventoryMovementInput | null {
  if (!input || typeof input !== 'object') return null
  const value = input as Record<string, unknown>

  const itemId = Number(value.itemId)
  if (!Number.isInteger(itemId) || itemId <= 0) return null

  const type = String(value.type ?? '').trim().toUpperCase()
  if (!isInventoryMovementType(type)) return null

  const quantity = toPositiveInt(value.quantity)
  if (quantity === null || quantity <= 0) return null

  const date = String(value.date ?? '').trim() || jakartaDayKey(new Date())
  if (!isEmptyOrValidInventoryDate(date)) return null

  const code = String(value.code ?? '').trim()
  if (code.length > 60) return null

  const partyName = String(value.partyName ?? '').trim()
  if (partyName.length > 120) return null

  const note = String(value.note ?? '')
  if (note.length > 500) return null

  // Daftar No. Inventory untuk Stok Keluar barang tracking (opsional).
  let inventoryNos: string[] | undefined
  if (Array.isArray(value.inventoryNos)) {
    inventoryNos = value.inventoryNos
      .map((v) => String(v ?? '').trim())
      .filter((v) => v.length > 0)
    if (inventoryNos.length === 0) inventoryNos = undefined
  }

  const result: InventoryMovementInput = { itemId, type, quantity, date, code, partyName, note }
  if (inventoryNos) result.inventoryNos = inventoryNos
  return result
}

export function parseInventoryRequestInput(input: unknown): InventoryRequestInput | null {
  if (!input || typeof input !== 'object') return null
  const value = input as Record<string, unknown>

  const itemId = Number(value.itemId)
  if (!Number.isInteger(itemId) || itemId <= 0) return null

  const quantity = toPositiveInt(value.quantity)
  if (quantity === null || quantity <= 0) return null

  const requesterName = String(value.requesterName ?? '').trim()
  if (!requesterName || requesterName.length > 120) return null

  const requesterDivision = String(value.requesterDivision ?? '').trim()
  if (requesterDivision.length > 120) return null

  const note = String(value.note ?? '')
  if (note.length > 500) return null

  return { itemId, quantity, requesterName, requesterDivision, note }
}

/**
 * Saldo stok dihitung dari mutasi: total IN dikurangi total OUT.
 * Nilai boleh negatif bila data tidak konsisten agar tetap terlihat.
 */
export function computeInventoryStock(
  movements: Array<{ type: string; quantity: number | string }>
): number {
  return movements.reduce((total, movement) => {
    const quantity = Number(movement.quantity) || 0
    const type = String(movement.type ?? '').trim().toUpperCase()
    if (type === 'IN') return total + quantity
    if (type === 'OUT') return total - quantity
    return total
  }, 0)
}

/** Normalisasi baris numerik dari PostgreSQL (mis. BIGINT/string) ke number. */
export function normalizeInventoryRow<T extends Record<string, unknown>>(
  row: T,
  numberKeys: readonly string[]
): T {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      numberKeys.includes(key) ? Number(value ?? 0) : value,
    ])
  ) as T
}

function parseOptionalCoordinate(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  return num
}

export function parseInventoryDeploymentInput(input: unknown): InventoryDeploymentInput | null {
  if (!input || typeof input !== 'object') return null
  const value = input as Record<string, unknown>

  const itemId = Number(value.itemId)
  if (!Number.isInteger(itemId) || itemId <= 0) return null

  const inventoryNo = String(value.inventoryNo ?? '').trim()
  if (inventoryNo.length > 80) return null

  const statusRaw = String(value.status ?? '').trim().toUpperCase()
  const status = isInventoryDeploymentStatus(statusRaw) ? statusRaw : 'GUDANG'

  const currentHolder = String(value.currentHolder ?? '').trim()
  if (currentHolder.length > 160) return null
  const currentLocation = String(value.currentLocation ?? '').trim()
  if (currentLocation.length > 200) return null

  const latitude = parseOptionalCoordinate(value.latitude)
  const longitude = parseOptionalCoordinate(value.longitude)

  const deployedToRef = String(value.deployedToRef ?? '').trim()
  if (deployedToRef.length > 160) return null
  const notes = String(value.notes ?? '')
  if (notes.length > 500) return null

  return {
    itemId,
    inventoryNo,
    status,
    currentHolder,
    currentLocation,
    latitude,
    longitude,
    deployedToRef,
    notes,
  }
}

export function parseInventoryDeploymentStatusUpdate(input: unknown): InventoryDeploymentStatusUpdate | null {
  if (!input || typeof input !== 'object') return null
  const value = input as Record<string, unknown>

  const statusRaw = String(value.status ?? '').trim().toUpperCase()
  if (!isInventoryDeploymentStatus(statusRaw)) return null

  const holder = String(value.holder ?? '').trim()
  if (holder.length > 160) return null
  const location = String(value.location ?? '').trim()
  if (location.length > 200) return null

  const latitude = parseOptionalCoordinate(value.latitude)
  const longitude = parseOptionalCoordinate(value.longitude)

  const note = String(value.note ?? '')
  if (note.length > 500) return null

  return { status: statusRaw, holder, location, latitude, longitude, note }
}
