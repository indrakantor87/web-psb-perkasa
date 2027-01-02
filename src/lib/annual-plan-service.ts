import { prisma } from '@/lib/prisma'
import { ensureAnnualPlanTables } from '@/lib/annual-plan-schema'
import { ensureGmDailyReportTableOnce } from '@/lib/gm-daily-report-db'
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
  /** Volume/QTT realisasi (teks). */
  actualVolume: string | null
  /** Realisasi nominal (Rp) per bulan (Jan–Des). */
  actualMonths: AnnualPlanBudgetItemMonth[]
  /** Total realisasi nominal setahun. */
  actualTotal: number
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

/**
 * Baris impor rincian anggaran. `planMonths` / `actualMonths` yang `undefined`
 * berarti berkas tidak memuat kolom terkait, sehingga nilai yang tersimpan tidak
 * diubah (mendukung berkas rencana-saja, realisasi-saja, maupun gabungan).
 */
export type AnnualPlanBudgetImportRow = {
  year: number
  division: AnnualPlanDivisionCode
  program: string
  volume?: string | null
  planMonths?: Array<{ month: number; amount: number }>
  actualVolume?: string | null
  actualMonths?: Array<{ month: number; amount: number }>
}

export type AnnualPlanBudgetRealisasiInput = {
  year: number
  division: AnnualPlanDivisionCode
  program: string
  actualVolume?: string | null
  months?: Array<{ month: number; amount: number }>
}

/** Kunci pencocokan realisasi: tahun + sub-divisi + program (trim, case-insensitive). */
function budgetProgramKey(division: string, program: string): string {
  return `${division}||${program.trim().toLowerCase()}`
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

  const actuals = await listAnnualPlanBudgetActuals(targetYear, division)
  const actualMap = new Map(actuals.map((entry) => [budgetProgramKey(division, entry.program), entry]))

  return itemRows.map((item) => {
    const program = String(item.program ?? '')
    const months = normalizeBudgetMonths(
      monthRows
        .filter((entry) => Number(entry.itemId) === Number(item.id))
        .map((entry) => ({ month: Number(entry.month), amount: Number(entry.amount ?? 0) }))
    )
    const actual = actualMap.get(budgetProgramKey(division, program))
    return {
      id: Number(item.id),
      year: targetYear,
      division,
      program,
      volume: item.volume ?? null,
      sortOrder: Number(item.sortOrder ?? 0),
      months,
      total: months.reduce((sum, entry) => sum + entry.amount, 0),
      actualVolume: actual?.actualVolume ?? null,
      actualMonths: actual?.months ?? emptyBudgetMonths(),
      actualTotal: actual?.total ?? 0,
    }
  })
}

export type AnnualPlanBudgetActualDto = {
  program: string
  actualVolume: string | null
  months: AnnualPlanBudgetItemMonth[]
  total: number
}

/**
 * Daftar realisasi anggaran per program pada satu tahun & sub-divisi.
 * Hasil hanya memuat program yang memiliki baris realisasi.
 */
export async function listAnnualPlanBudgetActuals(
  year: number,
  division: AnnualPlanDivisionCode
): Promise<AnnualPlanBudgetActualDto[]> {
  await ensureAnnualPlanTables()

  const rows = await prisma.$queryRawUnsafe<
    Array<{ program: string; month: number; actualAmount: number | string; actualVolume: string | null }>
  >(
    `SELECT program, month, "actualAmount", "actualVolume"
       FROM psb_plan_budget_actuals
      WHERE year = $1 AND division = $2
      ORDER BY program ASC, month ASC`,
    Math.trunc(year),
    division
  )

  const grouped = new Map<string, AnnualPlanBudgetActualDto>()
  for (const row of rows) {
    const program = String(row.program ?? '')
    const key = budgetProgramKey(division, program)
    let entry = grouped.get(key)
    if (!entry) {
      entry = { program, actualVolume: null, months: emptyBudgetMonths(), total: 0 }
      grouped.set(key, entry)
    }
    if (entry.actualVolume === null && row.actualVolume) {
      entry.actualVolume = String(row.actualVolume)
    }
    const month = Math.max(1, Math.min(12, Math.trunc(Number(row.month) || 0)))
    const found = entry.months.find((item) => item.month === month)
    if (found) found.amount = toSafeInt(row.actualAmount)
  }

  return Array.from(grouped.values()).map((entry) => ({
    ...entry,
    total: entry.months.reduce((sum, item) => sum + item.amount, 0),
  }))
}

/**
 * Simpan (insert/update) realisasi anggaran satu program untuk satu tahun.
 * Nilai disimpan per bulan (Jan–Des) dan dicocokkan lewat (year, division, program).
 */
