import { NextResponse } from 'next/server'
import * as XLSX from 'xlsx'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { parseInventoryImportSheet, type InventoryImportMovement, type InventoryImportAsset, type InventoryImportDamaged } from '@/lib/inventory-import'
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
    const allAssets: InventoryImportAsset[] = []
    const allDamaged: InventoryImportDamaged[] = []
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName]
      if (!sheet) continue
      const parsed = parseInventoryImportSheet(sheet, XLSX.utils, sheetName)
      allMovements.push(...parsed.movements)
      allAssets.push(...parsed.assets)
      allDamaged.push(...parsed.damaged)
    }

    if (allMovements.length === 0 && allAssets.length === 0 && allDamaged.length === 0) {
      return NextResponse.json(
        { error: 'Tidak ada data yang dikenali. Pastikan file memiliki format mutasi (In/Out), saldo stok harian, register aset, atau daftar barang rusak.' },
        { status: 400 }
      )
    }
    if (allMovements.length + allAssets.length + allDamaged.length > MAX_IMPORT_ROWS) {
      return NextResponse.json({ error: `File melebihi batas ${MAX_IMPORT_ROWS.toLocaleString('id-ID')} baris data.` }, { status: 413 })
    }

    const result = { imported: 0, failed: 0, items: 0, assets: 0, damaged: 0, errors: [] as string[] }
    const MAX_ERROR_DETAIL = 20

    // Preserve manually entered inventory numbers when re-importing the same report.
    const damagedKeys = (row: InventoryImportDamaged) =>
      JSON.stringify([row.type, row.name, row.reason].map((value) => value.trim().toLowerCase()))
    const existingDamaged = allDamaged.length > 0
      ? await prisma.$queryRaw<Array<InventoryImportDamaged & { id: number }>>`
          SELECT "id", "inventoryNo", "type", "name", "reason"
          FROM "inventory_damaged_items"
          WHERE "inventoryNo" <> ''
          ORDER BY "id" ASC
        `
      : []
    const existingNumbersByKey = new Map<string, string[]>()
    for (const row of existingDamaged) {
      const key = damagedKeys(row)
      const numbers = existingNumbersByKey.get(key) ?? []
      numbers.push(row.inventoryNo)
      existingNumbersByKey.set(key, numbers)
    }
    const damagedSnapshot = allDamaged.map((row) => {
      const previousNumbers = existingNumbersByKey.get(damagedKeys(row))
      const previousNumber = previousNumbers?.shift() ?? ''
      return { ...row, inventoryNo: row.inventoryNo.trim() || previousNumber }
    })
    const seenInventoryNumbers = new Set<string>()
    for (const row of damagedSnapshot) {
      if (!row.inventoryNo) continue
      const key = row.inventoryNo.toLowerCase()
      if (seenInventoryNumbers.has(key)) {
        return NextResponse.json(
          { error: `Nomor inventory "${row.inventoryNo}" muncul lebih dari satu kali. Periksa file sebelum impor.` },
          { status: 400 }
        )
      }
      seenInventoryNumbers.add(key)
    }

    // --- Proses aset (register aset tetap) ---
    for (const asset of allAssets) {
      // Kode: pakai dari file, atau generate dari nama.
      let code = asset.code.trim()
      if (!code) {
        code = `ASET-${asset.name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36)}`
      }

      const existing = await prisma.$queryRaw<Array<{ id: number }>>`
        SELECT "id" FROM "inventory_items" WHERE "code" = ${code} LIMIT 1
      `

      let itemId: number
      if (existing.length > 0) {
        itemId = existing[0].id
        await prisma.$queryRaw`
          UPDATE "inventory_items"
          SET "name" = ${asset.name}, "unit" = ${asset.unit},
              "pic" = ${asset.pic}, "location" = ${asset.location},
              "condition" = ${asset.condition},
              "purchaseDate" = ${asset.purchaseDate ?? null}::date,
              "issueDate" = ${asset.issueDate ?? null}::date,
              "price" = ${asset.price ?? null}
          WHERE "id" = ${itemId}
        `
      } else {
        const created = await prisma.$queryRaw<Array<{ id: number }>>`
          INSERT INTO "inventory_items"
            ("code", "name", "unit", "minStock", "notes",
             "pic", "location", "condition", "purchaseDate", "issueDate", "price")
          VALUES
            (${code}, ${asset.name}, ${asset.unit}, 0, '',
             ${asset.pic}, ${asset.location}, ${asset.condition},
             ${asset.purchaseDate ?? null}::date, ${asset.issueDate ?? null}::date, ${asset.price ?? null})
          RETURNING "id"
        `
        itemId = created[0].id
        result.items++
      }

      // Mutasi masuk awal sebanyak quantity (lewati jika sudah ada stok awal import).
      const initialDate = asset.purchaseDate ?? new Date().toISOString().slice(0, 10)
      try {
        const existingInitial = await prisma.$queryRaw<Array<{ id: number }>>`
          SELECT "id" FROM "inventory_stock_movements"
          WHERE "itemId" = ${itemId} AND "note" = 'Import aset'
          LIMIT 1
        `
        if (existingInitial.length === 0) {
          await prisma.$queryRaw`
            INSERT INTO "inventory_stock_movements"
              ("itemId", "type", "quantity", "date", "code", "partyName", "note", "createdById", "createdByName")
            VALUES
              (${itemId}, 'IN', ${asset.quantity}, ${initialDate}::date,
               '', ${asset.pic}, 'Import aset', ${guard.user.id}, ${guard.user.name})
          `
        }
        result.imported++
        result.assets++
      } catch (err) {
        console.error('[import] gagal stok awal aset:', asset.name, err instanceof Error ? err.message : err)
        result.failed++
        if (result.errors.length < MAX_ERROR_DETAIL) result.errors.push(`Gagal menyimpan stok awal ${asset.name}.`)
      }
    }

    // --- Proses mutasi (ledger In/Out & saldo stok) ---
    if (allMovements.length > 0) {
      // Kunci pencocokan nama: spasi rapat + huruf kecil, agar "Adaptor \n1.5A"
      // dan "adaptor 1.5a" dianggap barang yang sama.
      const matchKey = (n: string) => n.replace(/\s+/g, ' ').trim().toLowerCase()
      const tidyName = (n: string) => n.replace(/\s+/g, ' ').trim()

      const itemNames = Array.from(new Set(allMovements.map((m) => tidyName(m.itemName)).filter(Boolean)))
      for (const itemName of itemNames) {
        const code = `AUTO-${itemName.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)}`
        // Upsert: bila kode sudah ada (mis. dari impor lama dengan nama ber-spasi ganda),
        // sekaligus rapikan namanya agar pencocokan berikutnya berhasil.
        await prisma.$executeRawUnsafe(`
          INSERT INTO "inventory_items" ("code", "name", "unit", "minStock", "notes")
          VALUES ($1, $2, 'pcs', 0, '')
          ON CONFLICT ("code") DO UPDATE SET "name" = EXCLUDED."name"
        `, code, itemName)
      }

      const items = await prisma.$queryRaw<Array<{ id: number; name: string }>>`
        SELECT "id", "name" FROM "inventory_items"
      `
      const itemIdByName = new Map<string, number>()
      for (const item of items) itemIdByName.set(matchKey(item.name), item.id)

      for (const movement of allMovements) {
        const itemName = tidyName(movement.itemName)
        const itemId = itemIdByName.get(matchKey(itemName))
        if (!itemId) {
          result.failed++
          if (result.errors.length < MAX_ERROR_DETAIL) result.errors.push(`Barang "${itemName}" tidak ditemukan.`)
          continue
        }
        if (movement.quantity <= 0 || movement.quantity > INVENTORY_MAX_QUANTITY) {
          result.failed++
          if (result.errors.length < MAX_ERROR_DETAIL) result.errors.push(`Jumlah tidak valid untuk ${itemName}.`)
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
        } catch (err) {
          const detail = err instanceof Error ? err.message : String(err)
          console.error('[import] gagal mutasi:', movement.itemName, movement.date, detail)
          result.failed++
          if (result.errors.length < MAX_ERROR_DETAIL) result.errors.push(`Gagal menyimpan mutasi ${itemName} tanggal ${movement.date}: ${detail}`)
        }
      }
    }

    // --- Proses daftar barang rusak (snapshot penuh → ganti data sebelumnya) ---
    if (damagedSnapshot.length > 0) {
      try {
        await prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(`DELETE FROM "inventory_damaged_items"`)
          const CHUNK = 300
          for (let i = 0; i < damagedSnapshot.length; i += CHUNK) {
            const chunk = damagedSnapshot.slice(i, i + CHUNK)
            const params: string[] = []
            const placeholders = chunk
              .map((row, idx) => {
                params.push(row.inventoryNo, row.type, row.name, row.reason)
                const base = idx * 4
                return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4})`
              })
              .join(', ')
            await tx.$executeRawUnsafe(
              `INSERT INTO "inventory_damaged_items" ("inventoryNo", "type", "name", "reason") VALUES ${placeholders}`,
              ...params
            )
          }
        })
        result.damaged = damagedSnapshot.length
        result.imported += damagedSnapshot.length
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err)
        console.error('[import] gagal menyimpan daftar barang rusak:', detail)
        result.failed += damagedSnapshot.length
        if (result.errors.length < MAX_ERROR_DETAIL) result.errors.push(`Gagal menyimpan daftar barang rusak: ${detail}`)
      }
    }

    const message = `Import selesai. Berhasil: ${result.imported}, gagal: ${result.failed}${allAssets.length > 0 ? `, aset: ${result.assets}` : ''}${allDamaged.length > 0 ? `, barang rusak: ${result.damaged}` : ''}, barang: ${result.items}.`
    return NextResponse.json({ ...result, message })
  } catch (error) {
    return inventoryErrorResponse(error, 'File gagal diproses. Pastikan format Excel valid.')
  }
}
