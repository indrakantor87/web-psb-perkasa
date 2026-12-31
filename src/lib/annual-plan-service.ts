import { prisma } from '@/lib/prisma'
import { ensureAnnualPlanTables } from '@/lib/annual-plan-schema'
import {
  ANNUAL_PLAN_DIVISION_CODES,
  ANNUAL_PLAN_DIVISIONS,
  getAnnualPlanDivisionMeta,
  isAnnualPlanDivision,
} from '@/lib/annual-plan-divisions'
import type { AnnualPlanDivisionCode } from '@/lib/annual-plan-divisions'

export {
  ANNUAL_PLAN_DIVISIONS,
  ANNUAL_PLAN_DIVISION_CODES,
  getAnnualPlanDivisionMeta,
  isAnnualPlanDivision,
}
export type { AnnualPlanDivisionCode }

export type AnnualPlanMonthTarget = {
  month: number
  target: number
  budget: number
  note: string | null
}

export type AnnualPlanConfigDto = {
  year: number
  division: AnnualPlanDivisionCode
  annualTarget: number
  annualBudget: number
  note: string | null
  months: AnnualPlanMonthTarget[]
}

export type AnnualPlanConfigInput = {
  year: number
  division: AnnualPlanDivisionCode
  annualTarget: number
  annualBudget?: number
  note?: string | null
  months?: Array<{ month: number; target: number; budget?: number; note?: string | null }>
}

/** Bagi nilai tahunan secara merata ke 12 bulan (sisa dibagikan ke bulan awal). */
function distributeEvenly(total: number): number[] {
  const safe = Math.max(0, Math.trunc(total) || 0)
  const base = Math.floor(safe / 12)
  const remainder = safe - base * 12
  return Array.from({ length: 12 }, (_, index) => base + (index < remainder ? 1 : 0))
}

export async function getAnnualPlanConfig(
  year: number,
  division: AnnualPlanDivisionCode
): Promise<AnnualPlanConfigDto> {
  await ensureAnnualPlanTables()

  const configRows = await prisma.$queryRawUnsafe<
    Array<{ annualTarget: number; annualBudget: number | string; note: string | null }>
  >(
    `SELECT "annualTarget", "annualBudget", note FROM psb_plan_config WHERE year = $1 AND division = $2 LIMIT 1`,
    year,
    division
  )
  const config = configRows[0]
  const annualTarget = Number(config?.annualTarget ?? 0)
  const annualBudget = Number(config?.annualBudget ?? 0)

  const monthRows = await prisma.$queryRawUnsafe<
    Array<{ month: number; target: number; budget: number | string; note: string | null }>
  >(
    `SELECT month, target, budget, note FROM psb_plan_target_months
      WHERE year = $1 AND division = $2
      ORDER BY month ASC`,
    year,
    division
  )

  const targetFallback = distributeEvenly(annualTarget)
  const budgetFallback = distributeEvenly(annualBudget)

  const months: AnnualPlanMonthTarget[] = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1
    const found = monthRows.find((row) => Number(row.month) === month)
    return {
      month,
      target: found ? Number(found.target ?? 0) : targetFallback[index],
      budget: found ? Number(found.budget ?? 0) : budgetFallback[index],
      note: found?.note ?? null,
    }
  })

  return { year, division, annualTarget, annualBudget, note: config?.note ?? null, months }
}