export async function saveAnnualPlanBudgetRealisasi(
  input: AnnualPlanBudgetRealisasiInput
): Promise<void> {
  await ensureAnnualPlanTables()

  const year = Math.trunc(input.year)
  const division = input.division
  const program = String(input.program ?? '').trim()
  if (!program) throw new Error('Nama program wajib diisi')

  const actualVolume = trimOrNull(input.actualVolume)
  const months = normalizeBudgetMonths(input.months)

  for (const entry of months) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO psb_plan_budget_actuals (year, division, program, month, "actualAmount", "actualVolume", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (year, division, program, month) DO UPDATE
         SET "actualAmount" = EXCLUDED."actualAmount",
             "actualVolume" = EXCLUDED."actualVolume",
             "updatedAt" = NOW()`,
      year,
      division,
      program,
      entry.month,
      entry.amount,
      actualVolume
    )
  }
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
 * Impor massal rincian anggaran dari file Excel (rencana dan/atau realisasi).
 * `mode=replace` menghapus seluruh rincian + realisasi tahun terkait sebelum impor.
 */
export async function importAnnualPlanBudget(
  year: number,
  rows: AnnualPlanBudgetImportRow[],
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
    await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_budget_actuals WHERE year = $1`, targetYear)
  }

  const existing = await prisma.$queryRawUnsafe<
    Array<{ id: number; division: string; program: string; volume: string | null }>
  >(`SELECT id, division, program, volume FROM psb_plan_budget_items WHERE year = $1`, targetYear)

  const keyOf = (division: string, program: string, volume: string | null) =>
    `${division}||${program.trim().toLowerCase()}||${(volume ?? '').trim().toLowerCase()}`
  const existingMap = new Map(
    existing.map((row) => [keyOf(String(row.division), String(row.program), row.volume), Number(row.id)])
  )
  // Peta pencocokan realisasi: tahun + sub-divisi + program (tanpa volume).
  const programMap = new Map(
    existing.map((row) => [budgetProgramKey(String(row.division), String(row.program)), Number(row.id)])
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
    const hasPlan = row.planMonths !== undefined
    const hasActual = row.actualMonths !== undefined || row.actualVolume !== undefined
    try {
      let itemId = 0

      if (hasPlan) {
        const matchedId = existingMap.get(keyOf(row.division, program, row.volume ?? null)) ?? 0
        itemId = await upsertAnnualPlanBudgetItem({
          id: matchedId > 0 ? matchedId : null,
          year: targetYear,
          division: row.division,
          program,
          volume: row.volume ?? null,
          sortOrder: order,
          months: row.planMonths,
        })
        existingMap.set(keyOf(row.division, program, row.volume ?? null), itemId)
        programMap.set(budgetProgramKey(row.division, program), itemId)
        order += 1
        touched.add(row.division)
      } else if (hasActual) {
        // Berkas realisasi-saja: cocokkan ke item rencana yang sudah ada.
        itemId = programMap.get(budgetProgramKey(row.division, program)) ?? 0
      }

      if (hasActual) {
        if (itemId === 0) {
          // Realisasi tanpa item rencana yang cocok -> dilewati agar tidak "yatim".
          skipped += 1
          continue
        }
        await saveAnnualPlanBudgetRealisasi({
          year: targetYear,
          division: row.division,
          program,
          actualVolume: row.actualVolume ?? null,
          months: row.actualMonths,
        })
      }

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
// Ringkasan anggaran (rencana vs realisasi) + status serapan
// ---------------------------------------------------------------------------

export type AnnualPlanBudgetStatus = 'sesuai' | 'mendekati' | 'diBawah' | 'over' | 'pending'

/**
 * Status serapan anggaran dibanding **rencana periode berjalan** (bulan 1 s.d.
 * bulan berjalan), agar adil di awal tahun. "Over" bila realisasi setahun
 * melampaui rencana setahun.
 */
export function resolveAnnualPlanBudgetStatus(
  planToDate: number,
  actualToDate: number,
  planYear: number,
  actualYear: number
): AnnualPlanBudgetStatus {
  if (planYear > 0 && actualYear > planYear) return 'over'
  if (planToDate <= 0) return 'pending'
  const ratio = actualToDate / planToDate
  if (ratio >= 0.9) return 'sesuai'
  if (ratio >= 0.7) return 'mendekati'
  return 'diBawah'
}

export type AnnualPlanBudgetMonthSummary = {
  month: number
  plan: number
  actual: number
  diff: number
  absorptionPct: number
  status: AnnualPlanBudgetStatus
  isElapsed: boolean
}

export type AnnualPlanBudgetProgramSummary = {
  program: string
  volume: string | null
  actualVolume: string | null
  plan: number
  actual: number
  remaining: number
  absorptionPct: number
  status: AnnualPlanBudgetStatus
}

export type AnnualPlanBudgetSummary = {
  planYear: number
  actualYear: number
  remaining: number
  absorptionPct: number
  planToDate: number
  actualToDate: number
  status: AnnualPlanBudgetStatus
  months: AnnualPlanBudgetMonthSummary[]
  programs: AnnualPlanBudgetProgramSummary[]
}

/** Tahun & bulan berjalan menurut zona waktu Asia/Jakarta. */
function currentJakartaYearMonth(): { year: number; month: number } {
  const now = new Date()
  const year = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric' }).format(now)
  )
  const month = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', month: 'numeric' }).format(now)
  )
  return { year, month }
}

/**
 * Ringkasan anggaran: rencana vs realisasi setahun & per bulan, beserta status
 * serapan per bulan dan per program. Realisasi berasal dari tabel
 * `psb_plan_budget_actuals` (impor Excel atau input manual).
 */
