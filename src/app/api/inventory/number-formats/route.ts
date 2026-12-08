import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { buildInventoryNumber, normalizeInventoryRow, parseInventoryNumberFormatInput } from '@/lib/inventory'

export const runtime = 'nodejs'

type NumberFormatRow = {
  id: number
  jenis: string
  pattern: string
  nextNumber: number
}

/** Master pola No. Inventory per jenis barang. */
export async function GET() {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const rows = await prisma.$queryRaw<NumberFormatRow[]>`
      SELECT "id", "jenis", "pattern", "nextNumber"
      FROM "inventory_number_formats"
      ORDER BY "jenis" ASC
    `
    const normalized = rows.map((row) => normalizeInventoryRow(row, ['id', 'nextNumber']) as NumberFormatRow)
    return NextResponse.json(
      normalized.map((row) => ({
        ...row,
        preview: buildInventoryNumber(row.pattern, row.jenis, row.nextNumber),
      }))
    )
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat master No. Inventory.')
  }
}

export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const payload = parseInventoryNumberFormatInput(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json(
        { error: 'Data tidak valid. Pola wajib memuat token {0000} sebagai nomor urut.' },
        { status: 400 }
      )
    }

    const existing = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "inventory_number_formats" WHERE LOWER("jenis") = LOWER(${payload.jenis}) LIMIT 1
    `
    if (existing.length > 0) {
      return NextResponse.json({ error: 'Jenis tersebut sudah memiliki pola No. Inventory.' }, { status: 409 })
    }

    const created = await prisma.$queryRaw<NumberFormatRow[]>`
      INSERT INTO "inventory_number_formats" ("jenis", "pattern", "nextNumber")
      VALUES (${payload.jenis}, ${payload.pattern}, ${payload.nextNumber})
      RETURNING "id", "jenis", "pattern", "nextNumber"
    `
    const row = normalizeInventoryRow(created[0], ['id', 'nextNumber']) as NumberFormatRow
    return NextResponse.json(
      { ...row, preview: buildInventoryNumber(row.pattern, row.jenis, row.nextNumber) },
      { status: 201 }
    )
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menyimpan master No. Inventory.')
  }
}
