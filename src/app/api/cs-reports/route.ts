import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'
import { ensureCsDailyReportTableOnce } from '@/lib/cs-daily-report-schema'
import { normalizeCsDailyReportRow, parseCsDailyReportInput } from '@/lib/cs-daily-report'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

function forbiddenResponse() {
  return NextResponse.json({ error: 'Tidak memiliki akses ke laporan CS.' }, { status: 403 })
}

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (
    !canAccessMenu(
      session.user.role,
      'cs-report',
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  ) {
    return forbiddenResponse()
  }

  try {
    await ensureCsDailyReportTableOnce()
    const params = new URL(request.url).searchParams
    const month = Number(params.get('month'))
    const year = Number(params.get('year'))
    const hasPeriod = Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(year) && year >= 2000 && year <= 2200

    const rows = hasPeriod
      ? await prisma.$queryRaw<Array<Record<string, unknown>>>`
          SELECT to_char("date", 'YYYY-MM-DD') AS "date", "totalChat", "totalCalls",
                 "paymentLink", "productInquiry", "passwordChange", "issue", "dataChange",
                 "dismantleOpen", "dismantleClose", "psbOpen", "psbClose",
                 "telegramPsbPercent", "operationalFormPercent", "notes"
          FROM "CsDailyReport"
          WHERE EXTRACT(MONTH FROM "date") = ${month}
            AND EXTRACT(YEAR FROM "date") = ${year}
          ORDER BY "date" ASC
        `
      : await prisma.$queryRaw<Array<Record<string, unknown>>>`
          SELECT to_char("date", 'YYYY-MM-DD') AS "date", "totalChat", "totalCalls",
                 "paymentLink", "productInquiry", "passwordChange", "issue", "dataChange",
                 "dismantleOpen", "dismantleClose", "psbOpen", "psbClose",
                 "telegramPsbPercent", "operationalFormPercent", "notes"
          FROM "CsDailyReport"
          ORDER BY "date" DESC
          LIMIT 200
        `

    return NextResponse.json(rows.map(normalizeCsDailyReportRow))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memuat laporan CS.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: Request) {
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
      INSERT INTO "CsDailyReport" (
        "date", "totalChat", "totalCalls", "paymentLink", "productInquiry",
        "passwordChange", "issue", "dataChange", "dismantleOpen", "dismantleClose",
        "psbOpen", "psbClose", "telegramPsbPercent", "operationalFormPercent",
        "notes", "createdById"
      )
      VALUES (
        CAST(${input.date} AS DATE), ${input.totalChat}, ${input.totalCalls},
        ${input.paymentLink}, ${input.productInquiry}, ${input.passwordChange},
        ${input.issue}, ${input.dataChange}, ${input.dismantleOpen}, ${input.dismantleClose},
        ${input.psbOpen}, ${input.psbClose}, ${input.telegramPsbPercent},
        ${input.operationalFormPercent}, ${input.notes}, ${session.user.id}
      )
      ON CONFLICT ("date") DO NOTHING
      RETURNING to_char("date", 'YYYY-MM-DD') AS "date", "totalChat", "totalCalls",
                "paymentLink", "productInquiry", "passwordChange", "issue", "dataChange",
                "dismantleOpen", "dismantleClose", "psbOpen", "psbClose",
                "telegramPsbPercent", "operationalFormPercent", "notes"
    `

    if (!row) return NextResponse.json({ error: 'Laporan untuk tanggal tersebut sudah ada.' }, { status: 409 })
    return NextResponse.json(normalizeCsDailyReportRow(row), { status: 201 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menyimpan laporan CS.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
