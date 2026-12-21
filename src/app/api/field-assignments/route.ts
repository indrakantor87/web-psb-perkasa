import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { canManageFieldAssignments, canViewFieldCheckpoints } from '@/lib/access'
import { forbiddenResponse, unauthorizedResponse } from '@/lib/access-server'
import { ensureFieldCheckpointTablesOnce } from '@/lib/field-checkpoint-schema'
import { jakartaStartOfDayFromKey } from '@/lib/field-checkpoint'
import { jakartaDayKey, jakartaMonthRange } from '@/lib/jakarta-time'
import {
  getMarketingActivityDirectory,
  resolveMarketingActivityName,
} from '@/lib/marketing-activity-directory'

export const runtime = 'nodejs'

const assignmentInclude = {
  areaPagi: { select: { id: true, name: true } },
  areaSore: { select: { id: true, name: true } },
} as const

type AssignmentWithAreas = Prisma.FieldAssignmentGetPayload<{ include: typeof assignmentInclude }>

function serializeAssignment(assignment: AssignmentWithAreas) {
  return {
    id: assignment.id,
    date: jakartaDayKey(assignment.date),
    marketingName: assignment.marketingName,
    areaPagi: assignment.areaPagi ?? null,
    areaSore: assignment.areaSore ?? null,
    notes: assignment.notes,
    status: assignment.status,
  }
}

function parseOptionalInt(value: unknown): number | null {
  if (value === null || typeof value === 'undefined' || value === '') return null
  const n = parseInt(String(value), 10)
  return Number.isFinite(n) ? n : null
}

async function resolveAreaId(value: unknown): Promise<number | null> {
  const id = parseOptionalInt(value)
  if (id === null || id <= 0) return null
  const area = await prisma.coveredArea.findUnique({ where: { id }, select: { id: true } })
  return area ? area.id : null
}

function buildMonthFilter(
  monthParam: string | null,
  yearParam: string | null
): Prisma.FieldAssignmentWhereInput['date'] | null {
  if (!monthParam || !yearParam) return null
  const month = parseInt(monthParam, 10)
  const year = parseInt(yearParam, 10)
  if (!Number.isFinite(month) || !Number.isFinite(year) || month < 1 || month > 12) return null
  const { start, end } = jakartaMonthRange(year, month)
  return { gte: start, lt: end }
}

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) return unauthorizedResponse()
  const { role, position, subdivision, division, name } = session.user
  if (!canViewFieldCheckpoints(role, position, subdivision, division)) return forbiddenResponse()

  await ensureFieldCheckpointTablesOnce()

  const { searchParams } = new URL(request.url)
  const dateParam = searchParams.get('date')
  const monthParam = searchParams.get('month')
  const yearParam = searchParams.get('year')
  const marketingParam = (searchParams.get('marketing') ?? '').trim()

  const where: Prisma.FieldAssignmentWhereInput = {}

  if (dateParam) {
    const day = jakartaStartOfDayFromKey(dateParam)
    if (!day) return NextResponse.json({ error: 'Tanggal tidak valid' }, { status: 400 })
    where.date = day
  } else {
    const range = buildMonthFilter(monthParam, yearParam)
    if (range) where.date = range
  }

  if (!canManageFieldAssignments(role, position, subdivision, division)) {
    // Sales hanya melihat penugasan miliknya sendiri.
    where.marketingName = { equals: name, mode: 'insensitive' }
  } else if (marketingParam) {
    where.marketingName = { contains: marketingParam, mode: 'insensitive' }
  }

  try {
    const assignments = await prisma.fieldAssignment.findMany({
      where,
      include: assignmentInclude,
      orderBy: [{ date: 'desc' }, { marketingName: 'asc' }],
    })
    return NextResponse.json(assignments.map(serializeAssignment))
  } catch (error) {
    console.error('Failed to fetch field assignments:', error)
    return NextResponse.json({ error: 'Failed to fetch assignments' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return unauthorizedResponse()
  const { role, position, subdivision, division } = session.user
  if (!canManageFieldAssignments(role, position, subdivision, division)) return forbiddenResponse()

  await ensureFieldCheckpointTablesOnce()

  try {
    const body = await request.json()
    const { date, marketingName, areaPagiId, areaSoreId, notes, status } = body

    const day = jakartaStartOfDayFromKey(date)
    if (!day) return NextResponse.json({ error: 'Tanggal tidak valid' }, { status: 400 })

    const directory = await getMarketingActivityDirectory()
    const resolvedName = resolveMarketingActivityName(marketingName, directory)
    if (!resolvedName) {
      return NextResponse.json(
        { error: 'Nama marketing tidak valid atau bukan bagian tim sales' },
        { status: 400 }
      )
    }

    const [pagiId, soreId] = await Promise.all([resolveAreaId(areaPagiId), resolveAreaId(areaSoreId)])
    if (!pagiId && !soreId) {
      return NextResponse.json({ error: 'Minimal satu area (pagi/sore) harus dipilih' }, { status: 400 })
    }

    const notesValue = typeof notes === 'string' ? notes.trim().replace(/\s+/g, ' ') : ''
    const statusValue =
      typeof status === 'string' && status.trim() ? status.trim().toUpperCase() : 'ACTIVE'

    const assignment = await prisma.fieldAssignment.upsert({
      where: { date_marketingName: { date: day, marketingName: resolvedName } },
      create: {
        date: day,
        marketingName: resolvedName,
        areaPagiId: pagiId,
        areaSoreId: soreId,
        notes: notesValue || null,
        status: statusValue,
        createdById: session.user.id,
      },
      update: {
        areaPagiId: pagiId,
        areaSoreId: soreId,
        notes: notesValue || null,
        status: statusValue,
      },
      include: assignmentInclude,
    })

    return NextResponse.json(serializeAssignment(assignment))
  } catch (error) {
    console.error('Failed to save field assignment:', error)
    return NextResponse.json({ error: 'Failed to save assignment' }, { status: 500 })
  }
}
