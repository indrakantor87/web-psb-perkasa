import { prisma } from '@/lib/prisma'
import { APP_ROLE_VALUES } from '@/lib/access'
import { migrateLegacyInstallPhotos } from '@/lib/psb-ticket-photo-store'
import bcrypt from 'bcryptjs'

type GlobalState = {
  __dbInitPromise?: Promise<void>
  __dbInitVersion?: number
  __userDivisionInitPromise?: Promise<void>
  __userRoleInitPromise?: Promise<void>
  __userPositionSubdivisionInitPromise?: Promise<void>
}

const g = globalThis as unknown as GlobalState

// Naikkan angka ini SETIAP kali menambah DDL baru agar optimasi ikut dijalankan
// ulang pada proses yang sudah berjalan (tanpa perlu restart server).
const DB_INIT_VERSION = 4

export async function ensureDbOptimizations() {
  if (g.__dbInitVersion !== DB_INIT_VERSION) {
    g.__dbInitVersion = DB_INIT_VERSION
    g.__dbInitPromise = undefined
  }
  if (!g.__dbInitPromise) {
    g.__dbInitPromise = (async () => {
      try {
        await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`)
      } catch {}

      const statements: string[] = [
        `CREATE INDEX IF NOT EXISTS "Ticket_statusOrder_idx" ON "Ticket" ("statusOrder");`,
        `CREATE INDEX IF NOT EXISTS "Ticket_statusOrder_requestDate_idx" ON "Ticket" ("statusOrder", "requestDate");`,
        `CREATE INDEX IF NOT EXISTS "Isolation_status_isolationDate_idx" ON "Isolation" ("status", "isolationDate");`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "createdById" INTEGER;`,
        `CREATE INDEX IF NOT EXISTS "Ticket_createdById_idx" ON "Ticket" ("createdById");`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "dispatchedAt" TIMESTAMP(3);`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "dispatchedById" INTEGER;`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "assignedTechnicianId" INTEGER;`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "scheduledDate" DATE;`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "unassignedAt" TIMESTAMP(3);`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "unassignedById" INTEGER;`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "unassignReason" TEXT;`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "installSn" TEXT;`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "installNote" TEXT;`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "installLat" DOUBLE PRECISION;`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "installLng" DOUBLE PRECISION;`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "installRedaman" DOUBLE PRECISION;`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "installPhotos" TEXT[];`,
        `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "installPhotoIds" INTEGER[];`,
        `CREATE INDEX IF NOT EXISTS "Ticket_assignedTechnicianId_idx" ON "Ticket" ("assignedTechnicianId");`,
        `CREATE INDEX IF NOT EXISTS "Ticket_scheduledDate_idx" ON "Ticket" ("scheduledDate");`,
      ]

      for (const sql of statements) {
        try {
          await prisma.$executeRawUnsafe(sql)
        } catch {}
      }

      const trigramStatements: string[] = [
        `CREATE INDEX IF NOT EXISTS idx_psb_odp_nama_odp_trgm ON psb_odp USING gin (nama_odp gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS idx_psb_odp_lokasi_trgm ON psb_odp USING gin (lokasi gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS "Ticket_customerName_trgm_idx" ON "Ticket" USING gin ("customerName" gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS "Ticket_pengawalan_trgm_idx" ON "Ticket" USING gin ("pengawalan" gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS "Isolation_customerName_trgm_idx" ON "Isolation" USING gin ("customerName" gin_trgm_ops);`,
        `CREATE INDEX IF NOT EXISTS "Isolation_marketing_trgm_idx" ON "Isolation" USING gin ("marketing" gin_trgm_ops);`,
      ]
      for (const sql of trigramStatements) {
        try {
          await prisma.$executeRawUnsafe(sql)
        } catch {}
      }

      try {
        await prisma.ticket.updateMany({
          where: { status: 'PENDING' },
          data: { status: 'ON_PROGRESS', statusOrder: 1 },
        })
      } catch {}

      // §13.5: pindahkan foto base64 lama (Ticket.installPhotos) ke file store.
      try {
        await migrateLegacyInstallPhotos()
      } catch {}

      if (process.env.NODE_ENV !== 'production' && process.env.SEED_DEV_ADMIN === '1') {
        try {
          const userCount = await prisma.user.count()
          if (userCount === 0) {
            const hashed = await bcrypt.hash('123456', 10)
            await prisma.user.create({
              data: {
                name: 'Admin',
                username: 'admin',
                password: hashed,
                role: 'ADMIN',
              },
            })
          }
        } catch {}
      }
    })()
  }
  await g.__dbInitPromise
}

export async function ensureUserDivisionColumn() {
  if (!g.__userDivisionInitPromise) {
    g.__userDivisionInitPromise = (async () => {
      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "division" TEXT;`)
      } catch (e) {
        g.__userDivisionInitPromise = undefined
        throw e
      }
    })()
  }
  await g.__userDivisionInitPromise
}

function quoteLiteral(value: string) {
  return `'${value.replace(/'/g, "''")}'`
}

function quoteIdent(value: string) {
  return `"${value.replace(/"/g, '""')}"`
}

async function resolveUserTableName() {
  const candidates = [
    { reg: '"User"', name: 'User' },
    { reg: '"user"', name: 'user' },
  ]
  for (const c of candidates) {
    try {
      const rows = await prisma.$queryRawUnsafe<Array<{ tableName: string | null }>>(
        `SELECT to_regclass(${quoteLiteral(c.reg)})::text AS "tableName";`
      )
      if (rows?.[0]?.tableName) return c
    } catch {}
  }
  return null
}

export async function ensureUserRoleValues() {
  if (!g.__userRoleInitPromise) {
    g.__userRoleInitPromise = (async () => {
      const table = await resolveUserTableName()
      if (!table) return

      const allowedRoles = APP_ROLE_VALUES

      try {
        const rows = await prisma.$queryRawUnsafe<Array<{ data_type: string; udt_name: string }>>(
          `SELECT data_type, udt_name
           FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = ${quoteLiteral(table.name)} AND column_name = 'role'
           LIMIT 1;`
        )
        const info = rows?.[0]
        if (info?.data_type === 'USER-DEFINED' && info.udt_name) {
          const typeIdent = quoteIdent(info.udt_name)
          for (const role of allowedRoles) {
            try {
              await prisma.$executeRawUnsafe(`ALTER TYPE ${typeIdent} ADD VALUE ${quoteLiteral(role)};`)
            } catch {}
          }
        }
      } catch {}

      try {
        const constraints = await prisma.$queryRawUnsafe<Array<{ conname: string; def: string }>>(
          `SELECT conname, pg_get_constraintdef(oid) AS def
           FROM pg_constraint
           WHERE conrelid = ${table.reg}::regclass
             AND contype = 'c'
             AND pg_get_constraintdef(oid) ILIKE '%role%';`
        )

        for (const c of constraints) {
          const def = String(c.def ?? '')
          if (!def.toLowerCase().includes('role')) continue
          try {
            await prisma.$executeRawUnsafe(
              `ALTER TABLE ${table.reg} DROP CONSTRAINT IF EXISTS ${quoteIdent(String(c.conname))};`
            )
          } catch {}
        }

        const constraintName = `${table.name}_role_check`
        const roleLiterals = allowedRoles.map(quoteLiteral).join(', ')
        await prisma.$executeRawUnsafe(
          `ALTER TABLE ${table.reg}
           ADD CONSTRAINT ${quoteIdent(constraintName)}
           CHECK ("role" IN (${roleLiterals}));`
        )
      } catch {}
    })()
  }

  await g.__userRoleInitPromise
}

export async function ensureUserPositionAndSubdivisionColumns() {
  if (!g.__userPositionSubdivisionInitPromise) {
    g.__userPositionSubdivisionInitPromise = (async () => {
      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "position" TEXT;`)
        await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "subdivision" TEXT;`)
      } catch (e) {
        g.__userPositionSubdivisionInitPromise = undefined
        throw e
      }
    })()
  }
  await g.__userPositionSubdivisionInitPromise
}
