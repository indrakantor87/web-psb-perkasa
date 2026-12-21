import { prisma } from '@/lib/prisma'

type GlobalState = {
  __ensureFieldCheckpointTables?: Promise<void>
}

const globalState = globalThis as unknown as GlobalState

async function ensureFieldCheckpointTables() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "FieldAssignment" (
      "id" SERIAL PRIMARY KEY,
      "date" TIMESTAMP(3) NOT NULL,
      "marketingName" TEXT NOT NULL,
      "areaPagiId" INTEGER,
      "areaSoreId" INTEGER,
      "notes" TEXT,
      "status" TEXT NOT NULL DEFAULT 'ACTIVE',
      "createdById" INTEGER,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "FieldAssignment_date_marketingName_key"
      ON "FieldAssignment" ("date", "marketingName");
  `)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "FieldAssignment_date_idx" ON "FieldAssignment" ("date");`)
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "FieldAssignment_marketingName_idx" ON "FieldAssignment" ("marketingName");`
  )

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "FieldCheckpoint" (
      "id" SERIAL PRIMARY KEY,
      "assignmentId" INTEGER NOT NULL,
      "marketingName" TEXT NOT NULL,
      "date" TIMESTAMP(3) NOT NULL,
      "session" TEXT NOT NULL,
      "checkInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "latitude" DOUBLE PRECISION NOT NULL,
      "longitude" DOUBLE PRECISION NOT NULL,
      "accuracy" DOUBLE PRECISION,
      "areaId" INTEGER,
      "photo" TEXT,
      "notes" TEXT,
      "deviceInfo" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "FieldCheckpoint_marketingName_date_session_key"
      ON "FieldCheckpoint" ("marketingName", "date", "session");
  `)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "FieldCheckpoint_date_idx" ON "FieldCheckpoint" ("date");`)
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "FieldCheckpoint_marketingName_idx" ON "FieldCheckpoint" ("marketingName");`
  )

  // Kolom anti-manipulasi fake GPS (ditambahkan belakangan; aman untuk tabel yang sudah ada).
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "FieldCheckpoint" ADD COLUMN IF NOT EXISTS "speed" DOUBLE PRECISION;`
  )
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "FieldCheckpoint" ADD COLUMN IF NOT EXISTS "heading" DOUBLE PRECISION;`
  )
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "FieldCheckpoint" ADD COLUMN IF NOT EXISTS "suspicionScore" INTEGER NOT NULL DEFAULT 0;`
  )
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "FieldCheckpoint" ADD COLUMN IF NOT EXISTS "suspicionReasons" TEXT;`
  )
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "FieldCheckpoint" ADD COLUMN IF NOT EXISTS "clientIp" TEXT;`
  )

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "FieldProspect" (
      "id" SERIAL PRIMARY KEY,
      "assignmentId" INTEGER NOT NULL REFERENCES "FieldAssignment"("id") ON DELETE CASCADE,
      "marketingName" TEXT NOT NULL,
      "date" TIMESTAMP(3) NOT NULL,
      "session" TEXT NOT NULL,
      "areaId" INTEGER REFERENCES "CoveredArea"("id"),
      "name" TEXT NOT NULL,
      "phone" TEXT NOT NULL,
      "address" TEXT NOT NULL,
      "packageInterest" TEXT,
      "notes" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "FieldProspect_date_idx" ON "FieldProspect" ("date");`)
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "FieldProspect_marketingName_idx" ON "FieldProspect" ("marketingName");`
  )
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "FieldProspect_areaId_idx" ON "FieldProspect" ("areaId");`
  )
}

/**
 * Memastikan tabel Check Point Marketing Lapangan (FieldAssignment &
 * FieldCheckpoint) sudah tersedia. Idempoten dan dijalankan sekali per proses.
 */
export async function ensureFieldCheckpointTablesOnce() {
  if (!globalState.__ensureFieldCheckpointTables) {
    globalState.__ensureFieldCheckpointTables = ensureFieldCheckpointTables().catch((error) => {
      globalState.__ensureFieldCheckpointTables = undefined
      throw error
    })
  }

  await globalState.__ensureFieldCheckpointTables
}
