import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { ensurePhotoTableOnce } from '@/lib/trouble-ticket-photo-store'
import { cache } from '@/lib/cache'
import {
  canAccessTroubleTicketRecords,
  canMutateTroubleTicketRecords,
  isAdminRole,
  isTechnicianRole,
  isMarketingServiceManager,
  isSalesSupervisor,
} from '@/lib/access'
import { sendPushToAllDevices } from '@/lib/push'
import { jakartaMonthRange, jakartaMonthStartOffset, jakartaNow } from '@/lib/jakarta-time'
import { ensureHrSchemaOnce } from '@/lib/hr-schema'
import {
  resolveTroubleTicketMarketing,
  resolveTroubleTicketPsbDetails,
  type TroubleTicketMarketing,
  type TroubleTicketPsbDetails,
} from '@/lib/marketing-users'

export const runtime = 'nodejs'

/**
 * Tambahkan nama & nomor WA marketing (otomatis dari data PSB) beserta detail
 * teknis (ODP, lokasi ODP, serial number) dari data PSB yang sudah di-close
 * teknisi. Baris tanpa kecocokan bernilai null agar UI menampilkan "-".
 */
async function withTroubleMarketing(
  rows: Array<Record<string, unknown>>,
): Promise<Array<Record<string, unknown> & TroubleTicketMarketing & TroubleTicketPsbDetails>> {
  const emptyPsb: TroubleTicketPsbDetails = {
    psbOdpNama: null,
    psbOdpLokasi: null,
    psbOdpLat: null,
    psbOdpLng: null,
    psbSn: null,
  }
  if (rows.length === 0) {
    return rows.map((row) => ({
      ...row,
      marketingName: null,
      marketingPhone: null,
      ...emptyPsb,
    }))
  }
  const source = rows.map((row) => ({
    id: Number(row.id),
    waNumber: row.waNumber,
    customerName: row.customerName,
  }))
  const [marketingMap, psbMap] = await Promise.all([
    resolveTroubleTicketMarketing(source).catch(() => new Map<number, TroubleTicketMarketing>()),
    resolveTroubleTicketPsbDetails(source).catch(() => new Map<number, TroubleTicketPsbDetails>()),
  ])
  return rows.map((row) => {
    const info = marketingMap.get(Number(row.id))
    const psb = psbMap.get(Number(row.id)) ?? emptyPsb
    return {
      ...row,
      marketingName: info?.marketingName ?? null,
      marketingPhone: info?.marketingPhone ?? null,
      psbOdpNama: psb.psbOdpNama,
      psbOdpLokasi: psb.psbOdpLokasi,
      psbOdpLat: psb.psbOdpLat,
      psbOdpLng: psb.psbOdpLng,
      psbSn: psb.psbSn,
    }
  })
}

let ensuredPromise: Promise<void> | null = null
let ensuredSlaPromise: Promise<void> | null = null
let ensuredTempColumnPromise: Promise<void> | null = null
let ensuredPeriodBackfillPromise: Promise<void> | null = null

async function ensureTemporaryColumn() {
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "temporaryAt" TIMESTAMP(3);`)
}

async function ensureTemporaryColumnOnce() {
  if (!ensuredTempColumnPromise) {
    ensuredTempColumnPromise = ensureTemporaryColumn().catch((e) => {
      ensuredTempColumnPromise = null
      throw e
    })
  }
  await ensuredTempColumnPromise
}

async function backfillTicketPeriods() {
  await prisma.$executeRawUnsafe(
    `UPDATE "TroubleTicket"
     SET "periodMonth" = EXTRACT(MONTH FROM "openedAt")::int,
         "periodYear" = EXTRACT(YEAR FROM "openedAt")::int
     WHERE "periodMonth" != EXTRACT(MONTH FROM "openedAt")::int
        OR "periodYear" != EXTRACT(YEAR FROM "openedAt")::int
        OR "periodYear" IS NULL
        OR "periodMonth" IS NULL;`
  )
}

async function ensureTicketPeriodsBackfilledOnce() {
  if (!ensuredPeriodBackfillPromise) {
    ensuredPeriodBackfillPromise = backfillTicketPeriods().catch((e) => {
      ensuredPeriodBackfillPromise = null
      throw e
    })
  }
  await ensuredPeriodBackfillPromise
}

async function ensureTroubleTicketTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "TroubleTicket" (
      "id" SERIAL NOT NULL,
      "ticketCode" TEXT,
      "ticketPrefix" TEXT,
      "ticketNumber" INT,
      "category" TEXT NOT NULL DEFAULT 'TT',
      "periodMonth" INT,
      "periodYear" INT,
      "customerName" TEXT NOT NULL,
      "user" TEXT,
      "waNumber" TEXT NOT NULL,
      "mapsUrl" TEXT,
      "type" TEXT NOT NULL,
      "ont" TEXT,
      "paket" TEXT,
      "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "closedAt" TIMESTAMP(3),
      "notes" TEXT,
      "status" TEXT NOT NULL DEFAULT 'OPEN',
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "TroubleTicket_pkey" PRIMARY KEY ("id")
    );
  `)

  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "user" TEXT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "ticketCode" TEXT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "ticketPrefix" TEXT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "ticketNumber" INT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "category" TEXT;`)
  await prisma.$executeRawUnsafe(`UPDATE "TroubleTicket" SET "category" = 'TT' WHERE "category" IS NULL;`).catch(() => {})
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "periodMonth" INT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "periodYear" INT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "closeNotes" TEXT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "closePhotos" TEXT[];`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "closeBy" TEXT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "teknisi" TEXT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "problemCategory" TEXT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "resolutionAction" TEXT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "resolutionActions" TEXT[];`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "redaman" DOUBLE PRECISION;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "closeLat" DOUBLE PRECISION;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "closeLng" DOUBLE PRECISION;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "ont" TEXT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "paket" TEXT;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "createdById" INTEGER;`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_createdById_idx" ON "TroubleTicket"("createdById");`)
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "TroubleTicket_ticketCode_key" ON "TroubleTicket"("ticketCode");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_status_idx" ON "TroubleTicket"("status");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_openedAt_idx" ON "TroubleTicket"("openedAt");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_closedAt_idx" ON "TroubleTicket"("closedAt");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_status_closedAt_idx" ON "TroubleTicket"("status","closedAt");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_period_idx" ON "TroubleTicket"("periodYear","periodMonth");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_ticketNumber_idx" ON "TroubleTicket"("ticketNumber");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_category_idx" ON "TroubleTicket"("category");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_problemCategory_idx" ON "TroubleTicket"("problemCategory");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_resolutionAction_idx" ON "TroubleTicket"("resolutionAction");`)
}

