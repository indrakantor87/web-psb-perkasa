import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { cache } from '@/lib/cache'
import { canDispatchPsbTickets, isTechnicianRole } from '@/lib/access'
import { ensureDbOptimizations } from '@/lib/db-init'
import { sendPushToUsers } from '@/lib/push'
import { resolveMarketingUserIds } from '@/lib/marketing-users'

export const dynamic = 'force-dynamic'

/** Ubah "YYYY-MM-DD" menjadi Date pada UTC midnight agar cocok dengan kolom DATE. */
function parseScheduledDate(value: unknown): Date | null {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
  if (!m) {
    const d = new Date(raw)
    return isNaN(d.getTime()) ? null : d
  }
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00.000Z`)
  return isNaN(d.getTime()) ? null : d
}

/** Tanggal hari ini menurut zona Asia/Jakarta sebagai UTC midnight. */
function todayJakarta(): Date {
  const shifted = new Date(Date.now() + 7 * 60 * 60 * 1000)
  const y = shifted.getUTCFullYear()
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const da = String(shifted.getUTCDate()).padStart(2, '0')
  return new Date(`${y}-${mo}-${da}T00:00:00.000Z`)
}

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const canDispatch = canDispatchPsbTickets(
    session.user.role,
    session.user.position,
    session.user.subdivision,
    session.user.division
  )
  if (!canDispatch) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  await ensureDbOptimizations().catch(() => {})

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const rawIds = Array.isArray(body.ids) ? body.ids : []
  const ids = Array.from(
    new Set(
      rawIds
        .map((v) => parseInt(String(v), 10))
        .filter((n) => Number.isFinite(n) && n > 0)
    )
  )
  const technicianId = parseInt(String(body.technicianId ?? ''), 10)
  if (ids.length === 0) {
    return NextResponse.json({ error: 'Pilih minimal satu tiket' }, { status: 400 })
  }
  if (!Number.isFinite(technicianId)) {
    return NextResponse.json({ error: 'Teknisi wajib dipilih' }, { status: 400 })
  }

  const technician = await prisma.user.findUnique({
    where: { id: technicianId },
    select: { id: true, name: true, role: true },
  })
  if (!technician || !isTechnicianRole(technician.role)) {
    return NextResponse.json({ error: 'Teknisi tidak valid' }, { status: 400 })
  }

  const scheduledDate = parseScheduledDate(body.scheduledDate) ?? todayJakarta()

  const existing = await prisma.ticket.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true, marketingName: true },
  })
  const eligibleIds = existing.filter((t) => t.status !== 'CLOSE').map((t) => t.id)
  const skipped = ids.length - eligibleIds.length

  if (eligibleIds.length > 0) {
    await prisma.ticket.updateMany({
      where: { id: { in: eligibleIds } },
      data: {
        status: 'ON_PROGRESS',
        statusOrder: 1,
        teknisi: technician.name,
        assignedTechnicianId: technician.id,
        dispatchedAt: new Date(),
        dispatchedById: session.user.id,
        scheduledDate,
      },
    })
  }

  cache.invalidateByPrefix('tickets-list:')
  cache.invalidateByPrefix('tickets:')

  if (eligibleIds.length > 0) {
    // Notifikasi tepat sasaran ke perangkat teknisi yang ditugaskan.
    try {
      await sendPushToUsers(
        [technician.id],
        {
          title: 'Ticket PSB Baru',
          body: `Anda mendapat ${eligibleIds.length} tiket PSB untuk dipasang`,
          data: {
            type: 'psb-dispatch',
            module: 'psb-ticket',
            target: '/psb-ticket',
            ticketIds: eligibleIds.join(','),
          },
        },
        [technician.role]
      )
    } catch {}

    // Marketing pemilik tiket diberi tahu bahwa PSB sedang dijadwalkan ke teknisi.
    try {
      const eligibleSet = new Set(eligibleIds)
      const ownerNames = existing
        .filter((t) => eligibleSet.has(t.id))
        .map((t) => t.marketingName)
      const ownerIds = await resolveMarketingUserIds(ownerNames)
      await sendPushToUsers(
        ownerIds,
        {
          title: 'Ticket PSB Dijadwalkan',
          body: `${eligibleIds.length} data PSB dijadwalkan dipasang oleh ${technician.name}`,
          data: { type: 'psb-dispatch', module: 'psb', target: '/list' },
        },
        ['MARKETING']
      )
    } catch {}
  }

  return NextResponse.json({ dispatched: eligibleIds.length, skipped })
}