export async function saveAnnualPlanConfig(input: AnnualPlanConfigInput): Promise<AnnualPlanConfigDto> {
  await ensureAnnualPlanTables()

  const year = Math.trunc(input.year)
  const division = input.division
  const annualTarget = Math.max(0, Math.trunc(Number(input.annualTarget) || 0))
  const annualBudget = Math.max(0, Math.trunc(Number(input.annualBudget) || 0))
  const note = input.note ? String(input.note).trim() || null : null

  await prisma.$executeRawUnsafe(
    `INSERT INTO psb_plan_config (year, division, "annualTarget", "annualBudget", note, "updatedAt")
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (year, division) DO UPDATE
       SET "annualTarget" = EXCLUDED."annualTarget",
           "annualBudget" = EXCLUDED."annualBudget",
           note = EXCLUDED.note,
           "updatedAt" = NOW()`,
    year,
    division,
    annualTarget,
    annualBudget,
    note
  )

  const targetDefaults = distributeEvenly(annualTarget)
  const budgetDefaults = distributeEvenly(annualBudget)
  const rawMonths =
    input.months && input.months.length > 0
      ? input.months
      : targetDefaults.map((target, index) => ({
          month: index + 1,
          target,
          budget: budgetDefaults[index],
          note: null as string | null,
        }))

  for (const item of rawMonths) {
    const month = Math.max(1, Math.min(12, Math.trunc(Number(item.month) || 0)))
    const target = Math.max(0, Math.trunc(Number(item.target) || 0))
    const budget = Math.max(0, Math.trunc(Number(item.budget) || 0))
    const monthNote = item.note ? String(item.note).trim() || null : null
    await prisma.$executeRawUnsafe(
      `INSERT INTO psb_plan_target_months (year, division, month, target, budget, note, "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (year, division, month) DO UPDATE
         SET target = EXCLUDED.target,
             budget = EXCLUDED.budget,
             note = EXCLUDED.note,
             "updatedAt" = NOW()`,
      year,
      division,
      month,
      target,
      budget,
      monthNote
    )
  }

  // Bila sub-divisi sudah memiliki rincian anggaran, anggaran bulanan/tahunan
  // selalu diturunkan dari rincian (bukan dari input manual).
  const budgetItemRows = await prisma.$queryRawUnsafe<Array<{ count: number }>>(
    `SELECT COUNT(*)::int AS count FROM psb_plan_budget_items WHERE year = $1 AND division = $2`,
    year,
    division
  )
  if (Number(budgetItemRows[0]?.count ?? 0) > 0) {
    await syncDivisionBudgetFromItems(year, division)
  }

  return getAnnualPlanConfig(year, division)
}

// ---------------------------------------------------------------------------
// Peta Target Desa (khusus sub-divisi Penjualan)
// ---------------------------------------------------------------------------

export type AnnualPlanDesaMonthTarget = {
  month: number
  target: number
}

export type AnnualPlanDesaDto = {
  id: number
  year: number
  kecamatan: string
  namaDesa: string
  statusArea: string | null
  statusPerijinan: string | null
  picPerijinan: string | null
  deadlineIjin: string | null
  statusJaringan: string | null
  targetOpenMonth: number | null
  estimasiPotensiKK: number
  catatan: string | null
  latitude: number | null
  longitude: number | null
  months: AnnualPlanDesaMonthTarget[]
}

export type AnnualPlanDesaInput = {
  id?: number | null
  year: number
  kecamatan: string
  namaDesa: string
  statusArea?: string | null
  statusPerijinan?: string | null
  picPerijinan?: string | null
  deadlineIjin?: string | null
  statusJaringan?: string | null
  targetOpenMonth?: number | null
  estimasiPotensiKK?: number
  catatan?: string | null
  latitude?: number | null
  longitude?: number | null
  months?: Array<{ month: number; target: number }>
}

type AnnualPlanDesaRow = {
  id: number
  year: number
  kecamatan: string
  namaDesa: string
  statusArea: string | null
  statusPerijinan: string | null
  picPerijinan: string | null
  deadlineIjin: string | null
  statusJaringan: string | null
  targetOpenMonth: number | null
  estimasiPotensiKK: number
  catatan: string | null
  latitude: number | string | null
  longitude: number | string | null
}

function emptyDesaMonths(): AnnualPlanDesaMonthTarget[] {
  return Array.from({ length: 12 }, (_, index) => ({ month: index + 1, target: 0 }))
}

function normalizeDesaMonths(
  raw: Array<{ month: number; target: number }> | undefined
): AnnualPlanDesaMonthTarget[] {
  const base = emptyDesaMonths()
  if (!raw || raw.length === 0) return base
  for (const item of raw) {
    const month = Math.max(1, Math.min(12, Math.trunc(Number(item.month) || 0)))
    const target = Math.max(0, Math.trunc(Number(item.target) || 0))
    const found = base.find((entry) => entry.month === month)
    if (found) found.target = target
  }
  return base
}

function trimOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text ? text : null
}

function toSafeInt(value: unknown): number {
  const parsed = Math.trunc(Number(value) || 0)
  if (!Number.isFinite(parsed)) return 0
  // Batasi ke rentang INTEGER PostgreSQL agar nilai ekstrem (mis. sel tanggal)
  // tidak menyebabkan error "out of range for type integer".
  return Math.max(0, Math.min(2147483647, parsed))
}

/** Menerima `YYYY-MM-DD` atau `DD/MM/YYYY` lalu menormalkan ke ISO date. */
function normalizeDateInput(value: unknown): string | null {
  const text = trimOrNull(value)
  if (!text) return null
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text)
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
  }
  const dmy = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(text)
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  }
  return null
}

/** Bulan target open jualan (1–12); nilai di luar rentang / kosong dianggap belum ditentukan. */
function toSafeMonth(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Math.trunc(Number(value) || 0)
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 12) return null
  return parsed
}

/** Normalisasi koordinat (Float) — kembalikan null bila kosong/di luar rentang valid. */
function toSafeCoord(value: unknown, kind: 'lat' | 'lng'): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return null
  const limit = kind === 'lat' ? 90 : 180
  if (Math.abs(parsed) > limit) return null
  return parsed
}

export async function listAnnualPlanDesa(year: number): Promise<AnnualPlanDesaDto[]> {
  await ensureAnnualPlanTables()

  const desaRows = await prisma.$queryRawUnsafe<AnnualPlanDesaRow[]>(
    `SELECT id, year, kecamatan, "namaDesa", "statusArea", "statusPerijinan", "picPerijinan",
            to_char("deadlineIjin", 'YYYY-MM-DD') AS "deadlineIjin", "statusJaringan",
            "targetOpenMonth", "estimasiPotensiKK", catatan, latitude, longitude
       FROM psb_plan_desa
      WHERE year = $1
      ORDER BY kecamatan ASC, "namaDesa" ASC`,
    year
  )

  const monthRows = await prisma.$queryRawUnsafe<Array<{ desaId: number; month: number; target: number }>>(
    `SELECT m."desaId", m.month, m.target
       FROM psb_plan_desa_months m
       JOIN psb_plan_desa d ON d.id = m."desaId"
      WHERE d.year = $1`,
    year
  )

  return desaRows.map((row) => ({
    id: Number(row.id),
    year: Number(row.year),
    kecamatan: String(row.kecamatan ?? ''),
    namaDesa: String(row.namaDesa ?? ''),
    statusArea: row.statusArea ?? null,
    statusPerijinan: row.statusPerijinan ?? null,
    picPerijinan: row.picPerijinan ?? null,
    deadlineIjin: row.deadlineIjin ?? null,
    statusJaringan: row.statusJaringan ?? null,
    targetOpenMonth: toSafeMonth(row.targetOpenMonth),
    estimasiPotensiKK: Number(row.estimasiPotensiKK ?? 0),
    catatan: row.catatan ?? null,
    latitude: toSafeCoord(row.latitude, 'lat'),
    longitude: toSafeCoord(row.longitude, 'lng'),
    months: normalizeDesaMonths(
      monthRows
        .filter((entry) => Number(entry.desaId) === Number(row.id))
        .map((entry) => ({ month: Number(entry.month), target: Number(entry.target) }))
    ),
  }))
}

async function replaceDesaMonths(desaId: number, months: Array<{ month: number; target: number }>) {
  await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_desa_months WHERE "desaId" = $1`, desaId)
  for (const item of months) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO psb_plan_desa_months ("desaId", month, target, "updatedAt")
       VALUES ($1, $2, $3, NOW())`,
      desaId,
      item.month,
      item.target
    )
  }
}