export async function getAnnualPlanBudgetSummary(
  year: number,
  division: AnnualPlanDivisionCode
): Promise<AnnualPlanBudgetSummary> {
  const targetYear = Math.trunc(year)
  const [config, items] = await Promise.all([
    getAnnualPlanConfig(targetYear, division),
    listAnnualPlanBudgetItems(targetYear, division),
  ])

  const { year: currentYear, month: currentMonth } = currentJakartaYearMonth()
  const isElapsedMonth = (month: number) =>
    targetYear < currentYear || (targetYear === currentYear && month <= currentMonth)

  const planByMonth = new Map(config.months.map((row) => [row.month, Number(row.budget) || 0]))
  const actualByMonth = new Map<number, number>()
  for (const item of items) {
    for (const entry of item.actualMonths) {
      actualByMonth.set(entry.month, (actualByMonth.get(entry.month) ?? 0) + entry.amount)
    }
  }

  const months: AnnualPlanBudgetMonthSummary[] = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1
    const plan = planByMonth.get(month) ?? 0
    const isElapsed = isElapsedMonth(month)
    const actual = isElapsed ? actualByMonth.get(month) ?? 0 : 0
    const diff = actual - plan
    return {
      month,
      plan,
      actual,
      diff,
      absorptionPct: plan > 0 ? Math.round((actual / plan) * 100) : 0,
      status: resolveAnnualPlanBudgetStatus(
        isElapsed ? plan : 0,
        actual,
        plan,
        actual
      ),
      isElapsed,
    }
  })

  const planYear = months.reduce((sum, row) => sum + row.plan, 0)
  const actualYear = months.reduce((sum, row) => sum + row.actual, 0)
  const planToDate = months.reduce((sum, row) => sum + (row.isElapsed ? row.plan : 0), 0)
  const actualToDate = months.reduce((sum, row) => sum + row.actual, 0)

  const programs: AnnualPlanBudgetProgramSummary[] = items.map((item) => {
    const itemPlanToDate = item.months.reduce(
      (sum, entry) => sum + (isElapsedMonth(entry.month) ? entry.amount : 0),
      0
    )
    const itemActualToDate = item.actualMonths.reduce(
      (sum, entry) => sum + (isElapsedMonth(entry.month) ? entry.amount : 0),
      0
    )
    return {
      program: item.program,
      volume: item.volume,
      actualVolume: item.actualVolume,
      plan: item.total,
      actual: item.actualTotal,
      remaining: item.total - item.actualTotal,
      absorptionPct: item.total > 0 ? Math.round((item.actualTotal / item.total) * 100) : 0,
      status: resolveAnnualPlanBudgetStatus(
        itemPlanToDate,
        itemActualToDate,
        item.total,
        item.actualTotal
      ),
    }
  })

  return {
    planYear,
    actualYear,
    remaining: planYear - actualYear,
    absorptionPct: planYear > 0 ? Math.round((actualYear / planYear) * 100) : 0,
    planToDate,
    actualToDate,
    status: resolveAnnualPlanBudgetStatus(planToDate, actualToDate, planYear, actualYear),
    months,
    programs,
  }
}

export type AnnualPlanBudgetRekapRow = {
  division: AnnualPlanDivisionCode
  label: string
  programCount: number
  planYear: number
  actualYear: number
  remaining: number
  absorptionPct: number
  status: AnnualPlanBudgetStatus
  months: Array<{ month: number; plan: number; actual: number }>
}

export type AnnualPlanBudgetRekap = {
  year: number
  rows: AnnualPlanBudgetRekapRow[]
  total: {
    programCount: number
    planYear: number
    actualYear: number
    remaining: number
    absorptionPct: number
    months: Array<{ month: number; plan: number; actual: number }>
  }
}

/**
 * Rekap anggaran seluruh sub-divisi untuk satu tahun: total rencana, realisasi,
 * dan rincian bulanan per sub-divisi, beserta total keseluruhan.
 */
export async function getAnnualPlanBudgetRekap(year: number): Promise<AnnualPlanBudgetRekap> {
  const targetYear = Math.trunc(year)

  const summaries = await Promise.all(
    ANNUAL_PLAN_DIVISIONS.map(async (meta) => ({
      meta,
      summary: await getAnnualPlanBudgetSummary(targetYear, meta.code),
    }))
  )

  const rows: AnnualPlanBudgetRekapRow[] = summaries.map(({ meta, summary }) => ({
    division: meta.code,
    label: meta.label,
    programCount: summary.programs.length,
    planYear: summary.planYear,
    actualYear: summary.actualYear,
    remaining: summary.remaining,
    absorptionPct: summary.absorptionPct,
    status: summary.status,
    months: summary.months.map((row) => ({ month: row.month, plan: row.plan, actual: row.actual })),
  }))

  const planYear = rows.reduce((sum, row) => sum + row.planYear, 0)
  const actualYear = rows.reduce((sum, row) => sum + row.actualYear, 0)
  const months = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1
    const plan = rows.reduce(
      (sum, row) => sum + (row.months.find((item) => item.month === month)?.plan ?? 0),
      0
    )
    const actual = rows.reduce(
      (sum, row) => sum + (row.months.find((item) => item.month === month)?.actual ?? 0),
      0
    )
    return { month, plan, actual }
  })

  return {
    year: targetYear,
    rows,
    total: {
      programCount: rows.reduce((sum, row) => sum + row.programCount, 0),
      planYear,
      actualYear,
      remaining: planYear - actualYear,
      absorptionPct: planYear > 0 ? Math.round((actualYear / planYear) * 100) : 0,
      months,
    },
  }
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

/**
 * Total konten digital yang diposting per bulan (poster + video), dari laporan
 * harian Digital Creator (`digital_creator_reports`). Kolom `date` bertipe DATE,
 * jadi diekstrak langsung tanpa konversi zona waktu.
 */
async function countDigitalContentByMonth(year: number): Promise<Array<{ month: number; count: number }>> {
  const rows = await prisma.$queryRawUnsafe<Array<{ month: number; count: number }>>(
    `SELECT EXTRACT(MONTH FROM "date")::int AS month,
            COALESCE(SUM(COALESCE("posterPosting", 0) + COALESCE("videoPosting", 0)), 0)::int AS count
       FROM "digital_creator_reports"
      WHERE "date" IS NOT NULL
        AND EXTRACT(YEAR FROM "date") = $1
      GROUP BY 1
      ORDER BY 1`,
    year
  )
  return rows.map((row) => ({ month: Number(row.month), count: Number(row.count) }))
}

