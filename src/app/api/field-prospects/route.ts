import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { canManageFieldAssignments, canSubmitFieldProspect, canViewFieldProspects } from '@/lib/access'
import { forbiddenResponse, requireSession, unauthorizedResponse } from '@/lib/access-server'
import { ensureFieldCheckpointTablesOnce } from '@/lib/field-checkpoint-schema'
import {
  CHECKPOINT_SESSION_LABELS,
  jakartaHour,
  jakartaStartOfDay,
  jakartaStartOfDayFromKey,
} from '@/lib/field-checkpoint'
import { jakartaDayKey, jakartaMonthRange } from '@/lib/jakarta-time'

export const runtime = 'nodejs'

const prospectInclude = {
  area: { select: { id: true, name: true } },
} as const

type ProspectWithRelations = Prisma.FieldProspectGetPayload<{ include: typeof prospectInclude }>

function serializeProspect(prospect: ProspectWithRelations) {
  return {
    id: prospect.id,
    assignmentId: prospect.assignmentId,
    marketingName: prospect.marketingName,
    date: jakartaDayKey(prospect.date),
    session: prospect.session,
    area: prospect.area ?? null,
    name: prospect.name,
    phone: prospect.phone,
    address: prospect.address,
    packageInterest: prospect.packageInterest ?? null,
    notes: prospect.notes ?? null,
    createdAt: prospect.createdAt.toISOString(),
  }
}

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) return unauthorizedResponse()
  const { role, position, subdivision, division, name } = session.user
  if (!canViewFieldProspects(role, position, subdivision, division)) return forbiddenResponse()

  await ensureFieldCheckpointTablesOnce()

  const { searchParams } = new URL(request.url)
  const dateParam = searchParams.get('date')
  const monthParam = searchParams.get('month')
  const yearParam = searchParams.get('year')
  const marketingParam = (searchParams.get('marketing') ?? '').trim()
  const areaParam = (searchParams.get('area') ?? '').trim()

  const where: Prisma.FieldProspectWhereInput = {}

  if (dateParam) {
    const day = jakartaStartOfDayFromKey(dateParam)
    if (!day) return NextResponse.json({ error: 'Tanggal tidak valid' }, { status: 400 })
    where.date = day
  } else if (monthParam && yearParam) {
    const month = parseInt(monthParam, 10)
    const year = parseInt(yearParam, 10)
    if (!Number.isFinite(month) || !Number.isFinite(year) || month < 1 || month > 12) {
      return NextResponse.json({ error: 'Periode tidak valid' }, { status: 400 })
    }
    const { start, end } = jakartaMonthRange(year, month)
    where.date = { gte: start, lt: end }
  }

  if (!canManageFieldAssignments(role, position, subdivision, division)) {
    where.marketingName = { equals: name, mode: 'insensitive' }
  } else if (marketingParam) {
    where.marketingName = { contains: marketingParam, mode: 'insensitive' }
  }

  if (areaParam) {
    where.area = { name: { equals: areaParam, mode: 'insensitive' } }
  }

  try {
    const prospects = await prisma.fieldProspect.findMany({
      where,
      include: prospectInclude,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    })
    return NextResponse.json(prospects.map(serializeProspect))
  } catch (error) {
    console.error('Failed to fetch field prospects:', error)
    return NextResponse.json({ error: 'Failed to fetch prospects' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return unauthorizedResponse()
  if (!canSubmitFieldProspect(session.user.role)) return forbiddenResponse()
  const activeSession = requireSession(session)

  await ensureFieldCheckpointTablesOnce()

  try {
    const body = await request.json()
    const { name, phone, address, packageInterest, notes } = body

    const nameValue = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : ''
    const phoneValue = typeof phone === 'string' ? phone.trim() : ''
    const addressValue = typeof address === 'string' ? address.trim().replace(/\s+/g, ' ') : ''
    const packageValue =
      typeof packageInterest === 'string' ? packageInterest.trim().slice(0, 100) || null : null
    const notesValue = typeof notes === 'string' ? notes.trim().replace(/\s+/g, ' ').slice(0, 500) || null : null

    if (!nameValue) {
      return NextResponse.json({ error: 'Nama prospek wajib diisi' }, { status: 400 })
    }
    if (!phoneValue) {
      return NextResponse.json({ error: 'Nomor HP/WA wajib diisi' }, { status: 400 })
    }
    if (!addressValue) {
      return NextResponse.json({ error: 'Alamat wajib diisi' }, { status: 400 })
    }

    const now = new Date()
    const day = jakartaStartOfDay(now)
    const marketingName = activeSession.user.name

    // Sesi ditentukan otomatis dari jam saat ini (WIB), konsisten dengan Check Point.
    const checkpointSession = jakartaHour(now) < 12 ? 'PAGI' : 'SORE'

    const assignment = await prisma.fieldAssignment.findFirst({
      where: { date: day, marketingName: { equals: marketingName, mode: 'insensitive' } },
    })

    if (!assignment) {
      return NextResponse.json(
        { error: 'Belum ada penugasan dari SPV untuk hari ini. Hubungi SPV Anda.' },
        { status: 400 },
      )
    }
    if (assignment.status && assignment.status.toUpperCase() !== 'ACTIVE') {
      return NextResponse.json({ error: 'Penugasan hari ini tidak aktif' }, { status: 400 })
    }

    const areaId = checkpointSession === 'PAGI' ? assignment.areaPagiId : assignment.areaSoreId

    const prospect = await prisma.fieldProspect.create({
      data: {
        assignmentId: assignment.id,
        marketingName,
        date: day,
        session: checkpointSession,
        areaId,
        name: nameValue,
        phone: phoneValue,
        address: addressValue,
        packageInterest: packageValue,
        notes: notesValue,
      },
      include: prospectInclude,
    })

    return NextResponse.json({
      ...serializeProspect(prospect),
      sessionLabel: CHECKPOINT_SESSION_LABELS[checkpointSession].label,
    })
  } catch (error) {
    console.error('Failed to submit field prospect:', error)
    return NextResponse.json({ error: 'Failed to submit prospect' }, { status: 500 })
  }
}