export async function saveAnnualPlanDesa(input: AnnualPlanDesaInput): Promise<AnnualPlanDesaDto> {
  await ensureAnnualPlanTables()

  const year = Math.trunc(input.year)
  const kecamatan = String(input.kecamatan ?? '').trim()
  const namaDesa = String(input.namaDesa ?? '').trim()
  if (!kecamatan) throw new Error('Kecamatan wajib diisi')
  if (!namaDesa) throw new Error('Nama desa wajib diisi')

  const statusArea = trimOrNull(input.statusArea)
  const statusPerijinan = trimOrNull(input.statusPerijinan)
  const picPerijinan = trimOrNull(input.picPerijinan)
  const deadlineIjin = normalizeDateInput(input.deadlineIjin)
  const statusJaringan = trimOrNull(input.statusJaringan)
  const targetOpenMonth = toSafeMonth(input.targetOpenMonth)
  const estimasiPotensiKK = toSafeInt(input.estimasiPotensiKK)
  const catatan = trimOrNull(input.catatan)
  const latitude = toSafeCoord(input.latitude, 'lat')
  const longitude = toSafeCoord(input.longitude, 'lng')
  // Hanya tulis koordinat bila field-nya memang dikirim (agar impor Excel tidak
  // menghapus koordinat yang sudah tersimpan sebelumnya).
  const coordProvided = input.latitude !== undefined || input.longitude !== undefined
  const months = normalizeDesaMonths(input.months)

  let id = input.id ? Math.trunc(input.id) : 0

  if (id > 0) {
    await prisma.$executeRawUnsafe(
      `UPDATE psb_plan_desa
          SET kecamatan = $1, "namaDesa" = $2, "statusArea" = $3, "statusPerijinan" = $4,
              "picPerijinan" = $5, "deadlineIjin" = $6, "statusJaringan" = $7,
              "targetOpenMonth" = $8, "estimasiPotensiKK" = $9, catatan = $10, "updatedAt" = NOW()
        WHERE id = $11 AND year = $12`,
      kecamatan,
      namaDesa,
      statusArea,
      statusPerijinan,
      picPerijinan,
      deadlineIjin,
      statusJaringan,
      targetOpenMonth,
      estimasiPotensiKK,
      catatan,
      id,
      year
    )
  } else {
    const inserted = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `INSERT INTO psb_plan_desa
         (year, kecamatan, "namaDesa", "statusArea", "statusPerijinan", "picPerijinan",
          "deadlineIjin", "statusJaringan", "targetOpenMonth", "estimasiPotensiKK", catatan,
          latitude, longitude)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id`,
      year,
      kecamatan,
      namaDesa,
      statusArea,
      statusPerijinan,
      picPerijinan,
      deadlineIjin,
      statusJaringan,
      targetOpenMonth,
      estimasiPotensiKK,
      catatan,
      latitude,
      longitude
    )
    id = Number(inserted[0]?.id ?? 0)
  }

  if (coordProvided && id > 0) {
    await updateAnnualPlanDesaCoord(year, id, latitude, longitude)
  }

  await replaceDesaMonths(id, months)

  const all = await listAnnualPlanDesa(year)
  const saved = all.find((entry) => entry.id === id)
  if (!saved) throw new Error('Gagal menyimpan data desa')
  return saved
}

export async function deleteAnnualPlanDesa(year: number, id: number): Promise<void> {
  await ensureAnnualPlanTables()
  const desaId = Math.trunc(id)
  await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_desa_months WHERE "desaId" = $1`, desaId)
  await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_desa WHERE id = $1 AND year = $2`, desaId, year)
}

export type AnnualPlanDesaCoordRow = {
  id: number
  kecamatan: string
  namaDesa: string
  latitude: number | null
  longitude: number | null
}

