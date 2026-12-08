import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { parseInventoryItemInput } from '@/lib/inventory'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: RouteContext) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const { id } = await params
    const itemId = Number(id)
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return NextResponse.json({ error: 'Barang tidak ditemukan.' }, { status: 404 })
    }

    const payload = parseInventoryItemInput(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json({ error: 'Data barang tidak valid.' }, { status: 400 })
    }

    const duplicate = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "inventory_items"
      WHERE LOWER("code") = LOWER(${payload.code}) AND "id" <> ${itemId}
      LIMIT 1
    `
    if (duplicate.length > 0) {
      return NextResponse.json({ error: 'Kode barang sudah digunakan.' }, { status: 409 })
    }

    const updated = await prisma.$queryRaw<Array<{ id: number }>>`
      UPDATE "inventory_items"
      SET "code" = ${payload.code}, "name" = ${payload.name}, "unit" = ${payload.unit},
          "categoryId" = ${payload.categoryId}, "minStock" = ${payload.minStock},
          "notes" = ${payload.notes}, "pic" = ${payload.pic},
          "location" = ${payload.location}, "condition" = ${payload.condition},
          "purchaseDate" = ${payload.purchaseDate ?? null}::date,
          "issueDate" = ${payload.issueDate ?? null}::date,
          "price" = ${payload.price ?? null},
          "needsTracking" = ${payload.needsTracking},
          "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${itemId}
      RETURNING "id"
    `
    if (updated.length === 0) {
      return NextResponse.json({ error: 'Barang tidak ditemukan.' }, { status: 404 })
    }

    return NextResponse.json({ id: itemId, ...payload })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memperbarui barang.')
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const { id } = await params
    const itemId = Number(id)
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return NextResponse.json({ error: 'Barang tidak ditemukan.' }, { status: 404 })
    }

    const deleted = await prisma.$queryRaw<Array<{ id: number }>>`
      DELETE FROM "inventory_items" WHERE "id" = ${itemId} RETURNING "id"
    `
    if (deleted.length === 0) {
      return NextResponse.json({ error: 'Barang tidak ditemukan.' }, { status: 404 })
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menghapus barang.')
  }
}
