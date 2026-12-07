import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { parseInventoryCategoryInput } from '@/lib/inventory'

export const runtime = 'nodejs'

type CategoryRow = {
  id: number
  name: string
  itemCount?: number
}

export async function GET() {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const rows = await prisma.$queryRaw<CategoryRow[]>`
      SELECT c."id", c."name",
        (SELECT COUNT(*) FROM "inventory_items" i WHERE i."categoryId" = c."id")::int AS "itemCount"
      FROM "inventory_categories" c
      ORDER BY c."name" ASC
    `
    return NextResponse.json(rows)
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat kategori barang.')
  }
}

export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const payload = parseInventoryCategoryInput(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json({ error: 'Nama kategori tidak valid.' }, { status: 400 })
    }

    const existing = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "inventory_categories" WHERE LOWER("name") = LOWER(${payload.name}) LIMIT 1
    `
    if (existing.length > 0) {
      return NextResponse.json({ error: 'Kategori dengan nama tersebut sudah ada.' }, { status: 409 })
    }

    const created = await prisma.$queryRaw<CategoryRow[]>`
      INSERT INTO "inventory_categories" ("name") VALUES (${payload.name})
      RETURNING "id", "name"
    `
    return NextResponse.json({ ...created[0], itemCount: 0 }, { status: 201 })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menyimpan kategori barang.')
  }
}