/**
 * Rasio isolir per bulan (Asia/Jakarta): (isolir ÷ pelanggan aktif) × 100,
 * diambil dari snapshot GM Daily Report (unggahan Admin Billing) terakhir tiap
 * bulan. Isolir = isolir masih dilanjutkan + isolir tidak dilanjutkan.
 */
async function getIsolationRatioByMonth(year: number): Promise<Array<{ month: number; count: number }>> {
  await ensureGmDailyReportTableOnce()
  const rows = await prisma.$queryRawUnsafe<Array<{ month: number; ratio: number | string }>>(
    `WITH ranked AS (
        SELECT EXTRACT(MONTH FROM "reportDate")::int AS month,
               COALESCE("activeCustomers", 0)::numeric AS active_customers,
               (COALESCE("isolationContinued", 0) + COALESCE("isolationNotContinued", 0))::numeric AS isolir_total,
               ROW_NUMBER() OVER (
                 PARTITION BY EXTRACT(MONTH FROM "reportDate")
                 ORDER BY "reportDate" DESC
               ) AS rn
          FROM gm_daily_report_snapshots
         WHERE EXTRACT(YEAR FROM "reportDate") = $1
     )
     SELECT month,
            CASE WHEN active_customers > 0
                 THEN ROUND((isolir_total / active_customers) * 100, 2)
                 ELSE 0 END AS ratio
       FROM ranked
      WHERE rn = 1
      ORDER BY month`,
    year
  )
  return rows.map((row) => ({ month: Number(row.month), count: Number(row.ratio) }))
}

/**
 * Rasio ticket per bulan (Asia/Jakarta): (trouble ticket ditutup ÷ pelanggan
 * aktif) × 100. Pembilang dihitung dari trouble ticket yang ditutup
 * (`TroubleTicket.closedAt`), penyebut dari snapshot GM Daily Report (unggahan
 * Admin Billing) terakhir pada bulan tersebut.
 */
async function getTicketRatioByMonth(year: number): Promise<Array<{ month: number; count: number }>> {
  await ensureGmDailyReportTableOnce()
  const rows = await prisma.$queryRawUnsafe<Array<{ month: number; ratio: number | string }>>(
    `WITH active AS (
        SELECT EXTRACT(MONTH FROM "reportDate")::int AS month,
               COALESCE("activeCustomers", 0)::numeric AS active_customers,
               ROW_NUMBER() OVER (
                 PARTITION BY EXTRACT(MONTH FROM "reportDate")
                 ORDER BY "reportDate" DESC
               ) AS rn
          FROM gm_daily_report_snapshots
         WHERE EXTRACT(YEAR FROM "reportDate") = $1
     ),
     closed AS (
        SELECT EXTRACT(MONTH FROM ("closedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta'))::int AS month,
               COUNT(*)::numeric AS closed_total
          FROM "TroubleTicket"
         WHERE "closedAt" IS NOT NULL
           AND EXTRACT(YEAR FROM ("closedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')) = $1
         GROUP BY 1
     )
     SELECT a.month,
            CASE WHEN a.active_customers > 0
                 THEN ROUND((COALESCE(c.closed_total, 0) / a.active_customers) * 100, 2)
                 ELSE 0 END AS ratio
       FROM active a
       LEFT JOIN closed c ON c.month = a.month
      WHERE a.rn = 1
      ORDER BY a.month`,
    year
  )
  return rows.map((row) => ({ month: Number(row.month), count: Number(row.ratio) }))
}

/**
 * Realisasi KPI per bulan pada tahun tertentu, sesuai sub-divisi:
 * - PENJUALAN: tiket PSB terpasang (`Ticket.installedDate`)
 * - CS_ADMIN: rasio isolir (%) dari GM Daily Report (unggahan Admin Billing)
 * - NOC_TROUBLESHOOTS: rasio ticket (%) = trouble ticket ditutup ÷ pelanggan aktif
 * - CREATOR_DIGITAL: konten digital diposting (poster + video)
 * Semua dihitung dengan zona waktu Asia/Jakarta.
 */
export async function getAnnualPlanRealization(
  year: number,
  division: AnnualPlanDivisionCode
): Promise<Array<{ month: number; count: number }>> {
  switch (division) {
    case 'CS_ADMIN':
      return getIsolationRatioByMonth(year)
    case 'NOC_TROUBLESHOOTS':
      return getTicketRatioByMonth(year)
    case 'CREATOR_DIGITAL':
      return countDigitalContentByMonth(year)
    case 'PENJUALAN':
    default:
      return countByMonth('"Ticket"', '"installedDate"', year)
  }
}

// ---------------------------------------------------------------------------
// Kalender Event & Logistik (Sheet 3)
// ---------------------------------------------------------------------------

/** Normalisasi nilai uang (BIGINT) — aman untuk nominal besar. */
function toSafeMoney(value: unknown): number {
  const parsed = Math.trunc(Number(value) || 0)
  if (!Number.isFinite(parsed)) return 0
  return Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, parsed))
}

export type AnnualPlanEventDto = {
  id: number
  year: number
  no: number
  bulan: number | null
  minggu: string | null
  kategori: string | null
  nama: string
  lokasi: string | null
  tujuan: string | null
  biaya: number
  logistik: string | null
  targetLeads: number
  targetClosing: number
  realisasiLeads: number
  realisasiClosing: number
  pic: string | null
  statusPersiapan: string | null
  tanggalEvent: string | null
  catatan: string | null
}

export type AnnualPlanEventInput = {
  id?: number | null
  year: number
  no?: number
  bulan?: number | null
  minggu?: string | null
  kategori?: string | null
  nama: string
  lokasi?: string | null
  tujuan?: string | null
  biaya?: number
  logistik?: string | null
  targetLeads?: number
  targetClosing?: number
  realisasiLeads?: number
  realisasiClosing?: number
  pic?: string | null
  statusPersiapan?: string | null
  tanggalEvent?: string | null
  catatan?: string | null
}

