import { prisma } from '@/lib/prisma'

type GlobalState = {
  __annualPlanInitPromise?: Promise<void>
}

const g = globalThis as unknown as GlobalState

const DEFAULT_DIVISION = 'PENJUALAN'

/**
 * Bootstrap tabel Rencana Tahunan (PostgreSQL) — mengikuti pola
 * `ensureDailyActivityTables` agar skema dapat dibuat otomatis tanpa migrasi
 * manual di server produksi.
 *
 * Struktur kini mendukung per sub-divisi (Penjualan, CS, NOC, Creator Digital)
 * baik untuk target KPI maupun anggaran.
 */
export async function ensureAnnualPlanTables() {
  if (!g.__annualPlanInitPromise) {
    g.__annualPlanInitPromise = (async () => {
      try {
        // Konfigurasi per tahun & sub-divisi: target tahunan, anggaran, catatan.
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS psb_plan_config (
            id SERIAL PRIMARY KEY,
            year INTEGER NOT NULL,
            division VARCHAR(40) NOT NULL DEFAULT '${DEFAULT_DIVISION}',
            "annualTarget" INTEGER NOT NULL DEFAULT 0,
            "annualBudget" BIGINT NOT NULL DEFAULT 0,
            note TEXT,
            "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE (year, division)
          );
        `)

        // Target wajib & anggaran per bulan (default dibagi rata dari nilai tahunan).
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS psb_plan_target_months (
            id SERIAL PRIMARY KEY,
            year INTEGER NOT NULL,
            division VARCHAR(40) NOT NULL DEFAULT '${DEFAULT_DIVISION}',
            month INTEGER NOT NULL,
            target INTEGER NOT NULL DEFAULT 0,
            budget BIGINT NOT NULL DEFAULT 0,
            note TEXT,
            "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE (year, division, month)
          );
        `)

        // Peta target desa per tahun (khusus sub-divisi Penjualan).
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS psb_plan_desa (
            id SERIAL PRIMARY KEY,
            year INTEGER NOT NULL,
            kecamatan VARCHAR(150) NOT NULL,
            "namaDesa" VARCHAR(150) NOT NULL,
            "statusArea" VARCHAR(60),
            "statusPerijinan" VARCHAR(60),
            "picPerijinan" VARCHAR(150),
            "deadlineIjin" DATE,
            "statusJaringan" VARCHAR(60),
            "targetOpenMonth" INTEGER,
            "estimasiPotensiKK" INTEGER NOT NULL DEFAULT 0,
            catatan TEXT,
            latitude DOUBLE PRECISION,
            longitude DOUBLE PRECISION,
            "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `)

        // Target aktivasi per desa per bulan (rincian Jan–Des).
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS psb_plan_desa_months (
            id SERIAL PRIMARY KEY,
            "desaId" INTEGER NOT NULL,
            month INTEGER NOT NULL,
            target INTEGER NOT NULL DEFAULT 0,
            "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE ("desaId", month)
          );
        `)

        // Rincian item anggaran per sub-divisi (program/kegiatan + volume).
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS psb_plan_budget_items (
            id SERIAL PRIMARY KEY,
            year INTEGER NOT NULL,
            division VARCHAR(40) NOT NULL,
            program VARCHAR(250) NOT NULL,
            volume VARCHAR(150),
            "sortOrder" INTEGER NOT NULL DEFAULT 0,
            "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `)

        // Nominal anggaran per item per bulan (Jan–Des).
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS psb_plan_budget_item_months (
            id SERIAL PRIMARY KEY,
            "itemId" INTEGER NOT NULL,
            month INTEGER NOT NULL,
            amount BIGINT NOT NULL DEFAULT 0,
            "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE ("itemId", month)
          );
        `)

        // Migrasi tabel lama (tanpa kolom sub-divisi/anggaran) agar tetap kompatibel.
        await prisma.$executeRawUnsafe(
          `ALTER TABLE psb_plan_config ADD COLUMN IF NOT EXISTS division VARCHAR(40) NOT NULL DEFAULT '${DEFAULT_DIVISION}';`
        )
        await prisma.$executeRawUnsafe(
          `ALTER TABLE psb_plan_config ADD COLUMN IF NOT EXISTS "annualBudget" BIGINT NOT NULL DEFAULT 0;`
        )
        await prisma.$executeRawUnsafe(
          `ALTER TABLE psb_plan_target_months ADD COLUMN IF NOT EXISTS division VARCHAR(40) NOT NULL DEFAULT '${DEFAULT_DIVISION}';`
        )
        await prisma.$executeRawUnsafe(
          `ALTER TABLE psb_plan_target_months ADD COLUMN IF NOT EXISTS budget BIGINT NOT NULL DEFAULT 0;`
        )
        // Koordinat peta target desa (nullable — diisi via geocode otomatis/koreksi manual).
        await prisma.$executeRawUnsafe(
          `ALTER TABLE psb_plan_desa ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;`
        )
        await prisma.$executeRawUnsafe(
          `ALTER TABLE psb_plan_desa ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;`
        )
        // Kolom "Target Open Jualan" kini menyimpan BULAN target (1–12), bukan
        // jumlah. Migrasikan kolom lama "targetOpenJualan" bila masih ada.
        const legacyTargetColumn = await prisma.$queryRawUnsafe<Array<{ count: number }>>(
          `SELECT COUNT(*)::int AS count FROM information_schema.columns
            WHERE table_name = 'psb_plan_desa' AND column_name = 'targetOpenJualan'`
        )
        if (Number(legacyTargetColumn[0]?.count ?? 0) > 0) {
          await prisma.$executeRawUnsafe(
            `ALTER TABLE psb_plan_desa RENAME COLUMN "targetOpenJualan" TO "targetOpenMonth";`
          )
          await prisma.$executeRawUnsafe(
            `UPDATE psb_plan_desa SET "targetOpenMonth" = NULL WHERE "targetOpenMonth" NOT BETWEEN 1 AND 12;`
          )
          await prisma.$executeRawUnsafe(
            `ALTER TABLE psb_plan_desa ALTER COLUMN "targetOpenMonth" DROP NOT NULL;`
          )
          await prisma.$executeRawUnsafe(
            `ALTER TABLE psb_plan_desa ALTER COLUMN "targetOpenMonth" DROP DEFAULT;`
          )
        }
        await prisma.$executeRawUnsafe(
          `ALTER TABLE psb_plan_config DROP CONSTRAINT IF EXISTS psb_plan_config_year_key;`
        )
        await prisma.$executeRawUnsafe(
          `ALTER TABLE psb_plan_target_months DROP CONSTRAINT IF EXISTS psb_plan_target_months_year_month_key;`
        )
        await prisma.$executeRawUnsafe(
          `CREATE UNIQUE INDEX IF NOT EXISTS uq_psb_plan_config_year_division ON psb_plan_config (year, division);`
        )
        await prisma.$executeRawUnsafe(
          `CREATE UNIQUE INDEX IF NOT EXISTS uq_psb_plan_months_year_division_month ON psb_plan_target_months (year, division, month);`
        )

        await prisma.$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS idx_psb_plan_config_year ON psb_plan_config (year);`
        )
        await prisma.$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS idx_psb_plan_target_year ON psb_plan_target_months (year);`
        )
        await prisma.$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS idx_psb_plan_desa_year ON psb_plan_desa (year);`
        )
        await prisma.$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS idx_psb_plan_desa_months_desa ON psb_plan_desa_months ("desaId");`
        )
        await prisma.$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS idx_psb_plan_budget_items_year_div ON psb_plan_budget_items (year, division);`
        )
        await prisma.$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS idx_psb_plan_budget_months_item ON psb_plan_budget_item_months ("itemId");`
        )
      } catch (error) {
        g.__annualPlanInitPromise = undefined
        throw error
      }
    })()
  }

  await g.__annualPlanInitPromise
}
