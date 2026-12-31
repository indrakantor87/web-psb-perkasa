import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { deletePhotosForTicket, ensurePhotoTableOnce, listTicketPhotoIds } from '@/lib/trouble-ticket-photo-store'
import {
  canAccessTroubleTicketRecords,
  canMutateTroubleTicketRecords,
  isMarketingServiceManager,
  isSalesSupervisor,
  normalizeRole,
} from '@/lib/access'
import { ensureHrSchemaOnce } from '@/lib/hr-schema'
import {
  resolveTroubleTicketMarketing,
  resolveTroubleTicketPsbDetails,
  type TroubleTicketMarketing,
  type TroubleTicketPsbDetails,
} from '@/lib/marketing-users'

export const runtime = 'nodejs'

let ensuredPromise: Promise<void> | null = null

async function ensureTroubleTicketTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "TroubleTicket" (
      "id" SERIAL NOT NULL,
      "ticketCode" TEXT,
      "ticketPrefix" TEXT,
      "ticketNumber" INT,
      "category" TEXT NOT NULL DEFAULT 'TT',
      "customerName" TEXT NOT NULL,
      "user" TEXT,
      "waNumber" TEXT NOT NULL,
      "mapsUrl" TEXT,
      "type" TEXT NOT NULL,
      "ont" TEXT,
      "paket" TEXT,
      "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "closedAt" TIMESTAMP(3),
      "temporaryAt" TIMESTAMP(3),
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
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "temporaryAt" TIMESTAMP(3);`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "TroubleTicket" ADD COLUMN IF NOT EXISTS "createdById" INTEGER;`)
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "TroubleTicket_ticketCode_key" ON "TroubleTicket"("ticketCode");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_status_idx" ON "TroubleTicket"("status");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_openedAt_idx" ON "TroubleTicket"("openedAt");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_closedAt_idx" ON "TroubleTicket"("closedAt");`)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TroubleTicket_status_closedAt_idx" ON "TroubleTicket"("status","closedAt");`)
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

function toInt(v: string) {
  const n = parseInt(v, 10)
  return Number.isFinite(n) ? n : null
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canAccessTroubleTicketRecords(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  await ensureTroubleTicketTableOnce().catch(() => {})
  await ensurePhotoTableOnce().catch(() => {})
  await ensureHrSchemaOnce().catch(() => {})

  const { id } = await params
  const ticketId = toInt(id)
  if (!ticketId) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  try {
    const { searchParams } = new URL(request.url)
    const includePhotos = (searchParams.get('includePhotos') ?? '').trim() === '1'
    const isMarketing = normalizeRole(session.user.role) === 'MARKETING' &&
      !isMarketingServiceManager(session.user.role, session.user.position, session.user.division) &&
      !isSalesSupervisor(
        session.user.role,
        session.user.position,
        session.user.subdivision,
        session.user.division
      )
    const ownerId = isMarketing ? session.user.id : null
    const selectPhotos = includePhotos ? `"closePhotos",` : ''
    const countExpr = `(
      COALESCE((SELECT COUNT(*) FROM "TroubleTicketPhoto" p WHERE p."ticketId" = "TroubleTicket"."id"), 0)
      + COALESCE(array_length("closePhotos",1), 0)
    )::int AS "closePhotosCount"`
    const sql = `SELECT "id","ticketCode","ticketPrefix","ticketNumber","category","customerName","user","waNumber","mapsUrl","type","ont","paket","notes","problemCategory","resolutionAction","resolutionActions","closeNotes",${selectPhotos}${countExpr},"closeBy","teknisi","status","openedAt","closedAt","temporaryAt" FROM "TroubleTicket" WHERE "id" = $1 AND ($2::int IS NULL OR "createdById" = $2) LIMIT 1;`
    const sqlFallback = `SELECT "id","ticketCode","ticketPrefix","ticketNumber","category","customerName","user","waNumber","mapsUrl","type","ont","paket","notes","problemCategory","resolutionAction","resolutionActions","closeNotes",${selectPhotos}${countExpr},"closeBy","teknisi","status","openedAt","closedAt","temporaryAt"
           FROM "TroubleTicket"
           WHERE "ticketNumber" = $1
             AND ($2::int IS NULL OR "createdById" = $2)
           ORDER BY "openedAt" DESC
           LIMIT 1;`
    const rows = await prisma.$queryRawUnsafe<
      Array<{
        id: number
        ticketCode: string | null
        ticketPrefix: string | null
        ticketNumber: number | null
        category: string | null
        customerName: string
        user: string | null
        waNumber: string
        mapsUrl: string | null
        type: string
        ont: string | null
        paket: string | null
        notes: string | null
        problemCategory: string | null
        resolutionAction: string | null
        resolutionActions: string[] | null
        closeNotes: string | null
        closePhotos?: string[] | null
        closePhotosCount: number
        closeBy: string | null
        status: string
      }>
    >(
      sql,
      ticketId,
      ownerId
    )
    const row =
      rows[0] ??
      (
        await prisma.$queryRawUnsafe<
          Array<{
            id: number
            ticketCode: string | null
            category: string | null
            customerName: string
            waNumber: string
            mapsUrl: string | null
            type: string
            notes: string | null
            problemCategory: string | null
            resolutionAction: string | null
            resolutionActions: string[] | null
            closeNotes: string | null
            closePhotos?: string[] | null
            closePhotosCount: number
            closeBy: string | null
            status: string
          }>
        >(
          sqlFallback,
          ticketId,
          ownerId
        )
      )[0]
    if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    // Nama & nomor WA marketing diambil otomatis dari data PSB (bukan kolom isian).
    const matchSource = [{ id: row.id, waNumber: row.waNumber, customerName: row.customerName }]
    const [marketing, psb] = await Promise.all([
      resolveTroubleTicketMarketing(matchSource).catch(() => new Map<number, TroubleTicketMarketing>()),
      resolveTroubleTicketPsbDetails(matchSource).catch(() => new Map<number, TroubleTicketPsbDetails>()),
    ])
    const marketingInfo = marketing.get(row.id)
    ;(row as Record<string, unknown>).marketingName = marketingInfo?.marketingName ?? null
    ;(row as Record<string, unknown>).marketingPhone = marketingInfo?.marketingPhone ?? null
    // Detail teknis (ODP, lokasi ODP, serial number) dari data PSB yang di-close teknisi.
    const psbInfo = psb.get(row.id)
    ;(row as Record<string, unknown>).psbOdpNama = psbInfo?.psbOdpNama ?? null
    ;(row as Record<string, unknown>).psbOdpLokasi = psbInfo?.psbOdpLokasi ?? null
    ;(row as Record<string, unknown>).psbOdpLat = psbInfo?.psbOdpLat ?? null
    ;(row as Record<string, unknown>).psbOdpLng = psbInfo?.psbOdpLng ?? null
    ;(row as Record<string, unknown>).psbSn = psbInfo?.psbSn ?? null
    if (!includePhotos) {
      delete (row as Record<string, unknown>).closePhotos
    }
    if (includePhotos) {
      const ids = await listTicketPhotoIds(row.id).catch(() => [])
      ;(row as Record<string, unknown>).closePhotoUrls = ids.map((id) => `/api/trouble-tickets/photos/${id}`)
    }
    return NextResponse.json(row)
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg || 'Failed to fetch ticket' }, { status: 500 })
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const isManager = isMarketingServiceManager(session.user.role, session.user.position, session.user.division)
  if (!canMutateTroubleTicketRecords(session.user.role) && !isManager) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  await ensureTroubleTicketTableOnce().catch(() => {})

  const { id } = await params
  const ticketId = toInt(id)
  if (!ticketId) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>

  const customerName = typeof body.customerName === 'undefined' ? undefined : String(body.customerName ?? '').trim()
  const user = typeof body.user === 'undefined' ? undefined : String(body.user ?? '').trim()
  const waNumber = typeof body.waNumber === 'undefined' ? undefined : String(body.waNumber ?? '').trim()
  const mapsUrl = typeof body.mapsUrl === 'undefined' ? undefined : String(body.mapsUrl ?? '').trim()
  const type = typeof body.type === 'undefined' ? undefined : String(body.type ?? '').trim()
  const ont = typeof body.ont === 'undefined' ? undefined : String(body.ont ?? '').trim()
  const paket = typeof body.paket === 'undefined' ? undefined : String(body.paket ?? '').trim()
  const notes = typeof body.notes === 'undefined' ? undefined : String(body.notes ?? '').trim()
  const problemCategory = typeof body.problemCategory === 'undefined' ? undefined : String(body.problemCategory ?? '').trim()
  const resolutionAction = typeof body.resolutionAction === 'undefined' ? undefined : String(body.resolutionAction ?? '').trim()
  const statusRaw = typeof body.status === 'undefined' ? undefined : String(body.status ?? '').trim().toUpperCase()

  if (customerName !== undefined && !customerName) return NextResponse.json({ error: 'Nama pelanggan wajib' }, { status: 400 })
  if (waNumber !== undefined && !waNumber) return NextResponse.json({ error: 'No WA wajib' }, { status: 400 })
  if (type !== undefined && !type) return NextResponse.json({ error: 'Type wajib' }, { status: 400 })

  const sets: string[] = []
  const values: unknown[] = []
  const addSet = (col: string, val: unknown) => {
    values.push(val)
    sets.push(`"${col}" = $${values.length}`)
  }

  if (customerName !== undefined) addSet('customerName', customerName)
  if (user !== undefined) addSet('user', user || null)
  if (waNumber !== undefined) addSet('waNumber', waNumber)
  if (mapsUrl !== undefined) addSet('mapsUrl', mapsUrl || null)
  if (type !== undefined) addSet('type', type)
  if (ont !== undefined) addSet('ont', ont || null)
  if (paket !== undefined) addSet('paket', paket || null)
  if (notes !== undefined) addSet('notes', notes || null)
  if (problemCategory !== undefined) addSet('problemCategory', problemCategory || null)
  if (resolutionAction !== undefined) addSet('resolutionAction', resolutionAction || null)

  if (statusRaw !== undefined) {
    if (!['OPEN', 'CLOSE'].includes(statusRaw)) return NextResponse.json({ error: 'Status tidak valid' }, { status: 400 })
    if (statusRaw === 'CLOSE') {
      return NextResponse.json({ error: 'Untuk CLOSE wajib isi Penanganan dan upload foto. Gunakan menu Close.' }, { status: 400 })
    }
    addSet('status', statusRaw)
    addSet('closedAt', null)
  }

  try {
    if (sets.length === 0) return NextResponse.json({ ok: true })
    values.push(ticketId)
    const ownerFilter = (normalizeRole(session.user.role) === 'MARKETING' && !isManager)
      ? (values.push(session.user.id), ` AND "createdById" = $${values.length}`)
      : ''
    const sql = `
      UPDATE "TroubleTicket"
      SET ${sets.join(', ')}, "updatedAt" = NOW()
      WHERE "id" = $${values.length - (ownerFilter ? 1 : 0)}${ownerFilter}
      RETURNING *;
    `
    const rows = await prisma.$queryRawUnsafe<unknown[]>(sql, ...values)
    if (rows.length === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(rows[0] ?? { ok: true })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg || 'Failed to update ticket' }, { status: 500 })
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const isManager = isMarketingServiceManager(session.user.role, session.user.position, session.user.division)
  if (!canMutateTroubleTicketRecords(session.user.role) && !isManager) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  await ensureTroubleTicketTableOnce().catch(() => {})

  const { id } = await params
  const ticketId = toInt(id)
  if (!ticketId) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  try {
    const isMarketing = normalizeRole(session.user.role) === 'MARKETING' && !isManager
    const rows = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `SELECT "id" FROM "TroubleTicket"
       WHERE ("id" = $1 OR "ticketNumber" = $1)
         AND ($2::int IS NULL OR "createdById" = $2)
       ORDER BY "openedAt" DESC LIMIT 1;`,
      ticketId,
      isMarketing ? session.user.id : null
    )
    const targetId = rows[0]?.id
    if (!targetId) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    await deletePhotosForTicket(targetId).catch(() => {})
    await prisma.$executeRawUnsafe(
      `DELETE FROM "TroubleTicket" WHERE "id" = $1 AND ($2::int IS NULL OR "createdById" = $2);`,
      targetId,
      isMarketing ? session.user.id : null
    )
    return NextResponse.json({ ok: true })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg || 'Failed to delete ticket' }, { status: 500 })
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const isManager = isMarketingServiceManager(session.user.role, session.user.position, session.user.division)
  if (!canMutateTroubleTicketRecords(session.user.role) && !isManager) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  await ensureTroubleTicketTableOnce().catch(() => {})

  const { id } = await params
  const ticketId = toInt(id)
  if (!ticketId) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const action = String(body.action ?? '').trim().toUpperCase()

  if (action !== 'TEMPORARY') {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  }

  try {
    const isMarketing = normalizeRole(session.user.role) === 'MARKETING' && !isManager
    const rows = await prisma.$queryRawUnsafe<Array<{ id: number; closedAt: unknown; temporaryAt: unknown; status: string }>>(
      `SELECT "id", "closedAt", "temporaryAt", "status" FROM "TroubleTicket"
       WHERE ("id" = $1 OR "ticketNumber" = $1)
         AND ($2::int IS NULL OR "createdById" = $2)
       ORDER BY "openedAt" DESC LIMIT 1;`,
      ticketId,
      isMarketing ? session.user.id : null
    )
    const ticket = rows[0]
    if (!ticket) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (ticket.closedAt || (ticket.status ?? '').toUpperCase() === 'CLOSE') {
      return NextResponse.json({ error: 'Ticket sudah di-close' }, { status: 400 })
    }
    if (ticket.temporaryAt) {
      return NextResponse.json({ error: 'Ticket sudah di-temporary' }, { status: 400 })
    }

    await prisma.$executeRawUnsafe(
      `UPDATE "TroubleTicket" SET "temporaryAt" = NOW(), "updatedAt" = NOW()
       WHERE "id" = $1 AND ($2::int IS NULL OR "createdById" = $2);`,
      ticket.id,
      isMarketing ? session.user.id : null
    )

    return NextResponse.json({ ok: true, temporaryAt: new Date() })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg || 'Failed to mark ticket as temporary' }, { status: 500 })
  }
}