async function ensureTroubleTicketTableOnce() {
  if (!ensuredPromise) {
    ensuredPromise = ensureTroubleTicketTable().catch((e) => {
      ensuredPromise = null
      throw e
    })
  }
  await ensuredPromise
}

async function ensureSlaTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "TroubleTicketSla" (
      "id" SERIAL NOT NULL,
      "type" TEXT NOT NULL,
      "durationDays" INT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "TroubleTicketSla_pkey" PRIMARY KEY ("id")
    );
  `)
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "TroubleTicketSla_type_key" ON "TroubleTicketSla"("type");`)
}

async function ensureSlaTableOnce() {
  if (!ensuredSlaPromise) {
    ensuredSlaPromise = ensureSlaTable().catch((e) => {
      ensuredSlaPromise = null
      throw e
    })
  }
  await ensuredSlaPromise
}

type TicketCategory = 'TT' | 'PV' | 'TJ'
type IdCfg = { prefix: string; nextNumber: number }

let ensuredIdConfigPromise: Promise<void> | null = null

async function ensureIdConfig() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "TroubleTicketIdConfigV2" (
      "id" INT NOT NULL,
      "category" TEXT NOT NULL,
      "prefix" TEXT NOT NULL,
      "nextNumber" INT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "TroubleTicketIdConfigV2_pkey" PRIMARY KEY ("id","category")
    );
  `)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicketIdConfigV2_cat_idx" ON "TroubleTicketIdConfigV2"("category");`)
  await prisma.$executeRawUnsafe(`
    INSERT INTO "TroubleTicketIdConfigV2" ("id","category","prefix","nextNumber","createdAt","updatedAt")
    SELECT "id",'TT',"prefix","nextNumber","createdAt","updatedAt"
    FROM "TroubleTicketIdConfig"
    ON CONFLICT ("id","category") DO NOTHING;
  `).catch(() => {})
}

async function ensureIdConfigOnce() {
  if (!ensuredIdConfigPromise) {
    ensuredIdConfigPromise = ensureIdConfig().catch((e) => {
      ensuredIdConfigPromise = null
      throw e
    })
  }
  await ensuredIdConfigPromise
}

function normalizeCategory(input: unknown): TicketCategory {
  const raw = String(input ?? '').trim().toUpperCase()
  if (raw === 'PV') return 'PV'
  if (raw === 'TJ') return 'TJ'
  return 'TT'
}

function defaultPrefixForCategory(category: TicketCategory) {
  if (category === 'PV') return 'PV/PKN/'
  if (category === 'TJ') return 'TJ/PKN/'
  return 'TT/PKN/'
}

function normalizePrefix(category: TicketCategory, input: unknown) {
  const raw = String(input ?? '').trim()
  if (!raw) return defaultPrefixForCategory(category)
  return raw.endsWith('/') ? raw : `${raw}/`
}

function stripPeriodSuffix(prefix: string) {
  return String(prefix ?? '').replace(/\/\d{2}\.\d{4}\/$/, '/')
}

function formatMonth2(month: number) {
  return String(month).padStart(2, '0')
}

