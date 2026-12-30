import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { cache } from '@/lib/cache'
import { canDispatchPsbTickets } from '@/lib/access'
import { ensureDbOptimizations } from '@/lib/db-init'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const canUndispatch = canDispatchPsbTickets(
    session.user.role,
    session.user.position,
    session.user.subdivision,
    session.user.division
  )
  if (!canUndispatch) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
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
  if (ids.length === 0) {
    return NextResponse.json({ error: 'Pilih minimal satu tiket' }, { status: 400 })
  }
  const reason = String(body.reason ?? '').trim().slice(0, 500) || null

  const result = await prisma.ticket.updateMany({
    where: { id: { in: ids }, status: { not: 'CLOSE' } },
    data: {
      status: 'OPEN',
      statusOrder: 0,
      teknisi: null,
      assignedTechnicianId: null,
      dispatchedAt: null,
      dispatchedById: null,
      scheduledDate: null,
      unassignedAt: new Date(),
      unassignedById: session.user.id,
      unassignReason: reason,
    },
  })

  cache.invalidateByPrefix('tickets-list:')
  cache.invalidateByPrefix('tickets:')

  return NextResponse.json({ undispatched: result.count })
}