/** Daftar desa ringkas (id, kecamatan, nama desa, koordinat) untuk keperluan geocoding. */
export async function listAnnualPlanDesaCoords(year: number): Promise<AnnualPlanDesaCoordRow[]> {
  await ensureAnnualPlanTables()
  const rows = await prisma.$queryRawUnsafe<AnnualPlanDesaRow[]>(
    `SELECT id, year, kecamatan, "namaDesa", "statusArea", "statusPerijinan", "picPerijinan",
            to_char("deadlineIjin", 'YYYY-MM-DD') AS "deadlineIjin", "statusJaringan",
            "targetOpenMonth", "estimasiPotensiKK", catatan, latitude, longitude
       FROM psb_plan_desa
      WHERE year = $1
      ORDER BY kecamatan ASC, "namaDesa" ASC`,
    Math.trunc(year)
  )
  return rows.map((row) => ({
    id: Number(row.id),
    kecamatan: String(row.kecamatan ?? ''),
    namaDesa: String(row.namaDesa ?? ''),
    latitude: toSafeCoord(row.latitude, 'lat'),
    longitude: toSafeCoord(row.longitude, 'lng'),
  }))
}

/** Simpan koordinat hasil geocoding / koreksi manual untuk satu desa. */
export async function updateAnnualPlanDesaCoord(
  year: number,
  id: number,
  latitude: number | null,
  longitude: number | null
): Promise<void> {
  await ensureAnnualPlanTables()
  await prisma.$executeRawUnsafe(
    `UPDATE psb_plan_desa
        SET latitude = $1, longitude = $2, "updatedAt" = NOW()
      WHERE id = $3 AND year = $4`,
    toSafeCoord(latitude, 'lat'),
    toSafeCoord(longitude, 'lng'),
    Math.trunc(id),
    Math.trunc(year)
  )
}

/**
 * Impor massal peta target desa dari file Excel.
 * `mode=replace` akan menghapus seluruh data desa tahun terkait sebelum impor.
 */
