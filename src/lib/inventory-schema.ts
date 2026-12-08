import { prisma } from '@/lib/prisma'

/**
 * Skema modul GA Inventory dibuat otomatis saat pertama kali dipakai
 * (pola lazy-ensure yang sama dengan laporan harian CS/NOC/Penjualan),
 * sehingga tidak memerlukan migrasi Prisma terpisah.
 */
type GlobalState = {
  __ensureInventorySchema?: Promise<void>
}

const globalState = globalThis as unknown as GlobalState

async function ensureInventorySchema() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "inventory_categories" (
      "id" SERIAL PRIMARY KEY,
      "name" TEXT NOT NULL UNIQUE,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "inventory_items" (
      "id" SERIAL PRIMARY KEY,
      "code" TEXT NOT NULL UNIQUE,
      "name" TEXT NOT NULL,
      "unit" TEXT NOT NULL DEFAULT 'pcs',
      "categoryId" INTEGER REFERENCES "inventory_categories"("id") ON DELETE SET NULL,
      "minStock" INTEGER NOT NULL DEFAULT 0,
      "notes" TEXT NOT NULL DEFAULT '',
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  // Kolom atribut aset tetap (register aset GA).
  await prisma.$executeRawUnsafe(`ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "pic" TEXT NOT NULL DEFAULT '';`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "location" TEXT NOT NULL DEFAULT '';`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "condition" TEXT NOT NULL DEFAULT '';`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "purchaseDate" DATE;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "issueDate" DATE;`)
  await prisma.$executeRawUnsafe(`ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "price" BIGINT;`)
  // Tanda apakah barang perlu tracking per-unit (mis. modem, tiang, ODP).
  await prisma.$executeRawUnsafe(`ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "needsTracking" BOOLEAN NOT NULL DEFAULT FALSE;`)

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "inventory_items_categoryId_idx" ON "inventory_items"("categoryId");
  `)

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "inventory_stock_movements" (
      "id" SERIAL PRIMARY KEY,
      "itemId" INTEGER NOT NULL REFERENCES "inventory_items"("id") ON DELETE CASCADE,
      "type" TEXT NOT NULL,
      "quantity" INTEGER NOT NULL,
      "date" DATE NOT NULL DEFAULT CURRENT_DATE,
      "note" TEXT NOT NULL DEFAULT '',
      "code" TEXT NOT NULL DEFAULT '',
      "partyName" TEXT NOT NULL DEFAULT '',
      "createdById" INTEGER,
      "createdByName" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  // Kompatibilitas untuk tabel yang sudah dibuat sebelum kolom code/partyName ditambahkan.
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "inventory_stock_movements" ADD COLUMN IF NOT EXISTS "code" TEXT NOT NULL DEFAULT '';
  `)
  await prisma.$executeRawUnsafe(`
    ALTER TABLE "inventory_stock_movements" ADD COLUMN IF NOT EXISTS "partyName" TEXT NOT NULL DEFAULT '';
  `)

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "inventory_stock_movements_itemId_idx" ON "inventory_stock_movements"("itemId");
  `)

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "inventory_stock_movements_date_idx" ON "inventory_stock_movements"("date");
  `)

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "inventory_requests" (
      "id" SERIAL PRIMARY KEY,
      "itemId" INTEGER NOT NULL REFERENCES "inventory_items"("id") ON DELETE CASCADE,
      "quantity" INTEGER NOT NULL,
      "requesterName" TEXT NOT NULL,
      "requesterDivision" TEXT NOT NULL DEFAULT '',
      "status" TEXT NOT NULL DEFAULT 'OPEN',
      "note" TEXT NOT NULL DEFAULT '',
      "processedById" INTEGER,
      "processedByName" TEXT,
      "processedAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "inventory_requests_itemId_idx" ON "inventory_requests"("itemId");
  `)

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "inventory_requests_status_idx" ON "inventory_requests"("status");
  `)

  // Daftar barang rusak (mis. LAPORAN MODEM RUSAK). Terpisah dari stok karena
  // hanya mencatat unit rusak beserta alasannya, tanpa memengaruhi saldo stok.
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "inventory_damaged_items" (
      "id" SERIAL PRIMARY KEY,
      "inventoryNo" TEXT NOT NULL DEFAULT '',
      "type" TEXT NOT NULL DEFAULT '',
      "name" TEXT NOT NULL,
      "reason" TEXT NOT NULL DEFAULT '',
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  await prisma.$executeRawUnsafe(`ALTER TABLE "inventory_damaged_items" ADD COLUMN IF NOT EXISTS "inventoryNo" TEXT NOT NULL DEFAULT '';`)

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "inventory_damaged_items_type_idx" ON "inventory_damaged_items"("type");
  `)

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "inventory_damaged_items_inventoryNo_unique"
    ON "inventory_damaged_items"(LOWER("inventoryNo"))
    WHERE "inventoryNo" <> '';
  `)

  // Master pola No. Inventory per jenis barang (mis. Modem → MDM-{0000}).
  // Dipakai untuk membuat nomor barang secara otomatis dan berurutan.
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "inventory_number_formats" (
      "id" SERIAL PRIMARY KEY,
      "jenis" TEXT NOT NULL UNIQUE,
      "pattern" TEXT NOT NULL,
      "nextNumber" INTEGER NOT NULL DEFAULT 1,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "inventory_number_formats_jenis_unique"
    ON "inventory_number_formats"(LOWER("jenis"));
  `)

  // Tracking per-unit barang yang ditempatkan di lapangan (modem, tiang, ODP, dst).
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "inventory_deployments" (
      "id" SERIAL PRIMARY KEY,
      "itemId" INTEGER NOT NULL REFERENCES "inventory_items"("id") ON DELETE CASCADE,
      "inventoryNo" TEXT NOT NULL DEFAULT '',
      "status" TEXT NOT NULL DEFAULT 'GUDANG',
      "currentHolder" TEXT NOT NULL DEFAULT '',
      "currentLocation" TEXT NOT NULL DEFAULT '',
      "latitude" DOUBLE PRECISION,
      "longitude" DOUBLE PRECISION,
      "deployedToRef" TEXT NOT NULL DEFAULT '',
      "notes" TEXT NOT NULL DEFAULT '',
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "inventory_deployments_inventoryNo_unique"
    ON "inventory_deployments"(LOWER("inventoryNo"))
    WHERE "inventoryNo" <> '';
  `)
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "inventory_deployments_itemId_idx" ON "inventory_deployments"("itemId");
  `)
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "inventory_deployments_status_idx" ON "inventory_deployments"("status");
  `)

  // Riwayat perubahan status/lokasi deployment (untuk timeline visual).
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "inventory_deployment_logs" (
      "id" SERIAL PRIMARY KEY,
      "deploymentId" INTEGER NOT NULL REFERENCES "inventory_deployments"("id") ON DELETE CASCADE,
      "status" TEXT NOT NULL,
      "holder" TEXT NOT NULL DEFAULT '',
      "location" TEXT NOT NULL DEFAULT '',
      "latitude" DOUBLE PRECISION,
      "longitude" DOUBLE PRECISION,
      "note" TEXT NOT NULL DEFAULT '',
      "createdByName" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "inventory_deployment_logs_deploymentId_idx"
    ON "inventory_deployment_logs"("deploymentId");
  `)
}

export async function ensureInventorySchemaOnce() {
  if (!globalState.__ensureInventorySchema) {
    globalState.__ensureInventorySchema = ensureInventorySchema().catch((error) => {
      globalState.__ensureInventorySchema = undefined
      throw error
    })
  }

  await globalState.__ensureInventorySchema
}
