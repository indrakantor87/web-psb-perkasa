import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'
import { ensureNocDailyReportTableOnce } from '@/lib/noc-daily-report-schema'
import { normalizeNocDailyReportRow, parseNocDailyReportInput } from '@/lib/noc-daily-report'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

const MENU_KEY = 'noc-report' as const

function canRead(role: string, position?: string | null, subdivision?: string | null, division?: string | null) {
  return canAccessMenu(role, MENU_KEY, position, subdivision, division)
}

function canWrite(role: string, position?: string | null, subdivision?: string | null, division?: string | null) {
  return canRead(role, position, subdivision, division) && canMutateMenu(role, MENU_KEY, position, subdivision, division)
}

function forbiddenResponse() {
  return NextResponse.json({ error: 'Tidak memiliki akses ke laporan NOC.' }, { status: 403 })
}

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canRead(session.user.role, session.user.position, session.user.subdivision, session.user.division)) {
    return forbiddenResponse()
  }

  try {
    await ensureNocDailyReportTableOnce()
    const params = new URL(request.url).searchParams
    const month = Number(params.get('month'))
    const year = Number(params.get('year'))
    const hasPeriod =
      Number.isInteger(month) && month >= 1 && month <= 12 &&
      Number.isInteger(year) && year >= 2000 && year <= 2200

    const rows = hasPeriod
      ? await prisma.$queryRaw<Array<Record<string, unknown>>>`
          SELECT to_char("date", 'YYYY-MM-DD') AS "date", "statusMetroPercent",
                 "activationPsb", "activationLainnya", "troubleshootOpen", "troubleshootClose",
                 "troubleshootPending", "troubleshootOverdue", "troubleshootBerulang",
                 "troubleshootJalurPutus", "preventiveOpen", "preventiveClose",
                 "preventivePending", "preventiveOverdue", "checkingJumlah", "checkingRusak",
                 "hapusUser", "keterangan"
          FROM "NocDailyReport"
          WHERE EXTRACT(MONTH FROM "date") = ${month}
            AND EXTRACT(YEAR FROM "date") = ${year}
          ORDER BY "date" ASC
        `
      : await prisma.$queryRaw<Array<Record<string, unknown>>>`
          SELECT to_char("date", 'YYYY-MM-DD') AS "date", "statusMetroPercent",
                 "activationPsb", "activationLainnya", "troubleshootOpen", "troubleshootClose",
                 "troubleshootPending", "troubleshootOverdue", "troubleshootBerulang",
                 "troubleshootJalurPutus", "preventiveOpen", "preventiveClose",
                 "preventivePending", "preventiveOverdue", "checkingJumlah", "checkingRusak",
                 "hapusUser", "keterangan"
          FROM "NocDailyReport"
          ORDER BY "date" DESC
          LIMIT 200
        `

    return NextResponse.json(rows.map(normalizeNocDailyReportRow))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memuat laporan NOC.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canWrite(session.user.role, session.user.position, session.user.subdivision, session.user.division)) {
    return forbiddenResponse()
  }

  let input
  try {
    input = parseNocDailyReportInput(await request.json())
  } catch {
    input = null
  }
  if (!input) return NextResponse.json({ error: 'Data laporan tidak valid.' }, { status: 400 })

  try {
    await ensureNocDailyReportTableOnce()
    const [row] = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      INSERT INTO "NocDailyReport" (
        "date", "statusMetroPercent", "activationPsb", "activationLainnya",
        "troubleshootOpen", "troubleshootClose", "troubleshootPending",
        "troubleshootOverdue", "troubleshootBerulang", "troubleshootJalurPutus",
        "preventiveOpen", "preventiveClose", "preventivePending", "preventiveOverdue",
        "checkingJumlah", "checkingRusak", "hapusUser", "keterangan", "createdById"
      )
      VALUES (
        CAST(${input.date} AS DATE), ${input.statusMetroPercent}, ${input.activationPsb},
        ${input.activationLainnya}, ${input.troubleshootOpen}, ${input.troubleshootClose},
        ${input.troubleshootPending}, ${input.troubleshootOverdue}, ${input.troubleshootBerulang},
        ${input.troubleshootJalurPutus}, ${input.preventiveOpen}, ${input.preventiveClose},
        ${input.preventivePending}, ${input.preventiveOverdue}, ${input.checkingJumlah},
        ${input.checkingRusak}, ${input.hapusUser}, ${input.keterangan}, ${session.user.id}
      )
      ON CONFLICT ("date") DO NOTHING
      RETURNING to_char("date", 'YYYY-MM-DD') AS "date", "statusMetroPercent",
                "activationPsb", "activationLainnya", "troubleshootOpen", "troubleshootClose",
                "troubleshootPending", "troubleshootOverdue", "troubleshootBerulang",
                "troubleshootJalurPutus", "preventiveOpen", "preventiveClose",
                "preventivePending", "preventiveOverdue", "checkingJumlah", "checkingRusak",
                "hapusUser", "keterangan"
    `
    if (!row) return NextResponse.json({ error: 'Sudah ada laporan pada tanggal tersebut.' }, { status: 409 })
    return NextResponse.json(normalizeNocDailyReportRow(row), { status: 201 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menyimpan laporan NOC.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
