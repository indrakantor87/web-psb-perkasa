import { prisma } from '@/lib/prisma'

type GlobalState = {
  __ensureNocDailyReportTable?: Promise<void>
}

const globalState = globalThis as unknown as GlobalState

async function ensureNocDailyReportTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "NocDailyReport" (
      "date" DATE PRIMARY KEY,
      "statusMetroPercent" NUMERIC(5,2) NOT NULL DEFAULT 0,
      "activationPsb" INTEGER NOT NULL DEFAULT 0,
      "activationLainnya" INTEGER NOT NULL DEFAULT 0,
      "troubleshootOpen" INTEGER NOT NULL DEFAULT 0,
      "troubleshootClose" INTEGER NOT NULL DEFAULT 0,
      "troubleshootPending" INTEGER NOT NULL DEFAULT 0,
      "troubleshootOverdue" INTEGER NOT NULL DEFAULT 0,
      "troubleshootBerulang" INTEGER NOT NULL DEFAULT 0,
      "troubleshootJalurPutus" INTEGER NOT NULL DEFAULT 0,
      "preventiveOpen" INTEGER NOT NULL DEFAULT 0,
      "preventiveClose" INTEGER NOT NULL DEFAULT 0,
      "preventivePending" INTEGER NOT NULL DEFAULT 0,
      "preventiveOverdue" INTEGER NOT NULL DEFAULT 0,
      "checkingJumlah" INTEGER NOT NULL DEFAULT 0,
      "checkingRusak" INTEGER NOT NULL DEFAULT 0,
      "hapusUser" INTEGER NOT NULL DEFAULT 0,
      "keterangan" TEXT NOT NULL DEFAULT '',
      "createdById" INTEGER,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)
}

export async function ensureNocDailyReportTableOnce() {
  if (!globalState.__ensureNocDailyReportTable) {
    globalState.__ensureNocDailyReportTable = ensureNocDailyReportTable().catch((error) => {
      globalState.__ensureNocDailyReportTable = undefined
      throw error
    })
  }

  await globalState.__ensureNocDailyReportTable
}
