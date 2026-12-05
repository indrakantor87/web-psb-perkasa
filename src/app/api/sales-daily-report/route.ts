import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'
import { ensureSalesDailyReportTableOnce } from '@/lib/sales-daily-report-schema'
import { normalizeSalesDailyReportRow, parseSalesDailyReportInput } from '@/lib/sales-daily-report'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

const MENU_KEY = 'sales-report' as const

function forbiddenResponse() {
  return NextResponse.json({ error: 'Tidak memiliki akses ke laporan penjualan harian.' }, { status: 403 })
}

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canAccessMenu(session.user.role, MENU_KEY, session.user.position, session.user.subdivision, session.user.division)) {
    return forbiddenResponse()
  }

  try {
    await ensureSalesDailyReportTableOnce()
    const params = new URL(request.url).searchParams
    const month = Number(params.get('month'))
    const year = Number(params.get('year'))
    const hasPeriod = Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(year) && year >= 2000 && year <= 2200

    const rows = hasPeriod
      ? await prisma.$queryRaw<Array<Record<string, unknown>>>`
          SELECT to_char("date", 'YYYY-MM-DD') AS "date", "flyer", "prospekDatabase",
                 "areaProduktif", "kendala", "eventName", "komunitas",
                 "perijinanDesa", "perijinanStatus", "rtTercover",
                 "pengawalanOnsite", "pengawalanOnchat", "pengawalanTidak"
          FROM "SalesDailyReport"
          WHERE EXTRACT(MONTH FROM "date") = ${month}
            AND EXTRACT(YEAR FROM "date") = ${year}
          ORDER BY "date" ASC
        `
      : await prisma.$queryRaw<Array<Record<string, unknown>>>`
          SELECT to_char("date", 'YYYY-MM-DD') AS "date", "flyer", "prospekDatabase",
                 "areaProduktif", "kendala", "eventName", "komunitas",
                 "perijinanDesa", "perijinanStatus", "rtTercover",
                 "pengawalanOnsite", "pengawalanOnchat", "pengawalanTidak"
          FROM "SalesDailyReport"
          ORDER BY "date" DESC
          LIMIT 200
        `

    return NextResponse.json(rows.map(normalizeSalesDailyReportRow))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memuat laporan penjualan harian.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canAccessMenu(session.user.role, MENU_KEY, session.user.position, session.user.subdivision, session.user.division) ||
      !canMutateMenu(session.user.role, MENU_KEY, session.user.position, session.user.subdivision, session.user.division)) {
    return forbiddenResponse()
  }

  let input
  try {
    input = parseSalesDailyReportInput(await request.json())
  } catch {
    input = null
  }
  if (!input) return NextResponse.json({ error: 'Data laporan tidak valid.' }, { status: 400 })

  try {
    await ensureSalesDailyReportTableOnce()
    const [row] = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO "SalesDailyReport" (
        "date", "flyer", "prospekDatabase", "areaProduktif", "kendala",
        "eventName", "komunitas", "perijinanDesa", "perijinanStatus",
        "rtTercover", "pengawalanOnsite", "pengawalanOnchat", "pengawalanTidak",
        "createdById"
      )
      VALUES (
        CAST(${input.date} AS DATE), ${input.flyer}, ${input.prospekDatabase},
        ${input.areaProduktif}, ${input.kendala}, ${input.eventName}, ${input.komunitas},
        ${input.perijinanDesa}, ${input.perijinanStatus}, ${input.rtTercover},
        ${input.pengawalanOnsite}, ${input.pengawalanOnchat}, ${input.pengawalanTidak},
        ${session.user.id}
      )
      RETURNING to_char("date", 'YYYY-MM-DD') AS "date", "flyer", "prospekDatabase",
                "areaProduktif", "kendala", "eventName", "komunitas",
                "perijinanDesa", "perijinanStatus", "rtTercover",
                "pengawalanOnsite", "pengawalanOnchat", "pengawalanTidak"
    `

    return NextResponse.json(normalizeSalesDailyReportRow(row), { status: 201 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menyimpan laporan penjualan harian.'
    const isDuplicateDate = /unique|23505/i.test(message)
    return NextResponse.json(
      { error: isDuplicateDate ? 'Sudah ada laporan pada tanggal tersebut.' : message },
      { status: isDuplicateDate ? 409 : 500 }
    )
  }
}
