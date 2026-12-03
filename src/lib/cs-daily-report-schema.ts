import { prisma } from '@/lib/prisma'

type GlobalState = {
  __ensureCsDailyReportTable?: Promise<void>
}

const globalState = globalThis as unknown as GlobalState

async function ensureCsDailyReportTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "CsDailyReport" (
      "date" DATE PRIMARY KEY,
      "totalChat" INTEGER NOT NULL DEFAULT 0,
      "totalCalls" INTEGER NOT NULL DEFAULT 0,
      "paymentLink" INTEGER NOT NULL DEFAULT 0,
      "productInquiry" INTEGER NOT NULL DEFAULT 0,
      "passwordChange" INTEGER NOT NULL DEFAULT 0,
      "issue" INTEGER NOT NULL DEFAULT 0,
      "dataChange" INTEGER NOT NULL DEFAULT 0,
      "dismantleOpen" INTEGER NOT NULL DEFAULT 0,
      "dismantleClose" INTEGER NOT NULL DEFAULT 0,
      "psbOpen" INTEGER NOT NULL DEFAULT 0,
      "psbClose" INTEGER NOT NULL DEFAULT 0,
      "telegramPsbPercent" NUMERIC(5,2) NOT NULL DEFAULT 0,
      "operationalFormPercent" NUMERIC(5,2) NOT NULL DEFAULT 0,
      "notes" TEXT NOT NULL DEFAULT '',
      "createdById" INTEGER,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)
}

export async function ensureCsDailyReportTableOnce() {
  if (!globalState.__ensureCsDailyReportTable) {
    globalState.__ensureCsDailyReportTable = ensureCsDailyReportTable().catch((error) => {
      globalState.__ensureCsDailyReportTable = undefined
      throw error
    })
  }

  await globalState.__ensureCsDailyReportTable
}
