import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'
import { ensureCsDailyReportTableOnce } from '@/lib/cs-daily-report-schema'
import { normalizeCsDailyReportRow, parseCsDailyReportInput } from '@/lib/cs-daily-report'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ date: string }> }

function forbiddenResponse() {
  return NextResponse.json({ error: 'Tidak memiliki akses ke laporan CS.' }, { status: 403 })
}

export async function PUT(request: Request, { params }: RouteContext) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (
    !canAccessMenu(
      session.user.role,
      'cs-report',
      session.user.position,
      session.user.subdivision,
      session.user.division
    ) ||
    !canMutateMenu(
      session.user.role,
      'cs-report',
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  ) {
    return forbiddenResponse()
  }

  const { date: originalDate } = await params
  if (!/^\d{4}-\d{2}-\d{2}$/.test(originalDate)) {
    return NextResponse.json({ error: 'Tanggal laporan tidak valid.' }, { status: 400 })
  }

  let input
  try {
    input = parseCsDailyReportInput(await request.json())
  } catch {
    input = null
  }
  if (!input) return NextResponse.json({ error: 'Data laporan tidak valid.' }, { status: 400 })

  try {
    await ensureCsDailyReportTableOnce()
    const [row] = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      UPDATE "CsDailyReport"
      SET "date" = CAST(${input.date} AS DATE),
          "totalChat" = ${input.totalChat},
          "totalCalls" = ${input.totalCalls},
          "paymentLink" = ${input.paymentLink},
          "productInquiry" = ${input.productInquiry},
          "passwordChange" = ${input.passwordChange},
          "issue" = ${input.issue},
          "dataChange" = ${input.dataChange},
          "dismantleOpen" = ${input.dismantleOpen},
          "dismantleClose" = ${input.dismantleClose},
          "psbOpen" = ${input.psbOpen},
          "psbClose" = ${input.psbClose},
          "telegramPsbPercent" = ${input.telegramPsbPercent},
          "operationalFormPercent" = ${input.operationalFormPercent},
          "notes" = ${input.notes},
          "updatedAt" = CURRENT_TIMESTAMP
      WHERE "date" = CAST(${originalDate} AS DATE)
      RETURNING to_char("date", 'YYYY-MM-DD') AS "date", "totalChat", "totalCalls",
                "paymentLink", "productInquiry", "passwordChange", "issue", "dataChange",
                "dismantleOpen", "dismantleClose", "psbOpen", "psbClose",
                "telegramPsbPercent", "operationalFormPercent", "notes"
    `

    if (!row) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 })
    return NextResponse.json(normalizeCsDailyReportRow(row))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengubah laporan CS.'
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
  if (
    !canAccessMenu(
      session.user.role,
      'cs-report',
      session.user.position,
      session.user.subdivision,
      session.user.division
    ) ||
    !canMutateMenu(
      session.user.role,
      'cs-report',
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  ) {
    return forbiddenResponse()
  }

  const { date } = await params
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: 'Tanggal laporan tidak valid.' }, { status: 400 })
  }

  try {
    await ensureCsDailyReportTableOnce()
    const [row] = await prisma.$queryRaw<Array<{ date: string }>>`
      DELETE FROM "CsDailyReport"
      WHERE "date" = CAST(${date} AS DATE)
      RETURNING to_char("date", 'YYYY-MM-DD') AS "date"
    `
    if (!row) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menghapus laporan CS.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
