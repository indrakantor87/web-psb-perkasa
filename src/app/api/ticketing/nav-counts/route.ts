import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import {
  canAccessMenu,
  canAccessTroubleTicketRecords,
  getDivisionFromRole,
  isAdminRole,
  isMarketingServiceManager,
  isSalesSupervisor,
  isTechnicianRole,
  normalizeRole,
} from '@/lib/access'
import { getTicketsListData } from '@/lib/tickets-list-cache'
import { jakartaMonthRange, jakartaMonthStartOffset, jakartaNow } from '@/lib/jakarta-time'
import { buildDismantleMarketingOwners } from '@/lib/isolation-dismantle-scope'
import { ensureDismantleTicketsTable, listDismantleTickets } from '@/lib/dismantle-tickets'
import { ensureDbOptimizations } from '@/lib/db-init'
import type { SessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

/**
 * Hitung jumlah tiket Trouble Ticket yang belum selesai (OPEN) sesuai cakupan
 * daftar user. Setara kartu "Open" pada daftar: mengikuti bulan berjalan untuk
 * non-teknisi dan cakupan pembuat untuk Marketing/Creator Digital.
 */
async function countOpenTroubleTickets(user: SessionUser, month: number, year: number): Promise<number> {
  const roleUpper = normalizeRole(user.role)
  const parts: string[] = []
  const params: unknown[] = []

  if (!isTechnicianRole(roleUpper)) {
    // Cakupan mengikuti bulan berjalan seperti kartu "Open" pada daftar: tiket OPEN
    // yang dibuka bulan ini, plus sisa tiket OPEN dari 1 bulan sebelumnya (carry-over).
    // Batas 1 bulan agar tiket lama (mis. tahun sebelumnya) tidak ikut terhitung.
    const { end: monthEnd } = jakartaMonthRange(year, month)
    const carryStart = jakartaMonthStartOffset(year, month, 1)
    params.push(carryStart)
    parts.push(`"openedAt" >= $${params.length}`)
    params.push(monthEnd)
    parts.push(`"openedAt" < $${params.length}`)
  }

  const isManager = isMarketingServiceManager(user.role, user.position, user.division)
  const isSpv = isSalesSupervisor(user.role, user.position, user.subdivision, user.division)
  if ((roleUpper === 'MARKETING' || roleUpper === 'CREATOR_DIGITAL') && !isManager && !isSpv) {
    params.push(user.id)
    parts.push(`"createdById" = $${params.length}`)
  }

  parts.push(`NOT ("closedAt" IS NOT NULL OR COALESCE(UPPER(TRIM("status")), '') IN ('CLOSE', 'CLOSED'))`)
  // Kartu "Open" pada daftar memisahkan tiket Preventive, jadi badge juga
  // tidak menghitungnya agar angkanya konsisten.
  parts.push(`NOT (COALESCE(UPPER(TRIM("category")), '') = 'PV' OR COALESCE(UPPER(TRIM("type")), '') = 'PREVENTIVE')`)

  const rows = await prisma.$queryRawUnsafe<Array<{ count: number }>>(
    `SELECT COUNT(*)::int AS count FROM "TroubleTicket" WHERE ${parts.join(' AND ')}`,
    ...params,
  )
  return Number(rows[0]?.count ?? 0)
}

/**
 * Angka badge untuk menu Ticketing (Data PSB, Trouble Ticket, Dismantle).
 * Tiap angka mengikuti scope daftar masing-masing user dan hanya menghitung
 * data yang berstatus OPEN.
 */
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const role = session.user.role
  const roleUpper = normalizeRole(role)
  const division = isAdminRole(roleUpper) ? 'ALL' : getDivisionFromRole(roleUpper)
  const now = jakartaNow()
  const month = now.getMonth() + 1
  const year = now.getFullYear()

  const result = { psb: 0, trouble: 0, dismantle: 0 }

  if (canAccessMenu(role, 'list')) {
    await ensureDbOptimizations().catch(() => {})
    const list = await getTicketsListData({
      role,
      userName: session.user.name,
      position: session.user.position,
      userSubdivision: session.user.subdivision,
      userDivision: session.user.division,
      division,
      month,
      year,
      status: 'ALL',
      marketing: '',
      search: '',
      psb: null,
      page: 1,
      pageSize: 1,
    }).catch(() => null)
    result.psb = list?.counts?.OPEN ?? 0
  }

  if (canAccessTroubleTicketRecords(role)) {
    result.trouble = await countOpenTroubleTickets(session.user, month, year).catch(() => 0)
  }

  if (canAccessMenu(role, 'dismantle')) {
    await ensureDismantleTicketsTable().catch(() => {})
    const marketingOwners = buildDismantleMarketingOwners(
      role,
      session.user.name,
      session.user.position,
      session.user.subdivision,
      session.user.division,
    )
    const payload = await listDismantleTickets({
      search: null,
      radboox: null,
      ticketStatus: 'ALL',
      marketingOwners,
      page: 1,
      limit: 1,
    }).catch(() => null)
    result.dismantle = payload?.total ?? 0
  }

  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
}
