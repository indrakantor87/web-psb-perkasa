import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'
import { ensureNocDailyReportTableOnce } from '@/lib/noc-daily-report-schema'
import { normalizeNocDailyReportRow, parseNocDailyReportInput } from '@/lib/noc-daily-report'
import { prisma } from '@/lib/prisma'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ date: string }> }
const MENU_KEY = 'noc-report' as const

function forbiddenResponse() {
  return NextResponse.json({ error: 'Tidak memiliki akses ke laporan NOC.' }, { status: 403 })
}

function canWrite(role: string, position?: string | null, subdivision?: string | null, division?: string | null) {
  return (
    canAccessMenu(role, MENU_KEY, position, subdivision, division) &&
    canMutateMenu(role, MENU_KEY, position, subdivision, division)
  )
}

function isValidDate(date: string) {
  const parsedDate = new Date(`${date}T00:00:00.000Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === date
}

export async function PUT(request: Request, { params }: RouteContext) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canWrite(session.user.role, session.user.position, session.user.subdivision, session.user.division)) {
    return forbiddenResponse()
  }

  const { date: originalDate } = await params
  if (!isValidDate(originalDate)) {
    return NextResponse.json({ error: 'Tanggal laporan tidak valid.' }, { status: 400 })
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
      UPDATE "NocDailyReport"
      SET "date" = CAST(${input.date} AS DATE),
          "statusMetroPercent" = ${input.statusMetroPercent},
          "activationPsb" = ${input.activationPsb},
          "activationLainnya" = ${input.activationLainnya},
          "troubleshootOpen" = ${input.troubleshootOpen},
          "troubleshootClose" = ${input.troubleshootClose},
          "troubleshootPending" = ${input.troubleshootPending},
          "troubleshootOverdue" = ${input.troubleshootOverdue},
          "troubleshootBerulang" = ${input.troubleshootBerulang},
          "troubleshootJalurPutus" = ${input.troubleshootJalurPutus},
          "preventiveOpen" = ${input.preventiveOpen},
          "preventiveClose" = ${input.preventiveClose},
          "preventivePending" = ${input.preventivePending},
          "preventiveOverdue" = ${input.preventiveOverdue},
          "checkingJumlah" = ${input.checkingJumlah},
          "checkingRusak" = ${input.checkingRusak},
          "hapusUser" = ${input.hapusUser},
          "keterangan" = ${input.keterangan},
          "updatedAt" = CURRENT_TIMESTAMP
      WHERE "date" = CAST(${originalDate} AS DATE)
      RETURNING to_char("date", 'YYYY-MM-DD') AS "date", "statusMetroPercent",
                "activationPsb", "activationLainnya", "troubleshootOpen", "troubleshootClose",
                "troubleshootPending", "troubleshootOverdue", "troubleshootBerulang",
                "troubleshootJalurPutus", "preventiveOpen", "preventiveClose",
                "preventivePending", "preventiveOverdue", "checkingJumlah", "checkingRusak",
                "hapusUser", "keterangan"
    `
    if (!row) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 })
    return NextResponse.json(normalizeNocDailyReportRow(row))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengubah laporan NOC.'
    const duplicate = /unique|23505/i.test(message)
    return NextResponse.json(
      { error: duplicate ? 'Sudah ada laporan pada tanggal tersebut.' : message },
      { status: duplicate ? 409 : 500 }
    )
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canWrite(session.user.role, session.user.position, session.user.subdivision, session.user.division)) {
    return forbiddenResponse()
  }

  const { date } = await params
  if (!isValidDate(date)) {
    return NextResponse.json({ error: 'Tanggal laporan tidak valid.' }, { status: 400 })
  }

  try {
    await ensureNocDailyReportTableOnce()
    const [row] = await prisma.$queryRaw<Array<{ date: string }>>`
      DELETE FROM "NocDailyReport"
      WHERE "date" = CAST(${date} AS DATE)
      RETURNING to_char("date", 'YYYY-MM-DD') AS "date"
    `
    if (!row) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menghapus laporan NOC.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
