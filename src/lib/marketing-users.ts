import { prisma } from '@/lib/prisma'

export type MarketingUserOption = {
  id: number
  name: string
  username: string
}

export const INVALID_MARKETING_LABEL = 'Marketing Tidak Valid'
export const EMPTY_MARKETING_LABEL = 'Belum Diisi'

export function normalizeMarketingName(value: unknown) {
  return String(value ?? '').trim().replace(/\s+/g, ' ')
}

export function marketingNameKey(value: unknown) {
  return normalizeMarketingName(value).toLowerCase()
}

export function isMarketingOwnerMatch(recordOwner: unknown, sessionOwner: unknown) {
  const sessionKey = marketingNameKey(sessionOwner)
  return Boolean(sessionKey) && sessionKey === marketingNameKey(recordOwner)
}

export function isSyntheticMarketingLabel(value: unknown) {
  const normalized = marketingNameKey(value)
  return normalized === marketingNameKey(INVALID_MARKETING_LABEL) || normalized === marketingNameKey(EMPTY_MARKETING_LABEL)
}

export function toDisplayMarketingName(value: unknown) {
  const normalized = normalizeMarketingName(value)
  if (!normalized || isSyntheticMarketingLabel(normalized)) return ''
  return normalized
}

export async function getMarketingUsers(): Promise<MarketingUserOption[]> {
  const users = await prisma.user.findMany({
    where: { role: 'MARKETING' },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, username: true },
  })

  const deduped = new Map<string, MarketingUserOption>()
  for (const user of users) {
    const normalizedName = normalizeMarketingName(user.name)
    if (!normalizedName) continue
    const key = marketingNameKey(normalizedName)
    if (!deduped.has(key)) {
      deduped.set(key, {
        id: user.id,
        name: normalizedName,
        username: user.username,
      })
    }
  }

  return Array.from(deduped.values())
}

export async function getMarketingNameMap() {
  const users = await getMarketingUsers()
  return new Map(users.map((user) => [marketingNameKey(user.name), user.name]))
}

export async function resolveMarketingName(value: unknown) {
  const normalized = normalizeMarketingName(value)
  if (!normalized) return null

  const nameMap = await getMarketingNameMap()
  return nameMap.get(marketingNameKey(normalized)) ?? null
}

/** Peta nama marketing (key ternormalisasi) → id user, untuk notifikasi per-user. */
export async function getMarketingUserIdMap() {
  const users = await getMarketingUsers()
  return new Map(users.map((user) => [marketingNameKey(user.name), user.id]))
}

/**
 * Peta nama marketing (key ternormalisasi) → nomor WA, bersumber dari data HR
 * (kolom `Employee.phone`). Nama ganda memakai entri pertama yang memiliki nomor.
 */
export async function getMarketingWhatsappMap() {
  const employees = await prisma.employee.findMany({
    where: { phone: { not: null } },
    select: { name: true, phone: true },
  })
  const map = new Map<string, string>()
  for (const employee of employees) {
    const key = marketingNameKey(employee.name)
    const phone = String(employee.phone ?? '').trim()
    if (!key || !phone || map.has(key)) continue
    map.set(key, phone)
  }
  return map
}

/** Ubah daftar nama marketing menjadi daftar id user unik (hanya yang cocok). */
export async function resolveMarketingUserIds(values: unknown[]) {
  const idMap = await getMarketingUserIdMap()
  const ids = new Set<number>()
  for (const value of values) {
    const key = marketingNameKey(value)
    if (!key) continue
    const id = idMap.get(key)
    if (id) ids.add(id)
  }
  return Array.from(ids)
}

export function toCanonicalMarketingLabel(value: unknown, nameMap: Map<string, string>) {
  const normalized = normalizeMarketingName(value)
  if (!normalized) return EMPTY_MARKETING_LABEL
  return nameMap.get(marketingNameKey(normalized)) ?? INVALID_MARKETING_LABEL
}

export function toDashboardMarketingLabel(value: unknown, nameMap: Map<string, string>) {
  const normalized = normalizeMarketingName(value)
  if (!normalized) return EMPTY_MARKETING_LABEL
  return nameMap.get(marketingNameKey(normalized)) ?? normalized
}

export type TroubleTicketMarketing = {
  marketingName: string | null
  marketingPhone: string | null
}

/** Normalisasi nomor telepon menjadi digit berawalan 62 (untuk pencocokan lintas modul). */
function normalizePhoneKey(value: unknown) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('62')) return digits
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  return digits
}

/**
 * Resolusi nama & nomor WA marketing untuk baris Trouble Ticket dengan
 * mencocokkan ke data PSB (`Ticket`): cocokkan nomor WA pelanggan lebih dulu,
 * lalu fallback ke nama pelanggan. Nomor WA marketing diambil dari data HR
 * (`Employee.phone`). Baris tanpa kecocokan bernilai null agar UI menampilkan "-".
 */
export async function resolveTroubleTicketMarketing(
  rows: Array<{ id: number; waNumber?: unknown; customerName?: unknown }>,
): Promise<Map<number, TroubleTicketMarketing>> {
  const result = new Map<number, TroubleTicketMarketing>()
  if (rows.length === 0) return result

  const tickets = await prisma.ticket
    .findMany({
      where: { marketingName: { not: '' } },
      select: { customerName: true, phoneNumber: true, marketingName: true },
    })
    .catch(() => [])

  const byPhone = new Map<string, string>()
  const byName = new Map<string, string>()
  for (const ticket of tickets) {
    const marketingName = toDisplayMarketingName(ticket.marketingName)
    if (!marketingName) continue
    const phoneKey = normalizePhoneKey(ticket.phoneNumber)
    if (phoneKey && !byPhone.has(phoneKey)) byPhone.set(phoneKey, marketingName)
    const nameKey = marketingNameKey(ticket.customerName)
    if (nameKey && !byName.has(nameKey)) byName.set(nameKey, marketingName)
  }

  const waMap = await getMarketingWhatsappMap().catch(() => new Map<string, string>())

  for (const row of rows) {
    const phoneKey = normalizePhoneKey(row.waNumber)
    const nameKey = marketingNameKey(row.customerName)
    const marketingName = (phoneKey ? byPhone.get(phoneKey) : undefined) || (nameKey ? byName.get(nameKey) : undefined) || null
    result.set(row.id, {
      marketingName,
      marketingPhone: marketingName ? waMap.get(marketingNameKey(marketingName)) ?? null : null,
    })
  }

  return result
}
