import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { normalizeInventoryRow, parseInventoryItemInput } from '@/lib/inventory'

export const runtime = 'nodejs'

type ItemRow = {
  id: number
  code: string
  name: string
  unit: string
  categoryId: number | null
  categoryName: string | null
  minStock: number
  notes: string
  stock: number
  pic: string
  location: string
  condition: string
  purchaseDate: string | null
  issueDate: string | null
  price: number | null
  needsTracking: boolean
}

const ITEM_NUMBER_KEYS = ['id', 'categoryId', 'minStock', 'stock'] as const

// Harga boleh kosong: bila NULL biarkan tetap NULL agar UI menampilkan "-",
// bukan "Rp 0" yang menyesatkan.
function mapItemRow(row: ItemRow) {
  const normalized = normalizeInventoryRow(row, ITEM_NUMBER_KEYS)
  const rawPrice = (row as { price?: unknown }).price
  return {
    ...normalized,
    price: rawPrice === null || rawPrice === undefined ? null : Number(rawPrice),
  }
}

export async function GET() {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const rows = await prisma.$queryRaw<ItemRow[]>`
      SELECT i."id", i."code", i."name", i."unit", i."categoryId",
        c."name" AS "categoryName", i."minStock", i."notes",
        i."pic", i."location", i."condition", i."purchaseDate",
        i."issueDate", i."price", i."needsTracking",
        COALESCE(SUM(
          CASE WHEN m."type" = 'IN' THEN m."quantity"
               WHEN m."type" = 'OUT' THEN -m."quantity"
               ELSE 0 END
        ), 0)::int AS "stock"
      FROM "inventory_items" i
      LEFT JOIN "inventory_categories" c ON c."id" = i."categoryId"
      LEFT JOIN "inventory_stock_movements" m ON m."itemId" = i."id"
      GROUP BY i."id", c."name"
      ORDER BY i."name" ASC
    `
    return NextResponse.json(rows.map(mapItemRow))
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat data barang.')
  }
}

export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const payload = parseInventoryItemInput(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json({ error: 'Data barang tidak valid.' }, { status: 400 })
    }

    const duplicate = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "inventory_items" WHERE LOWER("code") = LOWER(${payload.code}) LIMIT 1
    `
    if (duplicate.length > 0) {
      return NextResponse.json({ error: 'Kode barang sudah digunakan.' }, { status: 409 })
    }

    const created = await prisma.$queryRaw<Array<{ id: number }>>`
      INSERT INTO "inventory_items"
        ("code", "name", "unit", "categoryId", "minStock", "notes",
         "pic", "location", "condition", "purchaseDate", "issueDate", "price", "needsTracking")
      VALUES
        (${payload.code}, ${payload.name}, ${payload.unit}, ${payload.categoryId},
         ${payload.minStock}, ${payload.notes}, ${payload.pic}, ${payload.location},
         ${payload.condition}, ${payload.purchaseDate ?? null}::date,
         ${payload.issueDate ?? null}::date, ${payload.price ?? null}, ${payload.needsTracking})
      RETURNING "id"
    `

    return NextResponse.json({ ...payload, id: created[0].id, categoryName: null, stock: 0 }, { status: 201 })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menyimpan barang.')
  }
}
