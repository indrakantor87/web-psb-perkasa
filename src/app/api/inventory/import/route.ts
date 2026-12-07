import { NextResponse } from 'next/server'
import * as XLSX from 'xlsx'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { parseInventoryImportSheet, type InventoryImportMovement } from '@/lib/inventory-import'
import { INVENTORY_MAX_QUANTITY } from '@/lib/inventory'

export const runtime = 'nodejs'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_IMPORT_ROWS = 5000

export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Pilih file Excel terlebih dahulu.' }, { status: 400 })
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'Ukuran file maksimal 10 MB.' }, { status: 413 })
    }
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      return NextResponse.json({ error: 'Gunakan file .xlsx, .xls, atau .csv.' }, { status: 400 })
    }

    const workbook = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: 'buffer', cellDates: true })

    const allMovements: InventoryImportMovement[] = []
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName]
      if (!sheet) continue
      allMovements.push(...parseInventoryImportSheet(sheet, XLSX.utils, sheetName))
    }

    if (allMovements.length === 0) {
      return NextResponse.json(
        { error: 'Tidak ada data mutasi yang dikenali. Pastikan file memiliki kolom Tanggal, In, dan Out.' },
        { status: 400 }
      )
    }
    if (allMovements.length > MAX_IMPORT_ROWS) {
      return NextResponse.json({ error: `File melebihi batas ${MAX_IMPORT_ROWS.toLocaleString('id-ID')} baris data.` }, { status: 413 })
    }

    // Pastikan semua barang ada; buat otomatis bila belum.
    const itemNames = Array.from(new Set(allMovements.map((m) => m.itemName.trim()).filter(Boolean)))
    for (const itemName of itemNames) {
      const code = `AUTO-${itemName.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)}`
      const existing = await prisma.$queryRaw<Array<{ id: number }>>`
        SELECT "id" FROM "inventory_items" WHERE "name" = ${itemName} LIMIT 1
      `
      if (existing.length === 0) {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "inventory_items" ("code", "name", "unit", "minStock", "notes")
          VALUES ($1, $2, 'pcs', 0, '')
          ON CONFLICT ("code") DO NOTHING
        `, code, itemName)
      }
    }

    const items = await prisma.$queryRaw<Array<{ id: number; name: string }>>`
      SELECT "id", "name" FROM "inventory_items"
    `
    const itemIdByName = new Map(items.map((item) => [item.name, item.id]))

    const result = { imported: 0, failed: 0, items: itemNames.length, errors: [] as string[] }

    for (const movement of allMovements) {
      const itemId = itemIdByName.get(movement.itemName)
      if (!itemId) {
        result.failed++
        if (result.errors.length < 5) result.errors.push(`Barang "${movement.itemName}" tidak ditemukan.`)
        continue
      }
      if (movement.quantity <= 0 || movement.quantity > INVENTORY_MAX_QUANTITY) {
        result.failed++
        if (result.errors.length < 5) result.errors.push(`Jumlah tidak valid untuk ${movement.itemName}.`)
        continue
      }

      try {
        await prisma.$queryRaw`
          INSERT INTO "inventory_stock_movements"
            ("itemId", "type", "quantity", "date", "code", "partyName", "note", "createdById", "createdByName")
          VALUES
            (${itemId}, ${movement.type}, ${movement.quantity}, ${movement.date}::date,
             ${movement.code}, ${movement.partyName}, ${movement.note}, ${guard.user.id}, ${guard.user.name})
        `
        result.imported++
      } catch {
        result.failed++
        if (result.errors.length < 5) result.errors.push(`Gagal menyimpan mutasi ${movement.itemName} tanggal ${movement.date}.`)
      }
    }

    const message = `Import selesai. Berhasil: ${result.imported}, gagal: ${result.failed}, barang: ${result.items}.`
    return NextResponse.json({ ...result, message })
  } catch (error) {
    return inventoryErrorResponse(error, 'File gagal diproses. Pastikan format Excel valid.')
  }
}