export async function importAnnualPlanDesa(
  year: number,
  rows: AnnualPlanDesaInput[],
  options: { replace?: boolean } = {}
): Promise<{ ok: number; fail: number }> {
  await ensureAnnualPlanTables()

  const targetYear = Math.trunc(year)
  if (options.replace) {
    await prisma.$executeRawUnsafe(
      `DELETE FROM psb_plan_desa_months WHERE "desaId" IN (SELECT id FROM psb_plan_desa WHERE year = $1)`,
      targetYear
    )
    await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_desa WHERE year = $1`, targetYear)
  }

  const existing = await prisma.$queryRawUnsafe<Array<{ id: number; kecamatan: string; namaDesa: string }>>(
    `SELECT id, kecamatan, "namaDesa" FROM psb_plan_desa WHERE year = $1`,
    targetYear
  )
  const keyOf = (kecamatan: string, namaDesa: string) =>
    `${kecamatan.trim().toLowerCase()}||${namaDesa.trim().toLowerCase()}`
  const existingMap = new Map(existing.map((row) => [keyOf(row.kecamatan, row.namaDesa), Number(row.id)]))

  let ok = 0
  let fail = 0

  for (const row of rows) {
    const kecamatan = String(row.kecamatan ?? '').trim()
    const namaDesa = String(row.namaDesa ?? '').trim()
    if (!kecamatan || !namaDesa) {
      fail += 1
      continue
    }
    try {
      const matchedId = existingMap.get(keyOf(kecamatan, namaDesa)) ?? 0
      await saveAnnualPlanDesa({ ...row, id: matchedId > 0 ? matchedId : null, year: targetYear })
      ok += 1
    } catch (error) {
      console.error('Import desa row failed:', error)
      fail += 1
    }
  }

  return { ok, fail }
}

// ---------------------------------------------------------------------------
// Rincian anggaran per sub-divisi (program/kegiatan)
// ---------------------------------------------------------------------------

export type AnnualPlanBudgetItemMonth = { month: number; amount: number }

export type AnnualPlanBudgetItemDto = {
  id: number
  year: number
  division: AnnualPlanDivisionCode
  program: string
  volume: string | null
  sortOrder: number
  months: AnnualPlanBudgetItemMonth[]
  total: number
}

export type AnnualPlanBudgetItemInput = {
  id?: number | null
  year: number
  division: AnnualPlanDivisionCode
  program: string
  volume?: string | null
  sortOrder?: number
  months?: Array<{ month: number; amount: number }>
}

function emptyBudgetMonths(): AnnualPlanBudgetItemMonth[] {
  return Array.from({ length: 12 }, (_, index) => ({ month: index + 1, amount: 0 }))
}

function normalizeBudgetMonths(raw?: Array<{ month: number; amount: number }>): AnnualPlanBudgetItemMonth[] {
  const base = emptyBudgetMonths()
  if (!raw || raw.length === 0) return base
  for (const item of raw) {
    const month = Math.max(1, Math.min(12, Math.trunc(Number(item.month) || 0)))
    const amount = toSafeInt(item.amount)
    const found = base.find((entry) => entry.month === month)
    if (found) found.amount = amount
  }
  return base
}

export async function listAnnualPlanBudgetItems(
  year: number,
  division: AnnualPlanDivisionCode
): Promise<AnnualPlanBudgetItemDto[]> {
  await ensureAnnualPlanTables()

  const targetYear = Math.trunc(year)
  const itemRows = await prisma.$queryRawUnsafe<
    Array<{ id: number; program: string; volume: string | null; sortOrder: number }>
  >(
    `SELECT id, program, volume, "sortOrder"
       FROM psb_plan_budget_items
      WHERE year = $1 AND division = $2
      ORDER BY "sortOrder" ASC, id ASC`,
    targetYear,
    division
  )
  if (itemRows.length === 0) return []

  const monthRows = await prisma.$queryRawUnsafe<Array<{ itemId: number; month: number; amount: number | string }>>(
    `SELECT m."itemId", m.month, m.amount
       FROM psb_plan_budget_item_months m
       JOIN psb_plan_budget_items i ON i.id = m."itemId"
      WHERE i.year = $1 AND i.division = $2`,
    targetYear,
    division
  )

  return itemRows.map((item) => {
    const months = normalizeBudgetMonths(
      monthRows
        .filter((entry) => Number(entry.itemId) === Number(item.id))
        .map((entry) => ({ month: Number(entry.month), amount: Number(entry.amount ?? 0) }))
    )
    return {
      id: Number(item.id),
      year: targetYear,
      division,
      program: String(item.program ?? ''),
      volume: item.volume ?? null,
      sortOrder: Number(item.sortOrder ?? 0),
      months,
      total: months.reduce((sum, entry) => sum + entry.amount, 0),
    }
  })
}

/** Simpan (insert/update) satu item rincian anggaran beserta nominal bulannya. */
async function upsertAnnualPlanBudgetItem(input: AnnualPlanBudgetItemInput): Promise<number> {
  const year = Math.trunc(input.year)
  const division = input.division
  const program = String(input.program ?? '').trim()
  if (!program) throw new Error('Nama program wajib diisi')

  const volume = trimOrNull(input.volume)
  const months = normalizeBudgetMonths(input.months)
  const hasSortOrder = Number.isFinite(Number(input.sortOrder))

  let id = input.id ? Math.trunc(input.id) : 0

  if (id > 0) {
    const current = await prisma.$queryRawUnsafe<Array<{ sortOrder: number }>>(
      `SELECT "sortOrder" FROM psb_plan_budget_items WHERE id = $1 AND year = $2 AND division = $3 LIMIT 1`,
      id,
      year,
      division
    )
    const sortOrder = hasSortOrder ? Math.trunc(Number(input.sortOrder)) : Number(current[0]?.sortOrder ?? 0)
    await prisma.$executeRawUnsafe(
      `UPDATE psb_plan_budget_items
          SET program = $1, volume = $2, "sortOrder" = $3, "updatedAt" = NOW()
        WHERE id = $4 AND year = $5 AND division = $6`,
      program,
      volume,
      sortOrder,
      id,
      year,
      division
    )
  } else {
    let sortOrder = hasSortOrder ? Math.trunc(Number(input.sortOrder)) : 0
    if (!hasSortOrder) {
      const maxRows = await prisma.$queryRawUnsafe<Array<{ max: number | null }>>(
        `SELECT MAX("sortOrder")::int AS max FROM psb_plan_budget_items WHERE year = $1 AND division = $2`,
        year,
        division
      )
      sortOrder = Number(maxRows[0]?.max ?? -1) + 1
    }
    const inserted = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `INSERT INTO psb_plan_budget_items (year, division, program, volume, "sortOrder")
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      year,
      division,
      program,
      volume,
      sortOrder
    )
    id = Number(inserted[0]?.id ?? 0)
  }

  await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_budget_item_months WHERE "itemId" = $1`, id)
  for (const entry of months) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO psb_plan_budget_item_months ("itemId", month, amount, "updatedAt")
       VALUES ($1, $2, $3, NOW())`,
      id,
      entry.month,
      entry.amount
    )
  }

  return id
}

