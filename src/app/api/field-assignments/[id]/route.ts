import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { canManageFieldAssignments } from '@/lib/access'
import { forbiddenResponse, unauthorizedResponse } from '@/lib/access-server'
import { ensureFieldCheckpointTablesOnce } from '@/lib/field-checkpoint-schema'
import { jakartaDayKey } from '@/lib/jakarta-time'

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

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return unauthorizedResponse()
  const { role, position, subdivision, division } = session.user
  if (!canManageFieldAssignments(role, position, subdivision, division)) return forbiddenResponse()

  await ensureFieldCheckpointTablesOnce()

  const { id } = await params
  const assignmentId = parseInt(id, 10)
  if (!Number.isFinite(assignmentId)) {
    return NextResponse.json({ error: 'ID penugasan tidak valid' }, { status: 400 })
  }

  try {
    const existing = await prisma.fieldAssignment.findUnique({ where: { id: assignmentId } })
    if (!existing) return NextResponse.json({ error: 'Penugasan tidak ditemukan' }, { status: 404 })

    const body = await request.json()
    const { areaPagiId, areaSoreId, notes, status } = body

    const updateData: Prisma.FieldAssignmentUncheckedUpdateInput = {}

    if (typeof areaPagiId !== 'undefined') {
      updateData.areaPagiId = await resolveAreaId(areaPagiId)
    }
    if (typeof areaSoreId !== 'undefined') {
      updateData.areaSoreId = await resolveAreaId(areaSoreId)
    }
    if (typeof notes === 'string') {
      updateData.notes = notes.trim().replace(/\s+/g, ' ') || null
    }
    if (typeof status === 'string' && status.trim()) {
      updateData.status = status.trim().toUpperCase()
    }

    const nextPagi = typeof updateData.areaPagiId !== 'undefined' ? updateData.areaPagiId : existing.areaPagiId
    const nextSore = typeof updateData.areaSoreId !== 'undefined' ? updateData.areaSoreId : existing.areaSoreId
    if (!nextPagi && !nextSore) {
      return NextResponse.json({ error: 'Minimal satu area (pagi/sore) harus dipilih' }, { status: 400 })
    }

    const updated = await prisma.fieldAssignment.update({
      where: { id: assignmentId },
      data: updateData,
      include: assignmentInclude,
    })

    return NextResponse.json(serializeAssignment(updated))
  } catch (error) {
    console.error('Failed to update field assignment:', error)
    return NextResponse.json({ error: 'Failed to update assignment' }, { status: 500 })
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return unauthorizedResponse()
  const { role, position, subdivision, division } = session.user
  if (!canManageFieldAssignments(role, position, subdivision, division)) return forbiddenResponse()

  await ensureFieldCheckpointTablesOnce()

  const { id } = await params
  const assignmentId = parseInt(id, 10)
  if (!Number.isFinite(assignmentId)) {
    return NextResponse.json({ error: 'ID penugasan tidak valid' }, { status: 400 })
  }

  try {
    // Tabel dibuat tanpa foreign key, jadi checkpoint dihapus manual dulu.
    await prisma.fieldCheckpoint.deleteMany({ where: { assignmentId } })
    await prisma.fieldAssignment.delete({ where: { id: assignmentId } })
    return NextResponse.json({ message: 'Penugasan dihapus' })
  } catch (error) {
    console.error('Failed to delete field assignment:', error)
    return NextResponse.json({ error: 'Failed to delete assignment' }, { status: 500 })
  }
}