type AnnualPlanEventRow = {
  id: number
  year: number
  no: number
  bulan: number | null
  minggu: string | null
  kategori: string | null
  nama: string
  lokasi: string | null
  tujuan: string | null
  biaya: number | string | null
  logistik: string | null
  targetLeads: number | string | null
  targetClosing: number | string | null
  realisasiLeads: number | string | null
  realisasiClosing: number | string | null
  pic: string | null
  statusPersiapan: string | null
  tanggalEvent: string | null
  catatan: string | null
}

export async function listAnnualPlanEvents(year: number): Promise<AnnualPlanEventDto[]> {
  await ensureAnnualPlanTables()

  const rows = await prisma.$queryRawUnsafe<AnnualPlanEventRow[]>(
    `SELECT id, year, no, bulan, minggu, kategori, nama, lokasi, tujuan, biaya, logistik,
            "targetLeads", "targetClosing", "realisasiLeads", "realisasiClosing",
            pic, "statusPersiapan", to_char("tanggalEvent", 'YYYY-MM-DD') AS "tanggalEvent", catatan
       FROM psb_plan_events
      WHERE year = $1
      ORDER BY no ASC, bulan ASC NULLS LAST, id ASC`,
    year
  )

  return rows.map((row) => ({
    id: Number(row.id),
    year: Number(row.year),
    no: Number(row.no ?? 0),
    bulan: toSafeMonth(row.bulan),
    minggu: row.minggu ?? null,
    kategori: row.kategori ?? null,
    nama: String(row.nama ?? ''),
    lokasi: row.lokasi ?? null,
    tujuan: row.tujuan ?? null,
    biaya: Number(row.biaya ?? 0),
    logistik: row.logistik ?? null,
    targetLeads: Number(row.targetLeads ?? 0),
    targetClosing: Number(row.targetClosing ?? 0),
    realisasiLeads: Number(row.realisasiLeads ?? 0),
    realisasiClosing: Number(row.realisasiClosing ?? 0),
    pic: row.pic ?? null,
    statusPersiapan: row.statusPersiapan ?? null,
    tanggalEvent: row.tanggalEvent ?? null,
    catatan: row.catatan ?? null,
  }))
}

export async function saveAnnualPlanEvent(input: AnnualPlanEventInput): Promise<AnnualPlanEventDto> {
  await ensureAnnualPlanTables()

  const year = Math.trunc(input.year)
  const nama = String(input.nama ?? '').trim()
  if (!nama) throw new Error('Nama event wajib diisi')

  const no = toSafeInt(input.no)
  const bulan = toSafeMonth(input.bulan)
  const minggu = trimOrNull(input.minggu)
  const kategori = trimOrNull(input.kategori)
  const lokasi = trimOrNull(input.lokasi)
  const tujuan = trimOrNull(input.tujuan)
  const biaya = toSafeMoney(input.biaya)
  const logistik = trimOrNull(input.logistik)
  const targetLeads = toSafeInt(input.targetLeads)
  const targetClosing = toSafeInt(input.targetClosing)
  const realisasiLeads = toSafeInt(input.realisasiLeads)
  const realisasiClosing = toSafeInt(input.realisasiClosing)
  const pic = trimOrNull(input.pic)
  const statusPersiapan = trimOrNull(input.statusPersiapan)
  const tanggalEvent = normalizeDateInput(input.tanggalEvent)
  const catatan = trimOrNull(input.catatan)

  let id = input.id ? Math.trunc(input.id) : 0

  if (id > 0) {
    await prisma.$executeRawUnsafe(
      `UPDATE psb_plan_events
          SET no = $1, bulan = $2, minggu = $3, kategori = $4, nama = $5, lokasi = $6, tujuan = $7,
              biaya = $8, logistik = $9, "targetLeads" = $10, "targetClosing" = $11,
              "realisasiLeads" = $12, "realisasiClosing" = $13, pic = $14, "statusPersiapan" = $15,
              "tanggalEvent" = $16, catatan = $17, "updatedAt" = NOW()
        WHERE id = $18 AND year = $19`,
      no,
      bulan,
      minggu,
      kategori,
      nama,
      lokasi,
      tujuan,
      biaya,
      logistik,
      targetLeads,
      targetClosing,
      realisasiLeads,
      realisasiClosing,
      pic,
      statusPersiapan,
      tanggalEvent,
      catatan,
      id,
      year
    )
  } else {
    const inserted = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `INSERT INTO psb_plan_events
         (year, no, bulan, minggu, kategori, nama, lokasi, tujuan, biaya, logistik,
          "targetLeads", "targetClosing", "realisasiLeads", "realisasiClosing", pic, "statusPersiapan",
          "tanggalEvent", catatan)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       RETURNING id`,
      year,
      no,
      bulan,
      minggu,
      kategori,
      nama,
      lokasi,
      tujuan,
      biaya,
      logistik,
      targetLeads,
      targetClosing,
      realisasiLeads,
      realisasiClosing,
      pic,
      statusPersiapan,
      tanggalEvent,
      catatan
    )
    id = Number(inserted[0]?.id ?? 0)
  }

  const all = await listAnnualPlanEvents(year)
  const saved = all.find((entry) => entry.id === id)
  if (!saved) throw new Error('Gagal menyimpan data event')
  return saved
}

export async function deleteAnnualPlanEvent(year: number, id: number): Promise<void> {
  await ensureAnnualPlanTables()
  await prisma.$executeRawUnsafe(
    `DELETE FROM psb_plan_events WHERE id = $1 AND year = $2`,
    Math.trunc(id),
    Math.trunc(year)
  )
}

