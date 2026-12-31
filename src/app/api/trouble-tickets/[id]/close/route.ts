import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { saveTicketPhotos } from '@/lib/trouble-ticket-photo-store'
import { canMutateTroubleTicketRecords, isMarketingServiceManager, normalizeRole } from '@/lib/access'
import { validateCloseMeasurements } from '@/lib/trouble-ticket-close-validation'
import { sendPushToUsers } from '@/lib/push'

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
      "periodMonth" INT,
      "periodYear" INT,
      "customerName" TEXT NOT NULL,
      "user" TEXT,
      "waNumber" TEXT NOT NULL,
      "mapsUrl" TEXT,
      "type" TEXT NOT NULL,
      "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "closedAt" TIMESTAMP(3),
      "notes" TEXT,
      "closeNotes" TEXT,
      "closePhotos" TEXT[],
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

function normalizePhotos(files: File[]) {
  const limited = files.slice(0, 10)
  const validTypes = new Set([
    'image/jpeg',
    'image/png',
    'image/jpg',
    'image/webp',
    'image/heic',
    'image/heif',
    'image/heic-sequence',
    'image/heif-sequence',
  ])
  for (const f of limited) {
    if (!validTypes.has(f.type)) throw new Error(`Format file tidak didukung: ${f.type}`)
    if (f.size > 10 * 1024 * 1024) throw new Error('Ukuran file maksimal 10MB')
  }
  return limited
}

export async function POST(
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

  try {
    const isMarketing = normalizeRole(session.user.role) === 'MARKETING' && !isManager
    const idMatch = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
      `SELECT "id"
       FROM "TroubleTicket"
       WHERE "id" = $1
         AND ($2::int IS NULL OR "createdById" = $2)
       LIMIT 1;`,
      ticketId,
      isMarketing ? session.user.id : null
    )
    const targetId =
      idMatch[0]?.id ??
      (
        await prisma.$queryRawUnsafe<Array<{ id: number }>>(
          `SELECT "id"
           FROM "TroubleTicket"
           WHERE "ticketNumber" = $1
             AND ($2::int IS NULL OR "createdById" = $2)
           ORDER BY "openedAt" DESC
           LIMIT 1;`,
          ticketId,
          isMarketing ? session.user.id : null
        )
      )[0]?.id
    if (!targetId) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const formData = await request.formData()
    const closeNotes = String(formData.get('closeNotes') ?? '').trim()
    // Nama teknisi yang menangani (wajib 1, opsional 1). Dinormalisasi: rapikan
    // spasi ganda + buang duplikat (tanpa peduli besar-kecil huruf) agar rekap
    // kinerja global per nama teknisi tidak terpecah.
    const seenTeknisi = new Set<string>()
    const teknisiNames: string[] = []
    for (const raw of formData.getAll('teknisiNames')) {
      const name = String(raw ?? '').replace(/\s+/g, ' ').trim()
      if (!name) continue
      const key = name.toLowerCase()
      if (seenTeknisi.has(key)) continue
      seenTeknisi.add(key)
      teknisiNames.push(name)
      if (teknisiNames.length === 2) break
    }
    const rawActions = formData.getAll('resolutionActions')
    const resolutionActions = rawActions
      .map((x) => String(x ?? '').trim())
      .filter(Boolean)
      .slice(0, 10)
    if (resolutionActions.length === 0) {
      const single = String(formData.get('resolutionAction') ?? '').trim()
      if (single) resolutionActions.push(single)
    }
    const joinedResolution = resolutionActions.join(' + ')
    const rawFiles = formData.getAll('photos')
    const files = rawFiles.filter((entry): entry is File => {
      return typeof entry !== 'string' && typeof (entry as File).arrayBuffer === 'function'
    })
    const normalized = normalizePhotos(files)
    if (resolutionActions.length === 0) return NextResponse.json({ error: 'Tindakan wajib dipilih minimal 1' }, { status: 400 })
    if (teknisiNames.length === 0) return NextResponse.json({ error: 'Nama teknisi wajib diisi minimal 1' }, { status: 400 })
    if (!closeNotes) return NextResponse.json({ error: 'Penanganan wajib diisi' }, { status: 400 })
    if (normalized.length === 0) return NextResponse.json({ error: 'Upload minimal 1 foto penanganan' }, { status: 400 })
    const measurements = validateCloseMeasurements({
      redaman: formData.get('redaman'),
      closeLat: formData.get('closeLat'),
      closeLng: formData.get('closeLng'),
    })
    if (!measurements.ok) return NextResponse.json({ error: measurements.error }, { status: 400 })
    await saveTicketPhotos(targetId, normalized)

    const closeBy = String(session.user.name ?? session.user.username ?? '').trim() || null
    const closeNotesVal = closeNotes || null
    const rows = await prisma.$queryRawUnsafe<
      Array<{ id: number; customerName: string | null; ticketCode: string | null; createdById: number | null }>
    >(
      `UPDATE "TroubleTicket"
       SET "status" = 'CLOSE',
           "closedAt" = NOW(),
           "closeNotes" = $2,
           "closePhotos" = NULL,
           "closeBy" = $3,
           "resolutionActions" = $4,
           "resolutionAction" = $5,
           "redaman" = $7,
           "closeLat" = $8,
           "closeLng" = $9,
           "teknisi" = $10,
           "updatedAt" = NOW()
       WHERE "id" = $1
         AND ($6::int IS NULL OR "createdById" = $6)
       RETURNING "id", "customerName", "ticketCode", "createdById";`,
      targetId,
      closeNotesVal,
      closeBy,
      resolutionActions.length ? resolutionActions : null,
      joinedResolution || null,
      isMarketing ? session.user.id : null,
      measurements.value.redaman,
      measurements.value.closeLat,
      measurements.value.closeLng,
      teknisiNames.join(', ')
    )
    if (!rows[0]) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    // Notifikasi ke pembuat tiket (analog "PSB Terpasang" pada modul PSB).
    try {
      const updated = rows[0]
      const customer = String(updated.customerName ?? '').trim()
      const code = String(updated.ticketCode ?? '').trim() || `#${targetId}`
      await sendPushToUsers([Number(updated.createdById ?? 0)].filter((n) => n > 0), {
        title: 'Trouble Ticket Selesai',
        body: `${[code, customer].filter(Boolean).join(' - ')} telah selesai ditangani`,
        data: {
          type: 'trouble-closed',
          module: 'trouble-ticket',
          ticketId: targetId,
          target: `/trouble-ticket?focus=${targetId}`,
        },
      })
    } catch {}

    return NextResponse.json({ ok: true })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg || 'Failed to close ticket' }, { status: 500 })
  }
}
