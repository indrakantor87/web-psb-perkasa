import { prisma } from '@/lib/prisma'

type GlobalState = {
  __ensureSalesDailyReportTable?: Promise<void>
}

const globalState = globalThis as unknown as GlobalState

async function ensureSalesDailyReportTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "SalesDailyReport" (
      "date" DATE PRIMARY KEY,
      "flyer" INTEGER NOT NULL DEFAULT 0,
      "prospekDatabase" INTEGER NOT NULL DEFAULT 0,
      "areaProduktif" TEXT NOT NULL DEFAULT '',
      "kendala" TEXT NOT NULL DEFAULT '',
      "eventName" TEXT NOT NULL DEFAULT '',
      "komunitas" TEXT NOT NULL DEFAULT '',
      "perijinanDesa" TEXT NOT NULL DEFAULT '',
      "perijinanStatus" TEXT NOT NULL DEFAULT '',
      "rtTercover" INTEGER NOT NULL DEFAULT 0,
      "pengawalanOnsite" INTEGER NOT NULL DEFAULT 0,
      "pengawalanOnchat" INTEGER NOT NULL DEFAULT 0,
      "pengawalanTidak" INTEGER NOT NULL DEFAULT 0,
      "createdById" INTEGER,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)
}

export async function ensureSalesDailyReportTableOnce() {
  if (!globalState.__ensureSalesDailyReportTable) {
    globalState.__ensureSalesDailyReportTable = ensureSalesDailyReportTable().catch((error) => {
      globalState.__ensureSalesDailyReportTable = undefined
      throw error
    })
  }

  await globalState.__ensureSalesDailyReportTable
}