export async function importAnnualPlanEvents(
  year: number,
  rows: AnnualPlanEventInput[],
  options: { replace?: boolean } = {}
): Promise<{ ok: number; fail: number }> {
  await ensureAnnualPlanTables()

  const targetYear = Math.trunc(year)
  if (options.replace) {
    await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_events WHERE year = $1`, targetYear)
  }

  const existing = await prisma.$queryRawUnsafe<Array<{ id: number; no: number; nama: string }>>(
    `SELECT id, no, nama FROM psb_plan_events WHERE year = $1`,
    targetYear
  )
  const keyOf = (no: number, nama: string) => `${no}||${nama.trim().toLowerCase()}`
  const existingMap = new Map(existing.map((row) => [keyOf(Number(row.no), row.nama), Number(row.id)]))

  let ok = 0
  let fail = 0

  for (const row of rows) {
    const nama = String(row.nama ?? '').trim()
    if (!nama) {
      fail += 1
      continue
    }
    try {
      const no = toSafeInt(row.no)
      const matchedId = existingMap.get(keyOf(no, nama)) ?? 0
      await saveAnnualPlanEvent({ ...row, id: matchedId > 0 ? matchedId : null, year: targetYear })
      ok += 1
    } catch (error) {
      console.error('Import event row failed:', error)
      fail += 1
    }
  }

  return { ok, fail }
}

// ---------------------------------------------------------------------------
// Peta Baliho & Atribut (Sheet 4)
// ---------------------------------------------------------------------------

export type AnnualPlanBillboardDto = {
  id: number
  year: number
  no: number
  kode: string | null
  kecamatan: string | null
  desa: string | null
  lokasi: string | null
  jenisMedia: string | null
  tujuan: string | null
  jadwalPasang: string | null
  durasi: string | null
  statusPerijinan: string | null
  estimasiBiaya: number
  statusPemasangan: string | null
  catatan: string | null
}

export type AnnualPlanBillboardInput = {
  id?: number | null
  year: number
  no?: number
  kode?: string | null
  kecamatan?: string | null
  desa?: string | null
  lokasi?: string | null
  jenisMedia?: string | null
  tujuan?: string | null
  jadwalPasang?: string | null
  durasi?: string | null
  statusPerijinan?: string | null
  estimasiBiaya?: number
  statusPemasangan?: string | null
  catatan?: string | null
}

type AnnualPlanBillboardRow = {
  id: number
  year: number
  no: number
  kode: string | null
  kecamatan: string | null
  desa: string | null
  lokasi: string | null
  jenisMedia: string | null
  tujuan: string | null
  jadwalPasang: string | null
  durasi: string | null
  statusPerijinan: string | null
  estimasiBiaya: number | string | null
  statusPemasangan: string | null
  catatan: string | null
}

export async function listAnnualPlanBillboards(year: number): Promise<AnnualPlanBillboardDto[]> {
  await ensureAnnualPlanTables()

  const rows = await prisma.$queryRawUnsafe<AnnualPlanBillboardRow[]>(
    `SELECT id, year, no, kode, kecamatan, desa, lokasi, "jenisMedia", tujuan, "jadwalPasang",
            durasi, "statusPerijinan", "estimasiBiaya", "statusPemasangan", catatan
       FROM psb_plan_billboards
      WHERE year = $1
      ORDER BY no ASC, id ASC`,
    year
  )

  return rows.map((row) => ({
    id: Number(row.id),
    year: Number(row.year),
    no: Number(row.no ?? 0),
    kode: row.kode ?? null,
    kecamatan: row.kecamatan ?? null,
    desa: row.desa ?? null,
    lokasi: row.lokasi ?? null,
    jenisMedia: row.jenisMedia ?? null,
    tujuan: row.tujuan ?? null,
    jadwalPasang: row.jadwalPasang ?? null,
    durasi: row.durasi ?? null,
    statusPerijinan: row.statusPerijinan ?? null,
    estimasiBiaya: Number(row.estimasiBiaya ?? 0),
    statusPemasangan: row.statusPemasangan ?? null,
    catatan: row.catatan ?? null,
  }))
}

export async function saveAnnualPlanBillboard(
  input: AnnualPlanBillboardInput
): Promise<AnnualPlanBillboardDto> {
  await ensureAnnualPlanTables()

  const year = Math.trunc(input.year)
  const no = toSafeInt(input.no)
  const kode = trimOrNull(input.kode)
  const kecamatan = trimOrNull(input.kecamatan)
  const desa = trimOrNull(input.desa)
  const lokasi = trimOrNull(input.lokasi)
  const jenisMedia = trimOrNull(input.jenisMedia)
  const tujuan = trimOrNull(input.tujuan)
  const jadwalPasang = trimOrNull(input.jadwalPasang)
  const durasi = trimOrNull(input.durasi)
  const statusPerijinan = trimOrNull(input.statusPerijinan)
  const estimasiBiaya = toSafeMoney(input.estimasiBiaya)
  const statusPemasangan = trimOrNull(input.statusPemasangan)
  const catatan = trimOrNull(input.catatan)

  if (!kode && !lokasi && !desa && !kecamatan && !jenisMedia) {
    throw new Error('Isi minimal kode, lokasi, desa, kecamatan, atau jenis media')
  }

  let id = input.id ? Math.trunc(input.id) : 0

  if (id > 0) {
    await prisma.$executeRawUnsafe(
      `UPDATE psb_plan_billboards
          SET no = $1, kode = $2, kecamatan = $3, desa = $4, lokasi = $5, "jenisMedia" = $6, tujuan = $7,
              "jadwalPasang" = $8, durasi = $9, "statusPerijinan" = $10, "estimasiBiaya" = $11,
              "statusPemasangan" = $12, catatan = $13, "updatedAt" = NOW()
        WHERE id = $14 AND year = $15`,
      no,
      kode,
      kecamatan,
      desa,
      lokasi,
      jenisMedia,
      tujuan,
      jadwalPasang,
      durasi,
      statusPerijinan,
      estimasiBiaya,
      statusPemasangan,
      catatan,
      id,
      year
    )
  } else {
    const inserted = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `INSERT INTO psb_plan_billboards
         (year, no, kode, kecamatan, desa, lokasi, "jenisMedia", tujuan, "jadwalPasang", durasi,
          "statusPerijinan", "estimasiBiaya", "statusPemasangan", catatan)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id`,
      year,
      no,
      kode,
      kecamatan,
      desa,
      lokasi,
      jenisMedia,
      tujuan,
      jadwalPasang,
      durasi,
      statusPerijinan,
      estimasiBiaya,
      statusPemasangan,
      catatan
    )
    id = Number(inserted[0]?.id ?? 0)
  }

  const all = await listAnnualPlanBillboards(year)
  const saved = all.find((entry) => entry.id === id)
  if (!saved) throw new Error('Gagal menyimpan data baliho')
  return saved
}

export async function deleteAnnualPlanBillboard(year: number, id: number): Promise<void> {
  await ensureAnnualPlanTables()
  await prisma.$executeRawUnsafe(
    `DELETE FROM psb_plan_billboards WHERE id = $1 AND year = $2`,
    Math.trunc(id),
    Math.trunc(year)
  )
}

export async function importAnnualPlanBillboards(
  year: number,
  rows: AnnualPlanBillboardInput[],
  options: { replace?: boolean } = {}
): Promise<{ ok: number; fail: number }> {
  await ensureAnnualPlanTables()

  const targetYear = Math.trunc(year)
  if (options.replace) {
    await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_billboards WHERE year = $1`, targetYear)
  }

  const existing = await prisma.$queryRawUnsafe<Array<{ id: number; no: number; kode: string | null }>>(
    `SELECT id, no, kode FROM psb_plan_billboards WHERE year = $1`,
    targetYear
  )
  const keyOf = (no: number, kode: string | null, lokasi: string | null) =>
    `${no}||${(kode ?? lokasi ?? '').trim().toLowerCase()}`
  const existingMap = new Map(
    existing.map((row) => [keyOf(Number(row.no), row.kode, null), Number(row.id)])
  )

  let ok = 0
  let fail = 0

  for (const row of rows) {
    try {
      const no = toSafeInt(row.no)
      const kode = trimOrNull(row.kode)
      const lokasi = trimOrNull(row.lokasi)
      if (!kode && !lokasi && !row.desa && !row.kecamatan && !row.jenisMedia) {
        fail += 1
        continue
      }
      const matchedId =
        (kode ? existingMap.get(keyOf(no, kode, null)) : undefined) ??
        (lokasi ? existingMap.get(keyOf(no, null, lokasi)) : undefined) ??
        0
      await saveAnnualPlanBillboard({ ...row, id: matchedId > 0 ? matchedId : null, year: targetYear })
      ok += 1
    } catch (error) {
      console.error('Import billboard row failed:', error)
      fail += 1
    }
  }

  return { ok, fail }
}