/**
 * Selaraskan anggaran bulanan & tahunan sub-divisi dengan total rincian item.
 * Nilai `budget` pada `psb_plan_target_months` dan `annualBudget` pada
 * `psb_plan_config` selalu diturunkan dari rincian agar konsisten.
 */
export async function syncDivisionBudgetFromItems(
  year: number,
  division: AnnualPlanDivisionCode
): Promise<void> {
  const targetYear = Math.trunc(year)
  const items = await listAnnualPlanBudgetItems(targetYear, division)
  const totals = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, amount: 0 }))
  for (const item of items) {
    for (const entry of item.months) {
      totals[entry.month - 1].amount += entry.amount
    }
  }
  const annualTotal = totals.reduce((sum, entry) => sum + entry.amount, 0)

  for (const entry of totals) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO psb_plan_target_months (year, division, month, target, budget, "updatedAt")
       VALUES ($1, $2, $3, 0, $4, NOW())
       ON CONFLICT (year, division, month) DO UPDATE
         SET budget = EXCLUDED.budget, "updatedAt" = NOW()`,
      targetYear,
      division,
      entry.month,
      entry.amount
    )
  }

  await prisma.$executeRawUnsafe(
    `INSERT INTO psb_plan_config (year, division, "annualTarget", "annualBudget", "updatedAt")
     VALUES ($1, $2, 0, $3, NOW())
     ON CONFLICT (year, division) DO UPDATE
       SET "annualBudget" = EXCLUDED."annualBudget", "updatedAt" = NOW()`,
    targetYear,
    division,
    annualTotal
  )
}

export async function saveAnnualPlanBudgetItem(
  input: AnnualPlanBudgetItemInput
): Promise<AnnualPlanBudgetItemDto> {
  await ensureAnnualPlanTables()
  const id = await upsertAnnualPlanBudgetItem(input)
  await syncDivisionBudgetFromItems(input.year, input.division)
  const all = await listAnnualPlanBudgetItems(input.year, input.division)
  const saved = all.find((entry) => entry.id === id)
  if (!saved) throw new Error('Gagal menyimpan rincian anggaran')
  return saved
}

export async function deleteAnnualPlanBudgetItem(
  year: number,
  division: AnnualPlanDivisionCode,
  id: number
): Promise<void> {
  await ensureAnnualPlanTables()
  const itemId = Math.trunc(id)
  await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_budget_item_months WHERE "itemId" = $1`, itemId)
  await prisma.$executeRawUnsafe(
    `DELETE FROM psb_plan_budget_items WHERE id = $1 AND year = $2 AND division = $3`,
    itemId,
    Math.trunc(year),
    division
  )
  await syncDivisionBudgetFromItems(year, division)
}

/**
 * Impor massal rincian anggaran dari file Excel.
 * `mode=replace` menghapus seluruh rincian tahun terkait sebelum impor.
 */
