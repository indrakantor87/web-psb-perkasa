import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { syncTrackingUnitsForItem } from '@/lib/inventory-deployments'

export const runtime = 'nodejs'

type ItemRow = { id: number }

/**
 * Melengkapi unit tracking dari stok yang sudah ada.
 * Body opsional: { itemId } untuk satu barang, atau kosong untuk semua barang tracking.
 */
export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const body = (await request.json().catch(() => ({}))) as { itemId?: unknown }
    const itemIdParam = Number(body?.itemId)
    const hasItemFilter = Number.isInteger(itemIdParam) && itemIdParam > 0

    const items = hasItemFilter
      ? await prisma.$queryRaw<ItemRow[]>`
          SELECT "id" FROM "inventory_items" WHERE "id" = ${itemIdParam} AND "needsTracking" = true
        `
      : await prisma.$queryRaw<ItemRow[]>`
          SELECT "id" FROM "inventory_items" WHERE "needsTracking" = true
        `

    let created = 0
    const details: Array<{ itemId: number; created: number }> = []
    for (const item of items) {
      const result = await syncTrackingUnitsForItem(item.id)
      created += result.created
      if (result.created > 0) details.push(result)
    }

    return NextResponse.json({ created, details })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menyinkronkan unit tracking.')
  }
}
