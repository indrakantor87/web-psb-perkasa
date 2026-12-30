import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { isAdminRole, isTechnicianRole, normalizeRole } from '@/lib/access'
import { ensureDbOptimizations } from '@/lib/db-init'
import { toDisplayMarketingName } from '@/lib/marketing-users'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const role = normalizeRole(session.user.role)
  const isTech = isTechnicianRole(role)
  const isAdmin = isAdminRole(role)
  if (!isTech && !isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  await ensureDbOptimizations().catch(() => {})

  const { id } = await params
  const ticketId = parseInt(id, 10)
  if (!Number.isFinite(ticketId)) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      customerName: true,
      phoneNumber: true,
      package: true,
      marketingName: true,
      description: true,
      locationMap: true,
      status: true,
      pengawalan: true,
      priority: true,
      scheduledDate: true,
      dispatchedAt: true,
      assignedTechnicianId: true,
      teknisi: true,
      odpId: true,
      portNumber: true,
      installedDate: true,
      installSn: true,
      installNote: true,
      installRedaman: true,
      pembayaran: true,
      installPhotos: true,
      installPhotoIds: true,
      odp: { select: { nama_odp: true, lokasi: true } },
    },
  })

  if (!ticket) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  // Teknisi hanya boleh mengakses tiket yang ditugaskan kepadanya.
  if (isTech && !isAdmin && ticket.assignedTechnicianId && ticket.assignedTechnicianId !== session.user.id) {
    return NextResponse.json({ error: 'Tiket ini bukan tugas Anda' }, { status: 403 })
  }

  return NextResponse.json(
    { ...ticket, marketingName: toDisplayMarketingName(ticket.marketingName) },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
