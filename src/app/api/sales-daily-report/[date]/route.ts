import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'
import { ensureSalesDailyReportTableOnce } from '@/lib/sales-daily-report-schema'
import { normalizeSalesDailyReportRow, parseSalesDailyReportInput } from '@/lib/sales-daily-report'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ date: string }> }

const MENU_KEY = 'sales-report' as const

function forbiddenResponse() {
  return NextResponse.json({ error: 'Tidak memiliki akses ke laporan penjualan harian.' }, { status: 403 })
}

export async function PUT(request: Request, { params }: RouteContext) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canAccessMenu(session.user.role, MENU_KEY, session.user.position, session.user.subdivision, session.user.division) ||
      !canMutateMenu(session.user.role, MENU_KEY, session.user.position, session.user.subdivision, session.user.division)) {
    return forbiddenResponse()
  }

  const { date: originalDate } = await params
  if (!/^\d{4}-\d{2}-\d{2}$/.test(originalDate)) {
    return NextResponse.json({ error: 'Tanggal laporan tidak valid.' }, { status: 400 })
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
      UPDATE "SalesDailyReport"
      SET "date" = CAST(${input.date} AS DATE),
          "flyer" = ${input.flyer},
          "prospekDatabase" = ${input.prospekDatabase},
          "areaProduktif" = ${input.areaProduktif},
          "kendala" = ${input.kendala},
          "eventName" = ${input.eventName},
          "komunitas" = ${input.komunitas},
          "perijinanDesa" = ${input.perijinanDesa},
          "perijinanStatus" = ${input.perijinanStatus},
          "rtTercover" = ${input.rtTercover},
          "pengawalanOnsite" = ${input.pengawalanOnsite},
          "pengawalanOnchat" = ${input.pengawalanOnchat},
          "pengawalanTidak" = ${input.pengawalanTidak},
          "updatedAt" = CURRENT_TIMESTAMP
      WHERE "date" = CAST(${originalDate} AS DATE)
      RETURNING to_char("date", 'YYYY-MM-DD') AS "date", "flyer", "prospekDatabase",
                "areaProduktif", "kendala", "eventName", "komunitas",
                "perijinanDesa", "perijinanStatus", "rtTercover",
                "pengawalanOnsite", "pengawalanOnchat", "pengawalanTidak"
    `

    if (!row) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 })
    return NextResponse.json(normalizeSalesDailyReportRow(row))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengubah laporan penjualan harian.'
    const isDuplicateDate = /unique|23505/i.test(message)
    return NextResponse.json(
      { error: isDuplicateDate ? 'Sudah ada laporan pada tanggal tersebut.' : message },
      { status: isDuplicateDate ? 409 : 500 }
    )
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canAccessMenu(session.user.role, MENU_KEY, session.user.position, session.user.subdivision, session.user.division) ||
      !canMutateMenu(session.user.role, MENU_KEY, session.user.position, session.user.subdivision, session.user.division)) {
    return forbiddenResponse()
  }

  const { date } = await params
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: 'Tanggal laporan tidak valid.' }, { status: 400 })
  }

  try {
    await ensureSalesDailyReportTableOnce()
    const [row] = await prisma.$queryRaw<Array<{ date: string }>>`
      DELETE FROM "SalesDailyReport"
      WHERE "date" = CAST(${date} AS DATE)
      RETURNING to_char("date", 'YYYY-MM-DD') AS "date"
    `
    if (!row) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menghapus laporan penjualan harian.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
