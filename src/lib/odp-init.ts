import { prisma } from '@/lib/prisma'

type GlobalState = {
  __odpInitPromise?: Promise<void>
}

const g = globalThis as unknown as GlobalState

export async function ensureOdpTable() {
  if (!g.__odpInitPromise) {
    g.__odpInitPromise = (async () => {
      try {
        // --- 1. POP Table ---
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS psb_pop (
            id SERIAL PRIMARY KEY,
            nama_pop VARCHAR(100) NOT NULL,
            lokasi TEXT,
            latitude DOUBLE PRECISION,
            longitude DOUBLE PRECISION,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `)
        await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS uq_psb_pop_nama_active ON psb_pop (lower(nama_pop)) WHERE is_active = TRUE;`)

        // Pastikan kolom pada psb_pop tersedia (untuk tabel yang sudah ada dari versi lama)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_pop ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_pop ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_pop ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_pop ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_pop ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();`)
        // Kapasitas port OLT per POP (data yang di-collect NOC), diturunkan ke ODC & ODP.
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_pop ADD COLUMN IF NOT EXISTS kapasitas_port INT;`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_pop ADD COLUMN IF NOT EXISTS terpakai_port INT;`)
        // Pastikan baris lama yang is_active-nya NULL diaktifkan
        await prisma.$executeRawUnsafe(`UPDATE psb_pop SET is_active = TRUE WHERE is_active IS NULL;`)

        // --- 2. ODC Table ---
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS psb_odc (
            id SERIAL PRIMARY KEY,
            nama_odc VARCHAR(100) NOT NULL,
            pop_id INT REFERENCES psb_pop(id),
            lokasi TEXT,
            latitude DOUBLE PRECISION,
            longitude DOUBLE PRECISION,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `)
        await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS uq_psb_odc_nama_active ON psb_odc (lower(nama_odc)) WHERE is_active = TRUE;`)

        // Pastikan kolom pada psb_odc tersedia (untuk tabel yang sudah ada dari versi lama)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_odc ADD COLUMN IF NOT EXISTS pop_id INT REFERENCES psb_pop(id);`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_odc ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_odc ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_odc ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_odc ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_odc ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();`)
        // Pastikan baris lama yang is_active-nya NULL diaktifkan
        await prisma.$executeRawUnsafe(`UPDATE psb_odc SET is_active = TRUE WHERE is_active IS NULL;`)

        // --- 3. ODP Table ---
        const checks = await prisma.$queryRaw<
          Array<{
            table_exists: boolean
            has_wilayah: boolean
            has_latitude: boolean
            has_longitude: boolean
            has_idx_active: boolean
            has_idx_wilayah: boolean
            has_idx_nama: boolean
            has_uq_active: boolean
            has_policy: boolean
            rls_enabled: boolean
            rls_forced: boolean
          }>
        >`
          WITH tbl AS (
            SELECT EXISTS (
              SELECT 1
              FROM information_schema.tables
              WHERE table_schema = current_schema()
                AND table_name = 'psb_odp'
            ) AS table_exists
          ),
          cols AS (
            SELECT
              EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'psb_odp'
                  AND column_name = 'wilayah'
              ) AS has_wilayah,
              EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'psb_odp'
                  AND column_name = 'latitude'
              ) AS has_latitude,
              EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'psb_odp'
                  AND column_name = 'longitude'
              ) AS has_longitude
          ),
          idx AS (
            SELECT
              EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'psb_odp' AND indexname = 'idx_psb_odp_active') AS has_idx_active,
              EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'psb_odp' AND indexname = 'idx_psb_odp_wilayah') AS has_idx_wilayah,
              EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'psb_odp' AND indexname = 'idx_psb_odp_nama_odp') AS has_idx_nama,
              EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'psb_odp' AND indexname = 'uq_psb_odp_key_active') AS has_uq_active
          ),
          pol AS (
            SELECT EXISTS (
              SELECT 1
              FROM pg_policies
              WHERE schemaname = current_schema()
                AND tablename = 'psb_odp'
                AND policyname = 'psb_odp_service_role_all'
            ) AS has_policy
          ),
          rls AS (
            SELECT
              COALESCE(c.relrowsecurity, false) AS rls_enabled,
              COALESCE(c.relforcerowsecurity, false) AS rls_forced
            FROM pg_class c
            WHERE c.oid = 'psb_odp'::regclass
          )
          SELECT
            tbl.table_exists,
            cols.has_wilayah,
            cols.has_latitude,
            cols.has_longitude,
            idx.has_idx_active,
            idx.has_idx_wilayah,
            idx.has_idx_nama,
            idx.has_uq_active,
            pol.has_policy,
            COALESCE(rls.rls_enabled, false) AS rls_enabled,
            COALESCE(rls.rls_forced, false) AS rls_forced
          FROM tbl, cols, idx, pol
          LEFT JOIN rls ON TRUE;
        `

        const c = checks[0]
        if (
          c?.table_exists &&
          c?.has_wilayah &&
          c?.has_latitude &&
          c?.has_longitude &&
          c?.has_idx_active &&
          c?.has_idx_wilayah &&
          c?.has_idx_nama &&
          c?.has_uq_active &&
          c?.has_policy &&
          c?.rls_enabled &&
          c?.rls_forced
        ) {
          return
        }
      } catch {}

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS psb_odp (
          id SERIAL PRIMARY KEY,
          nama_odp VARCHAR(100) NOT NULL,
          wilayah VARCHAR(50) NOT NULL DEFAULT 'Pati',
          lokasi TEXT NOT NULL,
          kapasitas INT NOT NULL DEFAULT 8,
          terpakai INT NOT NULL DEFAULT 0,
          status_tiang VARCHAR(50) NOT NULL DEFAULT 'Tegak',
          latitude DOUBLE PRECISION,
          longitude DOUBLE PRECISION,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `)

      await prisma.$executeRawUnsafe(`
        ALTER TABLE psb_odp
        ADD COLUMN IF NOT EXISTS wilayah VARCHAR(50) NOT NULL DEFAULT 'Pati';
      `)

      await prisma.$executeRawUnsafe(`
        ALTER TABLE psb_odp
        ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
      `)

      await prisma.$executeRawUnsafe(`
        ALTER TABLE psb_odp
        ADD COLUMN IF NOT EXISTS pop_id INT REFERENCES psb_pop(id);
      `)

      await prisma.$executeRawUnsafe(`
        ALTER TABLE psb_odp
        ADD COLUMN IF NOT EXISTS odc_id INT REFERENCES psb_odc(id);
      `)

      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_odp ENABLE ROW LEVEL SECURITY;`)
        await prisma.$executeRawUnsafe(`ALTER TABLE psb_odp FORCE ROW LEVEL SECURITY;`)
        await prisma.$executeRawUnsafe(`DROP POLICY IF EXISTS psb_odp_service_role_all ON psb_odp;`)
        await prisma.$executeRawUnsafe(
          `CREATE POLICY psb_odp_service_role_all ON psb_odp FOR ALL TO service_role USING (true) WITH CHECK (true);`
        )
      } catch {}

      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_psb_odp_active ON psb_odp (is_active);`)
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_psb_odp_wilayah ON psb_odp (wilayah);`)
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_psb_odp_nama_odp ON psb_odp (nama_odp);`)
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_psb_odp_active_wilayah_id_desc ON psb_odp (wilayah, id DESC) WHERE is_active = TRUE;`)

      try {
        await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`)
        await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_psb_odp_nama_odp_trgm ON psb_odp USING gin (nama_odp gin_trgm_ops);`)
        await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_psb_odp_lokasi_trgm ON psb_odp USING gin (lokasi gin_trgm_ops);`)
      } catch {}

      const idx = await prisma.$queryRaw<Array<{ exists: boolean }>>`
        SELECT EXISTS (
          SELECT 1
          FROM pg_indexes
          WHERE schemaname = current_schema()
            AND tablename = 'psb_odp'
            AND indexname = 'uq_psb_odp_key_active'
        ) AS "exists"
      `
      if (!idx[0]?.exists) {
        await prisma.$executeRawUnsafe(`
          WITH ranked AS (
            SELECT id,
                   row_number() OVER (PARTITION BY lower(nama_odp), lower(wilayah) ORDER BY id DESC) AS rn
            FROM psb_odp
            WHERE is_active = TRUE
          )
          UPDATE psb_odp
          SET is_active = FALSE, updated_at = NOW()
          WHERE id IN (SELECT id FROM ranked WHERE rn > 1);
        `)
        await prisma.$executeRawUnsafe(
          `CREATE UNIQUE INDEX IF NOT EXISTS uq_psb_odp_key_active ON psb_odp ((lower(nama_odp)), (lower(wilayah))) WHERE is_active = TRUE;`
        )
      }

      // --- 4. Add columns to Ticket and TroubleTicket ---
      await prisma.$executeRawUnsafe(`
        DO $$ 
        BEGIN 
          -- Ticket columns
          IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='Ticket' AND column_name='odpId') THEN
            ALTER TABLE "Ticket" ADD COLUMN "odpId" INTEGER;
          END IF;
          IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='Ticket' AND column_name='portNumber') THEN
            ALTER TABLE "Ticket" ADD COLUMN "portNumber" INTEGER;
          END IF;

          -- TroubleTicket columns
          IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='TroubleTicket' AND column_name='odpId') THEN
            ALTER TABLE "TroubleTicket" ADD COLUMN "odpId" INTEGER;
          END IF;
          IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='TroubleTicket' AND column_name='portNumber') THEN
            ALTER TABLE "TroubleTicket" ADD COLUMN "portNumber" INTEGER;
          END IF;
          IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='TroubleTicket' AND column_name='sn') THEN
            ALTER TABLE "TroubleTicket" ADD COLUMN "sn" VARCHAR(100);
          END IF;
        END $$;
      `)
    })()
  }
  await g.__odpInitPromise
}
