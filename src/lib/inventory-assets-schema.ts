import { prisma } from '@/lib/prisma'
import { ensureOdpTable } from '@/lib/odp-init'

type GlobalState = {
  __inventoryAssetsPromise?: Promise<void>
}

const g = globalThis as unknown as GlobalState

/**
 * Memastikan tabel asset jaringan untuk Inventory tersedia.
 * - ODC dan ODP memakai tabel existing (psb_odc, psb_odp) yang sudah diinisialisasi
 *   oleh ensureOdpTable().
 * - inventory_poles menyimpan tiang yang tidak terpasang ke ODP mana pun.
 */
export async function ensureInventoryAssetsSchemaOnce() {
  await ensureOdpTable()

  if (!g.__inventoryAssetsPromise) {
    g.__inventoryAssetsPromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "inventory_poles" (
          "id" SERIAL PRIMARY KEY,
          "code" TEXT NOT NULL DEFAULT '',
          "name" TEXT NOT NULL,
          "address" TEXT NOT NULL DEFAULT '',
          "latitude" DOUBLE PRECISION,
          "longitude" DOUBLE PRECISION,
          "pop_id" INTEGER REFERENCES psb_pop(id) ON DELETE SET NULL,
          "status" TEXT NOT NULL DEFAULT 'Tegak',
          "notes" TEXT NOT NULL DEFAULT '',
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `)
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_inventory_poles_location ON "inventory_poles" ("latitude", "longitude");`)
      await prisma.$executeRawUnsafe(`ALTER TABLE "inventory_poles" ADD COLUMN IF NOT EXISTS "pop_id" INTEGER REFERENCES psb_pop(id) ON DELETE SET NULL;`)
    })()
  }
  await g.__inventoryAssetsPromise
}
