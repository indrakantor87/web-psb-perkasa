import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { canDispatchPsbTickets, isTechnicianRole, normalizeRole } from '@/lib/access'
import { ensureDbOptimizations } from '@/lib/db-init'

export const dynamic = 'force-dynamic'

/** Tanggal hari ini menurut zona Asia/Jakarta sebagai UTC midnight (cocok kolom DATE). */
function todayJakarta(): Date {
  const shifted = new Date(Date.now() + 7 * 60 * 60 * 1000)
  const y = shifted.getUTCFullYear()
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const da = String(shifted.getUTCDate()).padStart(2, '0')
  return new Date(`${y}-${mo}-${da}T00:00:00.000Z`)
}

/**
 * Ringkasan angka untuk badge menu:
 * - Teknisi: tiket PSB belum terpasang (hari ini & seluruhnya).
 * - CS/Admin CS: baris PSB yang menunggu didistribusikan (status OPEN).
 */
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const role = normalizeRole(session.user.role)
  const isTech = isTechnicianRole(role)
  const canDispatch = canDispatchPsbTickets(
    session.user.role,
    session.user.position,
    session.user.subdivision,
    session.user.division
  )
  if (!isTech && !canDispatch) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  await ensureDbOptimizations().catch(() => {})

  const summary = { pendingToday: 0, pendingAll: 0, unassigned: 0 }

  if (isTech) {
    // Semua teknisi berbagi antrean yang sama, jadi badge menghitung seluruh
    // tiket PSB yang sudah dijadwalkan (bukan hanya milik satu teknisi).
    const [pendingToday, pendingAll] = await Promise.all([
      prisma.ticket.count({
        where: {
          assignedTechnicianId: { not: null },
          status: { not: 'CLOSE' },
          scheduledDate: todayJakarta(),
        },
      }),
      prisma.ticket.count({
        where: { assignedTechnicianId: { not: null }, status: { not: 'CLOSE' } },
      }),
    ])
    summary.pendingToday = pendingToday
    summary.pendingAll = pendingAll
  } else {
    summary.unassigned = await prisma.ticket.count({ where: { status: 'OPEN' } })
  }

  return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store' } })
}
