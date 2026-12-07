import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { normalizeInventoryRow } from '@/lib/inventory'

export const runtime = 'nodejs'

type SummaryRow = {
  totalItems: number
  totalStock: number
  lowStockCount: number
  openRequests: number
  stockInThisMonth: number
  stockOutThisMonth: number
}

const SUMMARY_NUMBER_KEYS = [
  'totalItems',
  'totalStock',
  'lowStockCount',
  'openRequests',
  'stockInThisMonth',
  'stockOutThisMonth',
] as const

export async function GET() {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const rows = await prisma.$queryRaw<SummaryRow[]>`
      SELECT
        (SELECT COUNT(*) FROM "inventory_items")::int AS "totalItems",
        (SELECT COALESCE(SUM(CASE WHEN "type" = 'IN' THEN "quantity" ELSE -"quantity" END), 0)
           FROM "inventory_stock_movements")::int AS "totalStock",
        (SELECT COUNT(*) FROM (
            SELECT i."id", i."minStock",
              COALESCE(SUM(CASE WHEN m."type" = 'IN' THEN m."quantity"
                                WHEN m."type" = 'OUT' THEN -m."quantity" ELSE 0 END), 0) AS stock
            FROM "inventory_items" i
            LEFT JOIN "inventory_stock_movements" m ON m."itemId" = i."id"
            GROUP BY i."id"
         ) t WHERE t.stock < t."minStock")::int AS "lowStockCount",
        (SELECT COUNT(*) FROM "inventory_requests" WHERE "status" = 'OPEN')::int AS "openRequests",
        (SELECT COALESCE(SUM("quantity"), 0) FROM "inventory_stock_movements"
           WHERE "type" = 'IN' AND date_trunc('month', "date") = date_trunc('month', CURRENT_DATE))::int AS "stockInThisMonth",
        (SELECT COALESCE(SUM("quantity"), 0) FROM "inventory_stock_movements"
           WHERE "type" = 'OUT' AND date_trunc('month', "date") = date_trunc('month', CURRENT_DATE))::int AS "stockOutThisMonth"
    `
    const summary = rows[0] ?? {
      totalItems: 0,
      totalStock: 0,
      lowStockCount: 0,
      openRequests: 0,
      stockInThisMonth: 0,
      stockOutThisMonth: 0,
    }
    return NextResponse.json(normalizeInventoryRow(summary, SUMMARY_NUMBER_KEYS))
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat ringkasan inventory.')
  }
}
