import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { INVENTORY_LIST_LIMIT, normalizeInventoryRow, parseInventoryMovementInput } from '@/lib/inventory'

export const runtime = 'nodejs'

type MovementRow = {
  id: number
  itemId: number
  itemCode: string | null
  itemName: string | null
  unit: string | null
  type: string
  quantity: number
  date: string
  code: string
  partyName: string
  note: string
  createdByName: string | null
  createdAt: string
}

const MOVEMENT_NUMBER_KEYS = ['id', 'itemId', 'quantity'] as const

export async function GET(request: Request) {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const params = new URL(request.url).searchParams
    const itemIdParam = Number(params.get('itemId'))
    const hasItemFilter = Number.isInteger(itemIdParam) && itemIdParam > 0

    const rows = hasItemFilter
      ? await prisma.$queryRaw<MovementRow[]>`
          SELECT m."id", m."itemId", i."code" AS "itemCode", i."name" AS "itemName", i."unit",
            m."type", m."quantity", to_char(m."date", 'YYYY-MM-DD') AS "date",
            m."code", m."partyName", m."note", m."createdByName",
            to_char(m."createdAt", 'YYYY-MM-DD HH24:MI') AS "createdAt"
          FROM "inventory_stock_movements" m
          JOIN "inventory_items" i ON i."id" = m."itemId"
          WHERE m."itemId" = ${itemIdParam}
          ORDER BY m."date" DESC, m."id" DESC
          LIMIT ${INVENTORY_LIST_LIMIT}
        `
      : await prisma.$queryRaw<MovementRow[]>`
          SELECT m."id", m."itemId", i."code" AS "itemCode", i."name" AS "itemName", i."unit",
            m."type", m."quantity", to_char(m."date", 'YYYY-MM-DD') AS "date",
            m."code", m."partyName", m."note", m."createdByName",
            to_char(m."createdAt", 'YYYY-MM-DD HH24:MI') AS "createdAt"
          FROM "inventory_stock_movements" m
          JOIN "inventory_items" i ON i."id" = m."itemId"
          ORDER BY m."date" DESC, m."id" DESC
          LIMIT ${INVENTORY_LIST_LIMIT}
        `

    return NextResponse.json(rows.map((row) => normalizeInventoryRow(row, MOVEMENT_NUMBER_KEYS)))
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat mutasi stok.')
  }
}

export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const payload = parseInventoryMovementInput(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json({ error: 'Data mutasi stok tidak valid.' }, { status: 400 })
    }

    const item = await prisma.$queryRaw<Array<{ id: number; code: string; name: string; unit: string }>>`
      SELECT "id", "code", "name", "unit" FROM "inventory_items" WHERE "id" = ${payload.itemId} LIMIT 1
    `
    if (item.length === 0) {
      return NextResponse.json({ error: 'Barang tidak ditemukan.' }, { status: 404 })
    }

    const created = await prisma.$queryRaw<Array<{ id: number }>>`
      INSERT INTO "inventory_stock_movements"
        ("itemId", "type", "quantity", "date", "code", "partyName", "note", "createdById", "createdByName")
      VALUES
        (${payload.itemId}, ${payload.type}, ${payload.quantity}, ${payload.date}::date,
         ${payload.code}, ${payload.partyName}, ${payload.note}, ${guard.user.id}, ${guard.user.name})
      RETURNING "id"
    `

    return NextResponse.json({ id: created[0].id, ...payload }, { status: 201 })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menyimpan mutasi stok.')
  }
}
