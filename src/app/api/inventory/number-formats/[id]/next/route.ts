import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { buildInventoryNumber } from '@/lib/inventory'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

type AllocatedRow = {
  jenis: string
  pattern: string
  allocated: number
}

/**
 * Ambil nomor berikutnya untuk satu jenis inventory.
 * Penambahan nomor dilakukan atomik (UPDATE ... RETURNING) agar
 * dua permintaan bersamaan tidak menerima nomor yang sama.
 */
export async function POST(_request: Request, { params }: RouteContext) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const { id } = await params
    const formatId = Number(id)
    if (!Number.isInteger(formatId) || formatId <= 0) {
      return NextResponse.json({ error: 'Jenis No. Inventory tidak ditemukan.' }, { status: 404 })
    }

    const rows = await prisma.$queryRaw<AllocatedRow[]>`
      UPDATE "inventory_number_formats"
      SET "nextNumber" = "nextNumber" + 1, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${formatId}
      RETURNING "jenis", "pattern", ("nextNumber" - 1)::int AS "allocated"
    `
    if (rows.length === 0) {
      return NextResponse.json({ error: 'Jenis No. Inventory tidak ditemukan.' }, { status: 404 })
    }

    const row = rows[0]
    return NextResponse.json({
      number: buildInventoryNumber(row.pattern, row.jenis, Number(row.allocated)),
      nextNumber: Number(row.allocated) + 1,
    })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal membuat nomor inventory.')
  }
}
