import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { INVENTORY_LIST_LIMIT, isInventoryRequestStatus, normalizeInventoryRow, parseInventoryRequestInput } from '@/lib/inventory'

export const runtime = 'nodejs'

type RequestRow = {
  id: number
  itemId: number
  itemCode: string | null
  itemName: string | null
  unit: string | null
  quantity: number
  requesterName: string
  requesterDivision: string
  status: string
  note: string
  processedByName: string | null
  processedAt: string | null
  createdAt: string
}

const REQUEST_NUMBER_KEYS = ['id', 'itemId', 'quantity'] as const

export async function GET(request: Request) {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const statusParam = String(new URL(request.url).searchParams.get('status') ?? '').trim().toUpperCase()
    const hasStatusFilter = isInventoryRequestStatus(statusParam)

    const rows = hasStatusFilter
      ? await prisma.$queryRaw<RequestRow[]>`
          SELECT r."id", r."itemId", i."code" AS "itemCode", i."name" AS "itemName", i."unit",
            r."quantity", r."requesterName", r."requesterDivision", r."status", r."note",
            r."processedByName",
            to_char(r."processedAt", 'YYYY-MM-DD HH24:MI') AS "processedAt",
            to_char(r."createdAt", 'YYYY-MM-DD HH24:MI') AS "createdAt"
          FROM "inventory_requests" r
          JOIN "inventory_items" i ON i."id" = r."itemId"
          WHERE r."status" = ${statusParam}
          ORDER BY r."createdAt" DESC
          LIMIT ${INVENTORY_LIST_LIMIT}
        `
      : await prisma.$queryRaw<RequestRow[]>`
          SELECT r."id", r."itemId", i."code" AS "itemCode", i."name" AS "itemName", i."unit",
            r."quantity", r."requesterName", r."requesterDivision", r."status", r."note",
            r."processedByName",
            to_char(r."processedAt", 'YYYY-MM-DD HH24:MI') AS "processedAt",
            to_char(r."createdAt", 'YYYY-MM-DD HH24:MI') AS "createdAt"
          FROM "inventory_requests" r
          JOIN "inventory_items" i ON i."id" = r."itemId"
          ORDER BY r."createdAt" DESC
          LIMIT ${INVENTORY_LIST_LIMIT}
        `

    return NextResponse.json(rows.map((row) => normalizeInventoryRow(row, REQUEST_NUMBER_KEYS)))
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat permintaan barang.')
  }
}

export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const payload = parseInventoryRequestInput(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json({ error: 'Data permintaan barang tidak valid.' }, { status: 400 })
    }

    const item = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "inventory_items" WHERE "id" = ${payload.itemId} LIMIT 1
    `
    if (item.length === 0) {
      return NextResponse.json({ error: 'Barang tidak ditemukan.' }, { status: 404 })
    }

    const created = await prisma.$queryRaw<Array<{ id: number }>>`
      INSERT INTO "inventory_requests"
        ("itemId", "quantity", "requesterName", "requesterDivision", "status", "note")
      VALUES
        (${payload.itemId}, ${payload.quantity}, ${payload.requesterName}, ${payload.requesterDivision}, 'OPEN', ${payload.note})
      RETURNING "id"
    `

    return NextResponse.json({ id: created[0].id, ...payload, status: 'OPEN' }, { status: 201 })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menyimpan permintaan barang.')
  }
}