// ---------------------------------------------------------------------------
// Pasukan Kecamatan (Sheet 5)
// ---------------------------------------------------------------------------

export type AnnualPlanTeamDto = {
  id: number
  year: number
  no: number
  kecamatan: string | null
  namaKetua: string | null
  noHpKetua: string | null
  jumlahAnggota: number
  anggota: string | null
  desaBinaan: string | null
  kuotaBulanan: number
  kuotaTahunan: number
  statusRekrutmen: string | null
  simulasiKomisi: number
  catatanPembinaan: string | null
}

export type AnnualPlanTeamInput = {
  id?: number | null
  year: number
  no?: number
  kecamatan?: string | null
  namaKetua?: string | null
  noHpKetua?: string | null
  jumlahAnggota?: number
  anggota?: string | null
  desaBinaan?: string | null
  kuotaBulanan?: number
  kuotaTahunan?: number
  statusRekrutmen?: string | null
  simulasiKomisi?: number
  catatanPembinaan?: string | null
}

type AnnualPlanTeamRow = {
  id: number
  year: number
  no: number
  kecamatan: string | null
  namaKetua: string | null
  noHpKetua: string | null
  jumlahAnggota: number | string | null
  anggota: string | null
  desaBinaan: string | null
  kuotaBulanan: number | string | null
  kuotaTahunan: number | string | null
  statusRekrutmen: string | null
  simulasiKomisi: number | string | null
  catatanPembinaan: string | null
}

export async function listAnnualPlanTeams(year: number): Promise<AnnualPlanTeamDto[]> {
  await ensureAnnualPlanTables()

  const rows = await prisma.$queryRawUnsafe<AnnualPlanTeamRow[]>(
    `SELECT id, year, no, kecamatan, "namaKetua", "noHpKetua", "jumlahAnggota", anggota,
            "desaBinaan", "kuotaBulanan", "kuotaTahunan", "statusRekrutmen", "simulasiKomisi",
            "catatanPembinaan"
       FROM psb_plan_teams
      WHERE year = $1
      ORDER BY no ASC, id ASC`,
    year
  )

  return rows.map((row) => ({
    id: Number(row.id),
    year: Number(row.year),
    no: Number(row.no ?? 0),
    kecamatan: row.kecamatan ?? null,
    namaKetua: row.namaKetua ?? null,
    noHpKetua: row.noHpKetua ?? null,
    jumlahAnggota: Number(row.jumlahAnggota ?? 0),
    anggota: row.anggota ?? null,
    desaBinaan: row.desaBinaan ?? null,
    kuotaBulanan: Number(row.kuotaBulanan ?? 0),
    kuotaTahunan: Number(row.kuotaTahunan ?? 0),
    statusRekrutmen: row.statusRekrutmen ?? null,
    simulasiKomisi: Number(row.simulasiKomisi ?? 0),
    catatanPembinaan: row.catatanPembinaan ?? null,
  }))
}