function ensurePeriodPrefix(category: TicketCategory, input: unknown, month: number, year: number) {
  const base = stripPeriodSuffix(normalizePrefix(category, input))
  return `${base}${formatMonth2(month)}.${year}/`
}

// SLA standar: Emergency 24 jam (1 hari), Major 3 hari, Minor 7 hari, Preventive 10 hari, Jalur 3 hari.
// Dipakai sebagai fallback bila baris SLA belum ada, agar konsisten dengan tampilan klien.
const DEFAULT_SLA_DAYS: Record<string, number> = { EMERGENCY: 1, MAJOR: 3, MINOR: 7, PREVENTIVE: 10, JALUR: 3 }

function normalizeTypeKey(type: unknown) {
  return String(type ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_')
}

function formatTicketNumber(n: number) {
  return String(n).padStart(2, '0')
}

function periodKey(month: number, year: number) {
  return year * 100 + month
}

function parseMonthYear(params: URLSearchParams) {
  const monthRaw = Math.trunc(Number(params.get('month')))
  const yearRaw = Math.trunc(Number(params.get('year')))
  const now = new Date()
  const month = Number.isFinite(monthRaw) && monthRaw >= 1 && monthRaw <= 12 ? monthRaw : (now.getMonth() + 1)
  const year = Number.isFinite(yearRaw) && yearRaw >= 2000 && yearRaw <= 2100 ? yearRaw : now.getFullYear()
  return { month, year }
}

function categoryFromPrefix(raw: unknown): TicketCategory {
  const prefix = String(raw ?? '').trim().toUpperCase()
  if (prefix.startsWith('PV/')) return 'PV'
  if (prefix.startsWith('TJ/')) return 'TJ'
  return 'TT'
}

function parseTicketCode(input: unknown) {
  const raw = String(input ?? '').trim()
  if (!raw) return null
  const m = raw.match(/^(.*\/)(\d+)\s*$/)
  if (!m) return null
  const category = normalizeCategory(categoryFromPrefix(m[1]))
  const prefix = normalizePrefix(category, m[1])
  const n = Math.trunc(Number(m[2]))
  if (!Number.isFinite(n) || n < 1) return null
  return { category, ticketPrefix: prefix, ticketNumber: n, ticketCode: `${prefix}${formatTicketNumber(n)}` }
}

async function ensurePeriodIdRow(month: number, year: number, category: TicketCategory) {
  await ensureIdConfigOnce()
  const id = periodKey(month, year)
  const existing = await prisma.$queryRawUnsafe<IdCfg[]>(
    `SELECT "prefix","nextNumber" FROM "TroubleTicketIdConfigV2" WHERE "id" = $1 AND "category" = $2 LIMIT 1;`,
    id,
    category
  ).catch(() => [])

  if (!existing[0]) {
    const last = await prisma.$queryRawUnsafe<Array<{ prefix: string }>>(
      `SELECT "prefix" FROM "TroubleTicketIdConfigV2" WHERE "category" = $1 ORDER BY "updatedAt" DESC LIMIT 1;`,
      category
    ).catch(() => [])
    const basePrefix = stripPeriodSuffix(normalizePrefix(category, last[0]?.prefix ?? defaultPrefixForCategory(category)))
    const prefix = ensurePeriodPrefix(category, basePrefix, month, year)
    await prisma.$executeRawUnsafe(
      `INSERT INTO "TroubleTicketIdConfigV2" ("id","category","prefix","nextNumber") VALUES ($1,$2,$3,$4) ON CONFLICT ("id","category") DO NOTHING;`,
      id,
      category,
      prefix,
      1
    )
  }

  const rowsAfter = await prisma.$queryRawUnsafe<IdCfg[]>(
    `SELECT "prefix","nextNumber" FROM "TroubleTicketIdConfigV2" WHERE "id" = $1 AND "category" = $2 LIMIT 1;`,
    id,
    category
  ).catch(() => [])
  const current = rowsAfter[0]
  if (!current) return
  const prefix = ensurePeriodPrefix(category, current.prefix, month, year)
  const maxRows = await prisma.$queryRawUnsafe<Array<{ max: number | null }>>(
    `SELECT MAX("ticketNumber")::int AS "max"
     FROM "TroubleTicket"
     WHERE "periodMonth" = $1 AND "periodYear" = $2 AND "category" = $3 AND "ticketPrefix" = $4;`,
    month,
    year,
    category,
    prefix
  ).catch(() => [])
  const maxTicketNumber = Math.trunc(Number(maxRows[0]?.max ?? 0))
  const desiredNext = Math.max(1, current.nextNumber, Number.isFinite(maxTicketNumber) ? maxTicketNumber + 1 : 1)
  if (desiredNext !== current.nextNumber || prefix !== current.prefix) {
    await prisma.$executeRawUnsafe(
      `UPDATE "TroubleTicketIdConfigV2" SET "prefix" = $1, "nextNumber" = $2, "updatedAt" = NOW() WHERE "id" = $3 AND "category" = $4;`,
      prefix,
      desiredNext,
      id,
      category
    )
  }
}

async function allocateTicketCode(month: number, year: number, category: TicketCategory) {
  await ensurePeriodIdRow(month, year, category)
  const id = periodKey(month, year)
  const rows = await prisma.$queryRawUnsafe<IdCfg[]>(
    `SELECT "prefix","nextNumber" FROM "TroubleTicketIdConfigV2" WHERE "id" = $1 AND "category" = $2 LIMIT 1;`,
    id,
    category
  )
  const current = rows[0] ?? { prefix: defaultPrefixForCategory(category), nextNumber: 1 }
  const prefix = ensurePeriodPrefix(category, current.prefix, month, year)
  const updated = await prisma.$queryRawUnsafe<IdCfg[]>(
    `UPDATE "TroubleTicketIdConfigV2" SET "nextNumber" = "nextNumber" + 1, "updatedAt" = NOW(), "prefix" = $3 WHERE "id" = $1 AND "category" = $2 RETURNING "prefix","nextNumber";`,
    id,
    category,
    prefix
  )
  const next = updated[0]?.nextNumber ?? (current.nextNumber + 1)
  const ticketNumber = Math.max(1, next - 1)
  return { category, ticketPrefix: prefix, ticketNumber, ticketCode: `${prefix}${formatTicketNumber(ticketNumber)}` }
}

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canAccessTroubleTicketRecords(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  try {
    await ensureTroubleTicketTableOnce()
    await ensureTemporaryColumnOnce()
    await ensurePhotoTableOnce()
    await ensureSlaTableOnce()
    // Pastikan kolom Employee.phone (sumber nomor WA marketing) sudah ada.
    await ensureHrSchemaOnce().catch(() => {})
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg || 'DB init failed' }, { status: 500 })
  }

  const { searchParams } = new URL(request.url)
  const search = (searchParams.get('search') ?? '').trim()
  const status = (searchParams.get('status') ?? 'ALL').trim().toUpperCase()
  const problemCategory = (searchParams.get('problemCategory') ?? '').trim()
  const overdueOnly = (searchParams.get('overdue') ?? '') === '1'
  const divisionParam = (searchParams.get('division') ?? 'ALL').trim().toUpperCase()
  const { month, year } = parseMonthYear(searchParams)
  const roleUpper = (session.user.role || '').toUpperCase()
  const divisionFilter =
    isAdminRole(roleUpper) &&
    ['ALL', 'PENJUALAN', 'CS_ADMIN', 'NOC_TROUBLESHOOTS', 'CREATOR_DIGITAL'].includes(divisionParam)
      ? divisionParam
      : 'ALL'

  if (!isTechnicianRole(roleUpper)) {
    await ensureTicketPeriodsBackfilledOnce().catch(() => {})
  }

  try {
    const limitParam = Math.trunc(Number(searchParams.get('limit')))
    const pageParam = Math.trunc(Number(searchParams.get('page')))

    const statusFilter =
      isTechnicianRole(roleUpper)
        ? (status === 'OPEN' || status === 'CLOSE') ? status : 'OPEN'
        : (status && status !== 'ALL') ? status : null

    const closeStatusExpr = `("closedAt" IS NOT NULL OR COALESCE(UPPER(TRIM("status")), '') IN ('CLOSE', 'CLOSED'))`
    const openStatusExpr = `(NOT ${closeStatusExpr})`

    const baseParts: string[] = []
    const baseParams: unknown[] = []

    // Non-teknisi: cakupan mengikuti bulan tanggal CLOSE tiket (bukan bulan buka),
    // agar hitungan per bulan = tiket yang SELESAI di bulan itu. Tiket yang masih
    // OPEN dibawa (carry-over) dari BULAN SEBELUMNYA ke bulan berjalan — sama seperti
    // logika List PSB. Untuk teknisi default global (Open/Preventive/Overdue),
    // kecuali tab Close yang dibatasi bulan tanggal close — lihat whereParts.
    if (!isTechnicianRole(roleUpper)) {
      const isSelectedCurrentMonth = (() => {
        const nowJakarta = jakartaNow()
        return nowJakarta.getFullYear() === year && (nowJakarta.getMonth() + 1) === month
      })()
      const { start: monthStart, end: monthEnd } = jakartaMonthRange(year, month)
      baseParams.push(monthStart)
      const scopeStart = `$${baseParams.length}`
      baseParams.push(monthEnd)
      const scopeEnd = `$${baseParams.length}`
      const closedInMonth = `("closedAt" >= ${scopeStart} AND "closedAt" < ${scopeEnd})`
      if (isSelectedCurrentMonth) {
        const carryStart = jakartaMonthStartOffset(year, month, 1)
        baseParams.push(carryStart)
        const carryToken = `$${baseParams.length}`
        baseParts.push(
          `(${closedInMonth} OR (${openStatusExpr} AND "openedAt" >= ${carryToken} AND "openedAt" < ${scopeEnd}))`
        )
      } else {
        baseParts.push(`(${closedInMonth})`)
      }
    }

    if (search) {
      baseParams.push(`%${search}%`)
      const p = `$${baseParams.length}`
      baseParts.push(
        `("customerName" ILIKE ${p} OR "user" ILIKE ${p} OR "waNumber" ILIKE ${p} OR "type" ILIKE ${p} OR "notes" ILIKE ${p} OR "ticketCode" ILIKE ${p} OR "problemCategory" ILIKE ${p} OR "resolutionAction" ILIKE ${p} OR "paket" ILIKE ${p})`
      )
    }

    const isMarketingManager = isMarketingServiceManager(
      session.user.role,
      session.user.position,
      session.user.division
    )
    const isSalesSpv = isSalesSupervisor(
      session.user.role,
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
    if (
      (roleUpper === 'MARKETING' || roleUpper === 'CREATOR_DIGITAL') &&
      !isMarketingManager &&
      !isSalesSpv
    ) {
      baseParams.push(session.user.id)
      baseParts.push(`"createdById" = $${baseParams.length}`)
    }

    if (isAdminRole(roleUpper)) {
      if (divisionFilter === 'CS_ADMIN' || divisionFilter === 'PENJUALAN' || divisionFilter === 'CREATOR_DIGITAL') {
        baseParts.push(`1 = 0`)
      }
    }

    const whereParts: string[] = [...baseParts]
    const params: unknown[] = [...baseParams]

    if (statusFilter) {
      if (statusFilter === 'OPEN') {
        whereParts.push(openStatusExpr)
      } else if (statusFilter === 'CLOSE') {
        whereParts.push(closeStatusExpr)
      } else {
        params.push(statusFilter)
        whereParts.push(`COALESCE(UPPER(TRIM("status")), '') = $${params.length}`)
      }
    }

    // Teknisi: tab Close dibatasi bulan tanggal close, agar hitungan ter-reset
    // tiap bulan dan historis bisa ditelusuri dengan mengganti bulan.
    if (isTechnicianRole(roleUpper) && statusFilter === 'CLOSE') {
      const { start, end } = jakartaMonthRange(year, month)
      params.push(start)
      whereParts.push(`"closedAt" >= $${params.length}`)
      params.push(end)
      whereParts.push(`"closedAt" < $${params.length}`)
    }

    if (problemCategory) {
      params.push(problemCategory)
      whereParts.push(`"problemCategory" = $${params.length}`)
    }

    const useSlaJoin = !isTechnicianRole(roleUpper) && overdueOnly
    if (useSlaJoin) {
      // Fallback per tipe agar konsisten dengan DEFAULT_SLA_DAYS saat baris SLA belum ada.
      const defaultSlaDaysExpr = `CASE UPPER(TRIM("TroubleTicket"."type"))
        WHEN 'EMERGENCY' THEN 1
        WHEN 'MAJOR' THEN 3
        WHEN 'MINOR' THEN 7
        WHEN 'PREVENTIVE' THEN 10
        WHEN 'JALUR' THEN 3
        ELSE 1 END`
      whereParts.push(
        `COALESCE("temporaryAt", NOW()) - "openedAt" > (COALESCE(s."durationDays", ${defaultSlaDaysExpr}) * INTERVAL '1 day')`
      )
    }

    const whereSql = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : ''
    const summaryWhereSql = baseParts.length ? `WHERE ${baseParts.join(' AND ')}` : ''

    const allowedPageSizes = new Set([25, 50, 100])
    const pageSize =
      isTechnicianRole(roleUpper)
        ? (Number.isFinite(limitParam) && limitParam >= 1 && limitParam <= 500
            ? limitParam
            : (statusFilter === 'CLOSE' ? 120 : 200))
        : (allowedPageSizes.has(limitParam) ? limitParam : 25)

    const page =
      isTechnicianRole(roleUpper)
        ? 1
        : (Number.isFinite(pageParam) && pageParam >= 1 && pageParam <= 100000 ? pageParam : 1)

    const offset = isTechnicianRole(roleUpper) ? 0 : (page - 1) * pageSize

    const orderSql =
      isTechnicianRole(roleUpper) && statusFilter === 'CLOSE'
        ? `"closedAt" DESC NULLS LAST, "openedAt" DESC`
        : `"openedAt" DESC`

    const summarySourceSql = `
      SELECT
        "user",
        "status",
        "openedAt",
        "closedAt",
        "temporaryAt",
        "category",
        "type",
        "periodMonth",
        "periodYear"
      FROM "TroubleTicket"
      ${summaryWhereSql};
    `

    const summarySourceRows = await prisma.$queryRawUnsafe<
      Array<{
        user: string | null
        status: string | null
        openedAt: Date | string | null
        closedAt: Date | string | null
        temporaryAt: Date | string | null
        category: string | null
        type: string | null
        periodMonth: number | null
        periodYear: number | null
      }>
    >(summarySourceSql, ...baseParams).catch(() => [])

    const slaRows = await prisma.$queryRawUnsafe<Array<{ type: string | null; durationDays: number | null }>>(
      `SELECT "type", "durationDays" FROM "TroubleTicketSla";`
    ).catch(() => [])

    const slaMap = new Map<string, number>()
    for (const row of slaRows) {
      const key = normalizeTypeKey(row.type)
      const days = Math.trunc(Number(row.durationDays))
      if (!key || !Number.isFinite(days) || days < 1) continue
      slaMap.set(key, days)
    }

    const nowMs = Date.now()
    // Teknisi: kartu Close hanya menghitung tiket yang di-close pada bulan terpilih;
    // kartu lain tetap global (seluruh tiket belum selesai).
    const techCloseRange = isTechnicianRole(roleUpper) ? jakartaMonthRange(year, month) : null
    let open = 0
    let preventiveOpen = 0
    let close = 0
    let overdue = 0

    for (const row of summarySourceRows) {
      const categoryKey = String(row.category ?? '').trim().toUpperCase()
      const typeKey = normalizeTypeKey(row.type)
      const isPreventive = categoryKey === 'PV' || typeKey === 'PREVENTIVE'

      const statusKey = String(row.status ?? '').trim().toUpperCase()
      const isClose = row.closedAt != null || statusKey === 'CLOSE' || statusKey === 'CLOSED'
      if (isClose) {
        if (techCloseRange) {
          const closedMs = row.closedAt ? new Date(row.closedAt).getTime() : Number.NaN
          if (
            Number.isFinite(closedMs) &&
            closedMs >= techCloseRange.start.getTime() &&
            closedMs < techCloseRange.end.getTime()
          ) {
            close += 1
          }
        } else {
          close += 1
        }
        continue
      }

      // Trouble Open hanya menghitung tiket trouble (TT/JALUR); tiket preventive
      // dipisahkan ke kartu Preventive Open agar tidak terhitung ganda.
      if (isPreventive) {
        preventiveOpen += 1
      } else {
        open += 1
      }

      const openedAtMs = row.openedAt ? new Date(row.openedAt).getTime() : Number.NaN
      const closedAtMs = row.closedAt ? new Date(row.closedAt).getTime() : Number.NaN
      const temporaryAtMs = row.temporaryAt ? new Date(row.temporaryAt).getTime() : Number.NaN
      // Jam berhenti saat Close/Temporary, jadi tiket temporary tidak dihitung overdue.
      const endMs = Number.isFinite(closedAtMs) ? closedAtMs : Number.isFinite(temporaryAtMs) ? temporaryAtMs : nowMs
      const limitDays = slaMap.get(typeKey) ?? DEFAULT_SLA_DAYS[typeKey] ?? 1
      const limitMs = limitDays * 24 * 60 * 60 * 1000
      if (Number.isFinite(openedAtMs) && endMs - openedAtMs > limitMs) {
        overdue += 1
      }
    }

    // Kunci berulang "<user>|<YYYY-MM>": dihitung dari tiket trouble (non-preventive)
    // yang DIBUKA pada bulan yang sama. Non-teknisi dibatasi bulan terpilih; teknisi
    // lintas bulan (tanpa filter bulan), agar penanda berulang tetap per bulan buka.
    const repeatedKeyCounts = new Map<string, number>()
    {
      const repWhere: string[] = [
        `COALESCE(NULLIF(TRIM(UPPER("category")), ''), 'TT') <> 'PV'`,
        `COALESCE(NULLIF(TRIM(UPPER("type")), ''), '') <> 'PREVENTIVE'`,
        `COALESCE(TRIM("user"), '') <> ''`,
        `"periodMonth" IS NOT NULL`,
        `"periodYear" IS NOT NULL`,
      ]
      const repParams: unknown[] = []
      if (!isTechnicianRole(roleUpper)) {
        repParams.push(month)
        repWhere.push(`"periodMonth" = $${repParams.length}`)
        repParams.push(year)
        repWhere.push(`"periodYear" = $${repParams.length}`)
      }
      const repRows = await prisma.$queryRawUnsafe<
        Array<{ user: string | null; periodMonth: number | null; periodYear: number | null }>
      >(
        `SELECT "user", "periodMonth", "periodYear" FROM "TroubleTicket" WHERE ${repWhere.join(' AND ')};`,
        ...repParams
      ).catch(() => [])
      for (const r of repRows) {
        const userKey = String(r.user ?? '').trim().toLowerCase()
        const periodMonth = Math.trunc(Number(r.periodMonth))
        const periodYear = Math.trunc(Number(r.periodYear))
        if (!userKey || !(periodMonth >= 1 && periodMonth <= 12) || !Number.isFinite(periodYear)) continue
        const key = `${userKey}|${periodYear}-${String(periodMonth).padStart(2, '0')}`
        repeatedKeyCounts.set(key, (repeatedKeyCounts.get(key) ?? 0) + 1)
      }
    }

    // Kunci berulang "<user>|<YYYY-MM>": dipakai klien untuk menandai baris trouble di bulan yang sama.
    const repeatedKeys = Array.from(repeatedKeyCounts.entries())
      .filter(([, count]) => count > 1)
      .map(([key]) => key)

    const summary = { open, preventiveOpen, close, overdue }

    if (isTechnicianRole(roleUpper)) {
      const sql = `
        SELECT
          "id",
          "ticketCode",
          "ticketPrefix",
          "ticketNumber",
          "category",
          "periodMonth",
          "periodYear",
          "customerName",
          "user",
          "waNumber",
          "mapsUrl",
          "type",
          "ont",
          "paket",
          "openedAt",
          "closedAt",
          "temporaryAt",
          "notes",
          "closeBy",
          "teknisi",
          "problemCategory",
          "resolutionAction",
          (
            COALESCE((SELECT COUNT(*) FROM "TroubleTicketPhoto" p WHERE p."ticketId" = "TroubleTicket"."id"), 0)
            + COALESCE(array_length("closePhotos", 1), 0)
          )::int AS "closePhotosCount",
          "status"
        FROM "TroubleTicket"
        ${whereSql}
        ORDER BY ${orderSql}
        LIMIT ${pageSize};
      `

      const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(sql, ...params)
      const items = await withTroubleMarketing(rows)
      return NextResponse.json(
        { items, total: items.length, page: 1, limit: pageSize, summary, repeatedKeys },
        { headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const fromSql = useSlaJoin
      ? `FROM "TroubleTicket" LEFT JOIN "TroubleTicketSla" s ON s."type" = "TroubleTicket"."type"`
      : `FROM "TroubleTicket"`

    const take = pageSize
    params.push(take)
    const limitToken = `$${params.length}`
    params.push(offset)
    const offsetToken = `$${params.length}`

    const sqlPaged = `
      SELECT
        "id",
        "ticketCode",
        "ticketPrefix",
        "ticketNumber",
        "category",
        "periodMonth",
        "periodYear",
        "customerName",
        "user",
        "waNumber",
        "mapsUrl",
        "type",
        "ont",
        "paket",
        "openedAt",
        "closedAt",
        "temporaryAt",
        "notes",
        "closeBy",
        "teknisi",
        "problemCategory",
        "resolutionAction",
        (
          COALESCE((SELECT COUNT(*) FROM "TroubleTicketPhoto" p WHERE p."ticketId" = "TroubleTicket"."id"), 0)
          + COALESCE(array_length("closePhotos", 1), 0)
        )::int AS "closePhotosCount",
        "status",
        COUNT(*) OVER()::int AS "totalCount"
      ${fromSql}
      ${whereSql}
      ORDER BY ${orderSql}
      LIMIT ${limitToken} OFFSET ${offsetToken};
    `

    const raw = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(sqlPaged, ...params)
    const total = raw[0]?.totalCount ? Math.trunc(Number(raw[0]?.totalCount)) : 0
    const baseItems = raw.map((r) => {
      const { totalCount, ...rest } = r
      void totalCount
      return rest
    })
    const items = await withTroubleMarketing(baseItems)

    return NextResponse.json(
      { items, total, page, limit: pageSize, summary, repeatedKeys },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg || 'Failed to fetch trouble tickets' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const isManager = isMarketingServiceManager(session.user.role, session.user.position, session.user.division)
  if (!canMutateTroubleTicketRecords(session.user.role) && !isManager) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  try {
    await ensureTroubleTicketTableOnce()
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg || 'DB init failed' }, { status: 500 })
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const ticketCodeInput = body.ticketCode
  const month = Math.trunc(Number(body.month))
  const year = Math.trunc(Number(body.year))
  const now = new Date()
  const periodMonth = Number.isFinite(month) && month >= 1 && month <= 12 ? month : (now.getMonth() + 1)
  const periodYear = Number.isFinite(year) && year >= 2000 && year <= 2100 ? year : now.getFullYear()
  const customerName = String(body.customerName ?? '').trim()
  const user = String(body.user ?? '').trim()
  const waNumber = String(body.waNumber ?? '').trim()
  const mapsUrlRaw = String(body.mapsUrl ?? '').trim()
  const type = String(body.type ?? '').trim()
  const ont = String(body.ont ?? '').trim()
  const paket = String(body.paket ?? '').trim()
  const notes = String(body.notes ?? '').trim()
  const problemCategory = String(body.problemCategory ?? '').trim()
  const requestedCategory = normalizeCategory(body.category)

  if (!customerName || !waNumber || !type) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  try {
    const parsed = parseTicketCode(ticketCodeInput)
    const category = parsed?.category ?? requestedCategory
    const typeKey = normalizeTypeKey(type)
    if (category === 'PV' && typeKey !== 'PREVENTIVE') {
      return NextResponse.json({ error: 'Untuk kategori Preventive (PV), type wajib PREVENTIVE' }, { status: 400 })
    }
    if (category === 'TT' && typeKey === 'PREVENTIVE') {
      return NextResponse.json({ error: 'Untuk kategori Trouble Ticket (TT), type tidak boleh PREVENTIVE' }, { status: 400 })
    }
    if (category === 'TJ' && typeKey !== 'JALUR') {
      return NextResponse.json({ error: 'Untuk kategori Trouble Jalur (TJ), type wajib JALUR' }, { status: 400 })
    }
    if (category !== 'TJ' && typeKey === 'JALUR') {
      return NextResponse.json({ error: 'Type JALUR hanya untuk kategori Trouble Jalur (TJ)' }, { status: 400 })
    }
    if (category === 'TT' && !problemCategory) {
      return NextResponse.json({ error: 'Jenis gangguan wajib dipilih untuk Trouble Ticket (TT)' }, { status: 400 })
    }
    const isUniqueViolation = (e: unknown) => {
      const code = (e as { code?: unknown })?.code
      const msg = e instanceof Error ? e.message : String(e)
      return String(code ?? '').includes('23505') || msg.includes('23505') || msg.toLowerCase().includes('duplicate key')
    }

    const insertOnce = async (allocated: { ticketCode: string; ticketPrefix: string; ticketNumber: number; category: string }) => {
      const rows = await prisma.$queryRawUnsafe<
        Array<{
          id: number
          ticketCode: string | null
          ticketPrefix: string | null
          ticketNumber: number | null
          category: string
          periodMonth: number | null
          periodYear: number | null
          customerName: string
          user: string | null
          waNumber: string
          mapsUrl: string | null
          type: string
          ont: string | null
          paket: string | null
          openedAt: string
          closedAt: string | null
          notes: string | null
          closeBy: string | null
          problemCategory: string | null
          resolutionAction: string | null
          status: string
        }>
      >(
        `INSERT INTO "TroubleTicket" (
           "ticketCode","ticketPrefix","ticketNumber","category",
           "periodMonth","periodYear",
           "customerName","user","waNumber","mapsUrl","type","ont","paket","notes",
           "problemCategory","resolutionAction",
           "status","openedAt","createdById"
         )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'OPEN',NOW(),$17)
         RETURNING
           "id","ticketCode","ticketPrefix","ticketNumber","category",
           "periodMonth","periodYear","customerName","user","waNumber","mapsUrl",
         "type","ont","paket","openedAt","closedAt","notes","closeBy","problemCategory","resolutionAction","status";`,
        allocated.ticketCode,
        allocated.ticketPrefix,
        allocated.ticketNumber,
        allocated.category,
        periodMonth,
        periodYear,
        customerName,
        user || null,
        waNumber,
        mapsUrlRaw || null,
        typeKey,
        ont || null,
        paket || null,
        notes || null,
        problemCategory || null,
        null,
        session.user.id
      )
      return rows[0] ?? null
    }

    let row: Record<string, unknown> | null = null
    if (parsed) {
      try {
        row = await insertOnce(parsed)
      } catch (e: unknown) {
        if (isUniqueViolation(e)) {
          return NextResponse.json({ error: 'ID Ticket sudah digunakan. Silakan refresh lalu coba lagi.' }, { status: 409 })
        }
        throw e
      }
    } else {
      for (let i = 0; i < 5; i += 1) {
        const allocated = await allocateTicketCode(periodMonth, periodYear, category)
        try {
          row = await insertOnce(allocated)
          if (row) break
        } catch (e: unknown) {
          if (isUniqueViolation(e)) {
            continue
          }
          throw e
        }
      }
    }
    if (!row) return NextResponse.json({ error: 'Failed to create trouble ticket' }, { status: 500 })
    cache.invalidateByPrefix('trouble-tickets-list:')
    cache.invalidateByPrefix('trouble-tickets:')
    const createdId = Math.trunc(Number(row.id))
    const createdCode = String(row.ticketCode ?? '').trim()
    const createdCustomer = String(row.customerName ?? '').trim()
    const title = 'Trouble Ticket Baru'
    const body = [createdCode, createdCustomer].filter(Boolean).join(' - ') || 'Ada trouble ticket baru'
    try {
      await sendPushToAllDevices({
        title,
        body,
        data: {
          ticketId: createdId,
          ticketCode: createdCode,
          category: String(row.category ?? '').trim(),
          target: `/trouble-ticket?focus=${createdId}`,
        },
      })
    } catch {}
    return NextResponse.json(row, { status: 201 })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg || 'Failed to create trouble ticket' }, { status: 500 })
  }
}
