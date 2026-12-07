import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'

export const runtime = 'nodejs'

type DamagedRow = {
  id: number
  type: string
  name: string
  reason: string
  createdAt: Date | string
}

/** Daftar unit barang rusak (mis. dari impor Laporan Modem Rusak). */
export async function GET() {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const rows = await prisma.$queryRaw<DamagedRow[]>`
      SELECT "id", "type", "name", "reason", "createdAt"
      FROM "inventory_damaged_items"
      ORDER BY "type" ASC, "name" ASC, "id" ASC
    `
    return NextResponse.json(
      rows.map((row) => ({
        id: row.id,
        type: row.type,
        name: row.name,
        reason: row.reason,
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      }))
    )
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat daftar barang rusak.')
  }
}
