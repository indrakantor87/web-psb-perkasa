import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { isAdminRole, isTechnicianRole, normalizeRole } from '@/lib/access'
import { ensureDbOptimizations } from '@/lib/db-init'
import { ensureHrSchemaOnce } from '@/lib/hr-schema'
import { getMarketingWhatsappMap, marketingNameKey, toDisplayMarketingName } from '@/lib/marketing-users'
import { jakartaMonthRange } from '@/lib/jakarta-time'

export const dynamic = 'force-dynamic'

/** Ubah "YYYY-MM-DD" menjadi Date pada UTC midnight agar cocok dengan kolom DATE. */
function parseDayKey(value: string | null): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? '').trim())
  if (!m) return null
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00.000Z`)
  return isNaN(d.getTime()) ? null : d
}

/** Tanggal hari ini menurut zona Asia/Jakarta sebagai "YYYY-MM-DD". */
function todayJakartaKey(): string {
  const shifted = new Date(Date.now() + 7 * 60 * 60 * 1000)
  const y = shifted.getUTCFullYear()
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const da = String(shifted.getUTCDate()).padStart(2, '0')
  return `${y}-${mo}-${da}`
}

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const role = normalizeRole(session.user.role)
  const isTech = isTechnicianRole(role)
  const isAdmin = isAdminRole(role)
  if (!isTech && !isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  await ensureDbOptimizations().catch(() => {})
  // Pastikan kolom Employee.phone (sumber nomor WA marketing) sudah ada.
  await ensureHrSchemaOnce().catch(() => {})

  const { searchParams } = new URL(request.url)
  const scope = (searchParams.get('scope') || 'today').toLowerCase()
  const statusParam = (searchParams.get('status') || 'open').toLowerCase()

  // Semua teknisi melihat seluruh tiket PSB yang sudah dijadwalkan (fleksibel:
  // siapa pun boleh mengerjakan). Filter technicianId hanya opsional (admin).
  const and: Prisma.TicketWhereInput[] = [{ assignedTechnicianId: { not: null } }]

  const techId = parseInt(String(searchParams.get('technicianId') ?? ''), 10)
  if (Number.isFinite(techId)) and.push({ assignedTechnicianId: techId })

  const dateFromKey = parseDayKey(searchParams.get('dateFrom'))
  const dateToKey = parseDayKey(searchParams.get('dateTo'))
  // Filter bulan (YYYY-MM) untuk riwayat PSB selesai: memakai tanggal pemasangan
  // (installedDate) agar hitungan ter-reset otomatis tiap bulan baru, dan historis
  // dapat ditelusuri dengan mengganti bulan.
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(String(searchParams.get('month') ?? '').trim())
  if (monthMatch) {
    const { start, end } = jakartaMonthRange(
      parseInt(monthMatch[1], 10),
      parseInt(monthMatch[2], 10)
    )
    and.push(
      statusParam === 'close'
        ? { installedDate: { gte: start, lt: end } }
        : { scheduledDate: { gte: start, lt: end } }
    )
  } else {
    const dateKey =
      scope === 'all'
        ? null
        : parseDayKey(searchParams.get('date')) ?? parseDayKey(todayJakartaKey())
    if (dateFromKey || dateToKey) {
      // Filter rentang tanggal (inklusif) menggantikan filter satu tanggal.
      and.push({
        scheduledDate: {
          ...(dateFromKey ? { gte: dateFromKey } : {}),
          ...(dateToKey ? { lte: dateToKey } : {}),
        },
      })
    } else if (dateKey) {
      and.push({ scheduledDate: dateKey })
    }
  }

  if (statusParam === 'open') {
    and.push({ status: { not: 'CLOSE' } })
  } else if (statusParam === 'close') {
    and.push({ status: 'CLOSE' })
  }

  // Batasi jumlah baris agar tampilan tetap ringan ketika data banyak.
  const limitParam = parseInt(String(searchParams.get('limit') ?? ''), 10)
  const take = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 200

  const tickets = await prisma.ticket.findMany({
    where: { AND: and },
    orderBy:
      statusParam === 'close'
        ? [{ installedDate: 'desc' }, { requestDate: 'desc' }]
        : [{ scheduledDate: 'asc' }, { requestDate: 'desc' }],
    take,
    select: {
      id: true,
      customerName: true,
      phoneNumber: true,
      package: true,
      marketingName: true,
      description: true,
      locationMap: true,
      status: true,
      hasPhoto: true,
      pengawalan: true,
      priority: true,
      dispatchedAt: true,
      dispatchedBy: { select: { name: true } },
      unassignedAt: true,
      unassignedBy: { select: { name: true } },
      unassignReason: true,
      scheduledDate: true,
      assignedTechnicianId: true,
      teknisi: true,
      odpId: true,
      portNumber: true,
      installedDate: true,
      installSn: true,
      installNote: true,
      installRedaman: true,
      installPhotos: true,
      installPhotoIds: true,
      odp: { select: { nama_odp: true, lokasi: true } },
    },
  })

  // Nomor WA marketing bersumber dari data karyawan HR (Employee.phone).
  const waMap = await getMarketingWhatsappMap()
  const data = tickets.map((t) => ({
    ...t,
    marketingName: toDisplayMarketingName(t.marketingName),
    marketingPhone: waMap.get(marketingNameKey(t.marketingName)) ?? null,
  }))

  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } })
}
