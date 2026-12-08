import { prisma } from '@/lib/prisma'

export type SyncTrackingResult = {
  itemId: number
  created: number
}

/**
 * Membuat unit tracking (deployment) agar jumlahnya sesuai stok saat ini.
 *
 * Unit tracking normalnya dibuat otomatis lewat mutasi "Stok Masuk". Namun untuk
 * barang yang stoknya sudah ada sebelum fitur tracking diaktifkan, unit belum
 * terbuat. Fungsi ini melengkapi kekurangan tersebut (mis. saat pertama kali
 * mencentang "Perlu Tracking" atau lewat tombol Sinkronkan Unit).
 */
export async function syncTrackingUnitsForItem(itemId: number): Promise<SyncTrackingResult> {
  const itemRows = await prisma.$queryRaw<Array<{ id: number; code: string; needsTracking: boolean }>>`
    SELECT "id", "code", "needsTracking" FROM "inventory_items" WHERE "id" = ${itemId} LIMIT 1
  `
  const item = itemRows[0]
  if (!item || !item.needsTracking) return { itemId, created: 0 }

  const stockRows = await prisma.$queryRaw<Array<{ stock: number }>>`
    SELECT COALESCE(SUM(
      CASE WHEN "type" = 'IN' THEN "quantity"
           WHEN "type" = 'OUT' THEN -"quantity"
           ELSE 0 END
    ), 0)::int AS stock
    FROM "inventory_stock_movements" WHERE "itemId" = ${itemId}
  `
  const stock = Number(stockRows[0]?.stock ?? 0)
  if (stock <= 0) return { itemId, created: 0 }

  const countRows = await prisma.$queryRaw<Array<{ count: number }>>`
    SELECT COUNT(*)::int AS count FROM "inventory_deployments" WHERE "itemId" = ${itemId}
  `
  const existingCount = Number(countRows[0]?.count ?? 0)

  const toCreate = stock - existingCount
  if (toCreate <= 0) return { itemId, created: 0 }

  // Nomor urut lanjut dari suffix terbesar yang sudah ada agar tidak bentrok.
  const maxRows = await prisma.$queryRaw<Array<{ maxseq: number | null }>>`
    SELECT MAX(CAST(SUBSTRING("inventoryNo" FROM '([0-9]+)$') AS INTEGER)) AS maxseq
    FROM "inventory_deployments" WHERE "itemId" = ${itemId}
  `
  const startSeq = Number(maxRows[0]?.maxseq ?? 0)

  const insertValues: string[] = []
  const insertParams: unknown[] = []
  for (let i = 0; i < toCreate; i++) {
    const seq = startSeq + i + 1
    const inventoryNo = `${item.code}-${String(seq).padStart(4, '0')}`
    const baseIdx = insertParams.length
    insertValues.push(`($${baseIdx + 1}, $${baseIdx + 2}, 'GUDANG', $${baseIdx + 3})`)
    insertParams.push(itemId, inventoryNo, 'Unit dibuat dari sinkronisasi stok awal.')
  }

  const inserted = await prisma.$queryRawUnsafe<Array<{ id: number }>>(`
    INSERT INTO "inventory_deployments" ("itemId", "inventoryNo", "status", "notes")
    VALUES ${insertValues.join(', ')}
    RETURNING "id"
  `, ...insertParams)

  if (inserted.length > 0) {
    const logValues: string[] = []
    const logParams: unknown[] = []
    for (const dep of inserted) {
      const baseIdx = logParams.length
      logValues.push(`($${baseIdx + 1}, 'GUDANG', $${baseIdx + 2})`)
      logParams.push(dep.id, 'Unit dibuat dari sinkronisasi stok awal.')
    }
    await prisma.$executeRawUnsafe(`
      INSERT INTO "inventory_deployment_logs" ("deploymentId", "status", "note")
      VALUES ${logValues.join(', ')}
    `, ...logParams)
  }

  return { itemId, created: inserted.length }
}
