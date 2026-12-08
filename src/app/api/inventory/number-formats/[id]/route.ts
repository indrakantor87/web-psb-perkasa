import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { buildInventoryNumber, normalizeInventoryRow, parseInventoryNumberFormatInput } from '@/lib/inventory'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }
type NumberFormatRow = { id: number; jenis: string; pattern: string; nextNumber: number }

export async function PATCH(request: Request, { params }: RouteContext) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const { id } = await params
    const formatId = Number(id)
    if (!Number.isInteger(formatId) || formatId <= 0) {
      return NextResponse.json({ error: 'Data tidak ditemukan.' }, { status: 404 })
    }

    const body = await request.json().catch(() => ({}))
    const payload = parseInventoryNumberFormatInput(body)
    if (!payload) {
      return NextResponse.json(
        { error: 'Data tidak valid. Pola wajib memuat token {0000} sebagai nomor urut.' },
        { status: 400 }
      )
    }

    const duplicate = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "inventory_number_formats"
      WHERE LOWER("jenis") = LOWER(${payload.jenis}) AND "id" <> ${formatId}
      LIMIT 1
    `
    if (duplicate.length > 0) {
      return NextResponse.json({ error: 'Jenis tersebut sudah memiliki pola No. Inventory.' }, { status: 409 })
    }

    const updated = await prisma.$queryRaw<NumberFormatRow[]>`
      UPDATE "inventory_number_formats"
      SET "jenis" = ${payload.jenis}, "pattern" = ${payload.pattern},
          "nextNumber" = ${payload.nextNumber}, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${formatId}
      RETURNING "id", "jenis", "pattern", "nextNumber"
    `
    if (updated.length === 0) {
      return NextResponse.json({ error: 'Data tidak ditemukan.' }, { status: 404 })
    }

    const row = normalizeInventoryRow(updated[0], ['id', 'nextNumber']) as NumberFormatRow
    return NextResponse.json({
      ...row,
      preview: buildInventoryNumber(row.pattern, row.jenis, row.nextNumber),
    })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memperbarui master No. Inventory.')
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const { id } = await params
    const formatId = Number(id)
    if (!Number.isInteger(formatId) || formatId <= 0) {
      return NextResponse.json({ error: 'Data tidak ditemukan.' }, { status: 404 })
    }

    const deleted = await prisma.$queryRaw<Array<{ id: number }>>`
      DELETE FROM "inventory_number_formats" WHERE "id" = ${formatId} RETURNING "id"
    `
    if (deleted.length === 0) {
      return NextResponse.json({ error: 'Data tidak ditemukan.' }, { status: 404 })
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menghapus master No. Inventory.')
  }
}