export async function saveAnnualPlanTeam(input: AnnualPlanTeamInput): Promise<AnnualPlanTeamDto> {
  await ensureAnnualPlanTables()

  const year = Math.trunc(input.year)
  const no = toSafeInt(input.no)
  const kecamatan = trimOrNull(input.kecamatan)
  const namaKetua = trimOrNull(input.namaKetua)
  const noHpKetua = trimOrNull(input.noHpKetua)
  const jumlahAnggota = toSafeInt(input.jumlahAnggota)
  const anggota = trimOrNull(input.anggota)
  const desaBinaan = trimOrNull(input.desaBinaan)
  const kuotaBulanan = toSafeInt(input.kuotaBulanan)
  const kuotaTahunan = toSafeInt(input.kuotaTahunan)
  const statusRekrutmen = trimOrNull(input.statusRekrutmen)
  const simulasiKomisi = toSafeMoney(input.simulasiKomisi)
  const catatanPembinaan = trimOrNull(input.catatanPembinaan)

  if (!kecamatan && !namaKetua && !desaBinaan) {
    throw new Error('Isi minimal kecamatan, nama ketua, atau desa binaan')
  }

  let id = input.id ? Math.trunc(input.id) : 0

  if (id > 0) {
    await prisma.$executeRawUnsafe(
      `UPDATE psb_plan_teams
          SET no = $1, kecamatan = $2, "namaKetua" = $3, "noHpKetua" = $4, "jumlahAnggota" = $5,
              anggota = $6, "desaBinaan" = $7, "kuotaBulanan" = $8, "kuotaTahunan" = $9,
              "statusRekrutmen" = $10, "simulasiKomisi" = $11, "catatanPembinaan" = $12,
              "updatedAt" = NOW()
        WHERE id = $13 AND year = $14`,
      no,
      kecamatan,
      namaKetua,
      noHpKetua,
      jumlahAnggota,
      anggota,
      desaBinaan,
      kuotaBulanan,
      kuotaTahunan,
      statusRekrutmen,
      simulasiKomisi,
      catatanPembinaan,
      id,
      year
    )
  } else {
    const inserted = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `INSERT INTO psb_plan_teams
         (year, no, kecamatan, "namaKetua", "noHpKetua", "jumlahAnggota", anggota, "desaBinaan",
          "kuotaBulanan", "kuotaTahunan", "statusRekrutmen", "simulasiKomisi", "catatanPembinaan")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id`,
      year,
      no,
      kecamatan,
      namaKetua,
      noHpKetua,
      jumlahAnggota,
      anggota,
      desaBinaan,
      kuotaBulanan,
      kuotaTahunan,
      statusRekrutmen,
      simulasiKomisi,
      catatanPembinaan
    )
    id = Number(inserted[0]?.id ?? 0)
  }

  const all = await listAnnualPlanTeams(year)
  const saved = all.find((entry) => entry.id === id)
  if (!saved) throw new Error('Gagal menyimpan data pasukan kecamatan')
  return saved
}

export async function deleteAnnualPlanTeam(year: number, id: number): Promise<void> {
  await ensureAnnualPlanTables()
  await prisma.$executeRawUnsafe(
    `DELETE FROM psb_plan_teams WHERE id = $1 AND year = $2`,
    Math.trunc(id),
    Math.trunc(year)
  )
}

export async function importAnnualPlanTeams(
  year: number,
  rows: AnnualPlanTeamInput[],
  options: { replace?: boolean } = {}
): Promise<{ ok: number; fail: number }> {
  await ensureAnnualPlanTables()

  const targetYear = Math.trunc(year)
  if (options.replace) {
    await prisma.$executeRawUnsafe(`DELETE FROM psb_plan_teams WHERE year = $1`, targetYear)
  }

  const existing = await prisma.$queryRawUnsafe<
    Array<{ id: number; no: number; kecamatan: string | null; namaKetua: string | null }>
  >(`SELECT id, no, kecamatan, "namaKetua" FROM psb_plan_teams WHERE year = $1`, targetYear)
  const keyOf = (no: number, kecamatan: string | null, namaKetua: string | null) =>
    `${no}||${(kecamatan ?? namaKetua ?? '').trim().toLowerCase()}`
  const existingMap = new Map(
    existing.map((row) => [keyOf(Number(row.no), row.kecamatan, row.namaKetua), Number(row.id)])
  )

  let ok = 0
  let fail = 0

  for (const row of rows) {
    try {
      const no = toSafeInt(row.no)
      const kecamatan = trimOrNull(row.kecamatan)
      const namaKetua = trimOrNull(row.namaKetua)
      if (!kecamatan && !namaKetua && !row.desaBinaan) {
        fail += 1
        continue
      }
      const matchedId = existingMap.get(keyOf(no, kecamatan, namaKetua)) ?? 0
      await saveAnnualPlanTeam({ ...row, id: matchedId > 0 ? matchedId : null, year: targetYear })
      ok += 1
    } catch (error) {
      console.error('Import team row failed:', error)
      fail += 1
    }
  }

  return { ok, fail }
}
