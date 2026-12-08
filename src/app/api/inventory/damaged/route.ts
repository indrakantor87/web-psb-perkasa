import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'

export const runtime = 'nodejs'

type DamagedRow = {
  id: number
  inventoryNo: string
  type: string
  name: string
  reason: string
  createdAt: Date | string
}

function parseDamagedInput(body: unknown) {
  if (!body || typeof body !== 'object') return null
  const raw = body as Record<string, unknown>
  const inventoryNo = String(raw.inventoryNo ?? '').trim()
  const type = String(raw.type ?? '').trim()
  const name = String(raw.name ?? '').trim()
  const reason = String(raw.reason ?? '').trim()
  if (!name || name.length > 120) return null
  if (inventoryNo.length > 80 || type.length > 120 || reason.length > 240) return null
  return { inventoryNo, type, name, reason }
}

/** Daftar unit barang rusak (mis. dari impor Laporan Modem Rusak). */
export async function GET() {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const rows = await prisma.$queryRaw<DamagedRow[]>`
      SELECT "id", "inventoryNo", "type", "name", "reason", "createdAt"
      FROM "inventory_damaged_items"
      ORDER BY "type" ASC, "inventoryNo" ASC, "name" ASC, "id" ASC
    `
    return NextResponse.json(
      rows.map((row) => ({
        id: row.id,
        inventoryNo: row.inventoryNo,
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

export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const payload = parseDamagedInput(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json({ error: 'Data tidak valid. Nama barang wajib diisi.' }, { status: 400 })
    }
    if (payload.inventoryNo) {
      const duplicate = await prisma.$queryRaw<Array<{ id: number }>>`
        SELECT "id" FROM "inventory_damaged_items"
        WHERE LOWER("inventoryNo") = LOWER(${payload.inventoryNo})
        LIMIT 1
      `
      if (duplicate.length > 0) {
        return NextResponse.json({ error: 'Nomor inventory sudah digunakan.' }, { status: 409 })
      }
    }
    const created = await prisma.$queryRaw<Array<{ id: number }>>`
      INSERT INTO "inventory_damaged_items" ("inventoryNo", "type", "name", "reason")
      VALUES (${payload.inventoryNo}, ${payload.type}, ${payload.name}, ${payload.reason})
      RETURNING "id"
    `
    return NextResponse.json({ id: created[0].id, ...payload }, { status: 201 })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menyimpan barang rusak.')
  }
}

export async function PATCH(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const id = Number(new URL(request.url).searchParams.get('id'))
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'ID tidak valid.' }, { status: 400 })
    }
    const payload = parseDamagedInput(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json({ error: 'Data tidak valid. Nama barang wajib diisi.' }, { status: 400 })
    }
    if (payload.inventoryNo) {
      const duplicate = await prisma.$queryRaw<Array<{ id: number }>>`
        SELECT "id" FROM "inventory_damaged_items"
        WHERE LOWER("inventoryNo") = LOWER(${payload.inventoryNo}) AND "id" <> ${id}
        LIMIT 1
      `
      if (duplicate.length > 0) {
        return NextResponse.json({ error: 'Nomor inventory sudah digunakan.' }, { status: 409 })
      }
    }
    await prisma.$queryRaw`
      UPDATE "inventory_damaged_items"
      SET "inventoryNo" = ${payload.inventoryNo},
          "type" = ${payload.type}, "name" = ${payload.name}, "reason" = ${payload.reason}
      WHERE "id" = ${id}
    `
    return NextResponse.json({ id, ...payload })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memperbarui barang rusak.')
  }
}

export async function DELETE(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const id = Number(new URL(request.url).searchParams.get('id'))
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'ID tidak valid.' }, { status: 400 })
    }
    await prisma.$queryRaw`DELETE FROM "inventory_damaged_items" WHERE "id" = ${id}`
    return NextResponse.json({ message: 'Barang rusak dihapus.' })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menghapus barang rusak.')
  }
}