export async function importAnnualPlanBudget(
  year: number,
  rows: AnnualPlanBudgetItemInput[],
  options: { replace?: boolean } = {}
): Promise<{ ok: number; fail: number; skipped: number }> {
  await ensureAnnualPlanTables()

  const targetYear = Math.trunc(year)
  if (options.replace) {
    await prisma.$executeRawUnsafe(
      `DELETE FROM psb_plan_budget_item_months WHERE "itemId" IN (SELECT id FROM psb_plan_budget_items WHERE year = $1)`,
      targetYear
    )
    await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_budget_items WHERE year = $1`, targetYear)
  }

  const existing = await prisma.$queryRawUnsafe<
    Array<{ id: number; division: string; program: string; volume: string | null }>
  >(`SELECT id, division, program, volume FROM psb_plan_budget_items WHERE year = $1`, targetYear)

  const keyOf = (division: string, program: string, volume: string | null) =>
    `${division}||${program.trim().toLowerCase()}||${(volume ?? '').trim().toLowerCase()}`
  const existingMap = new Map(
    existing.map((row) => [keyOf(String(row.division), String(row.program), row.volume), Number(row.id)])
  )

  const touched = new Set<AnnualPlanDivisionCode>()
  let ok = 0
  let fail = 0
  let skipped = 0
  let order = 0

  for (const row of rows) {
    const program = String(row.program ?? '').trim()
    if (!program) {
      skipped += 1
      continue
    }
    try {
      const matchedId = existingMap.get(keyOf(row.division, program, row.volume ?? null)) ?? 0
      await upsertAnnualPlanBudgetItem({
        ...row,
        id: matchedId > 0 ? matchedId : null,
        year: targetYear,
        sortOrder: order,
      })
      order += 1
      touched.add(row.division)
      ok += 1
    } catch (error) {
      console.error('Import anggaran row failed:', error)
      fail += 1
    }
  }

  for (const division of touched) {
    await syncDivisionBudgetFromItems(targetYear, division)
  }

  return { ok, fail, skipped }
}

// ---------------------------------------------------------------------------
// Realisasi per sub-divisi
// ---------------------------------------------------------------------------

/** Hitung jumlah baris per bulan (Asia/Jakarta) dari sebuah kolom waktu. */
async function countByMonth(
  table: string,
  column: string,
  year: number
): Promise<Array<{ month: number; count: number }>> {
  const rows = await prisma.$queryRawUnsafe<Array<{ month: number; count: number }>>(
    `SELECT EXTRACT(MONTH FROM (${column} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta'))::int AS month,
            COUNT(*)::int AS count
       FROM ${table}
      WHERE ${column} IS NOT NULL
        AND EXTRACT(YEAR FROM (${column} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')) = $1
      GROUP BY 1
      ORDER BY 1`,
    year
  )
  return rows.map((row) => ({ month: Number(row.month), count: Number(row.count) }))
}

/** Total konten digital yang diposting per bulan (poster + video). */
async function countDigitalContentByMonth(year: number): Promise<Array<{ month: number; count: number }>> {
  const rows = await prisma.$queryRawUnsafe<Array<{ month: number; count: number }>>(
    `SELECT EXTRACT(MONTH FROM ("date" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta'))::int AS month,
            COALESCE(SUM(COALESCE("posterPosting", 0) + COALESCE("videoPosting", 0)), 0)::int AS count
       FROM "digital_creator_reports"
      WHERE "date" IS NOT NULL
        AND EXTRACT(YEAR FROM ("date" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')) = $1
      GROUP BY 1
      ORDER BY 1`,
    year
  )
  return rows.map((row) => ({ month: Number(row.month), count: Number(row.count) }))
}

/**
 * Realisasi KPI per bulan pada tahun tertentu, sesuai sub-divisi:
 * - PENJUALAN: tiket PSB terpasang (`Ticket.installedDate`)
 * - CS_ADMIN: restorasi isolir (`Isolation.restorationDate`)
 * - NOC_TROUBLESHOOTS: trouble ticket ditutup (`TroubleTicket.closedAt`)
 * - CREATOR_DIGITAL: konten digital diposting (poster + video)
 * Semua dihitung dengan zona waktu Asia/Jakarta.
 */
export async function getAnnualPlanRealization(
  year: number,
  division: AnnualPlanDivisionCode
): Promise<Array<{ month: number; count: number }>> {
  switch (division) {
    case 'CS_ADMIN':
      return countByMonth('"Isolation"', '"restorationDate"', year)
    case 'NOC_TROUBLESHOOTS':
      return countByMonth('"TroubleTicket"', '"closedAt"', year)
    case 'CREATOR_DIGITAL':
      return countDigitalContentByMonth(year)
    case 'PENJUALAN':
    default:
      return countByMonth('"Ticket"', '"installedDate"', year)
  }
}
