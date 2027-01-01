import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'
import { cache } from '@/lib/cache'
import { jakartaMonthRange, jakartaMonthStartOffset, jakartaNow } from '@/lib/jakarta-time'
import { normalizeMarketingName, toDisplayMarketingName } from '@/lib/marketing-users'
import {
  isAdminRole,
  isMarketingNameScopedRole,
  isMarketingServiceManager,
  isSalesSupervisor,
} from '@/lib/access'

export type TicketListRow = {
  id: number
  customerName: string
  birthDate: Date | null
  locationMap: string
  requestDate: Date
  installedDate: Date | null
  package: string
  marketingName: string
  teknisi: string | null
  description: string | null
  phoneNumber: string
  pengawalan: string | null
  kmz: string | null
  priority: string | null
  status: string
  pembayaran: string | null
  hasPhoto: boolean
  assignedTechnicianId?: number | null
  scheduledDate?: Date | null
  dispatchedAt?: Date | null
  dispatchedBy?: { name: string } | null
  unassignedAt?: Date | null
  unassignedBy?: { name: string } | null
  unassignReason?: string | null
  closedBy: { name: string; role: string } | null
}

export type TicketListCounts = {
  OPEN: number
  ON_PROGRESS: number
  CLOSE: number
}

type Args = {
  role: string
  userName: string
  position?: string | null
  userSubdivision?: string | null
  userDivision?: string | null
  division?: string | null
  month: number
  year: number
  status: string
  marketing: string
  search: string
  psb?: string | null
  page: number
  pageSize: number
}

function toCacheKey(args: Args) {
  return `tickets-list:${JSON.stringify(args)}`
}

/**
 * Scope data PSB mengikuti nama marketing akun yang login (aturan sama dengan
 * role MARKETING), sehingga data Creator Digital konsisten dengan dashboard
 * "Kinerja Marketing". Nama kosong berarti fail-closed (tidak ada data).
 */
export function buildTicketListOwnerFilter(
  role: string,
  userName?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
): Prisma.TicketWhereInput | null {
  // Manager Pemasaran & Pelayanan dan SPV Penjualan melihat semua data seperti CS.
  if (isMarketingServiceManager(role, position, division)) return null
  if (isSalesSupervisor(role, position, subdivision, division)) return null
  if (!isMarketingNameScopedRole(role)) return null
  const ownerName = normalizeMarketingName(userName)
  if (!ownerName) return { id: { lt: 0 } }
  return { marketingName: { equals: ownerName, mode: 'insensitive' } }
}

async function queryTicketsList(args: Args) {
  const {
    role,
    userName,
    position,
    userSubdivision,
    userDivision,
    division,
    month,
    year,
    status,
    marketing,
    search,
    psb,
    page,
    pageSize,
  } = args

    const { start: startDate, end: endDate } = jakartaMonthRange(year, month)

    const isSelectedCurrentMonth = (() => {
      const now = jakartaNow()
      return now.getFullYear() === year && (now.getMonth() + 1) === month
    })()
    const openStatuses = ['OPEN', 'ON_PROGRESS']

    const baseWhereOr: Prisma.TicketWhereInput[] = [
      {
        AND: [{ installedDate: { not: null } }, { installedDate: { gte: startDate, lt: endDate } }],
      },
    ]
    if (isSelectedCurrentMonth) {
      // Carry-over tiket belum terpasang dibatasi hanya dari BULAN SEBELUMNYA,
      // agar data lama (mis. dari tahun sebelumnya) tidak ikut tampil di periode berjalan.
      const carryOverStart = jakartaMonthStartOffset(year, month, 1)
      baseWhereOr.push({
        AND: [
          { installedDate: null },
          { status: { in: openStatuses } },
          { requestDate: { gte: carryOverStart, lt: endDate } },
        ],
      })
    }

    const baseWhere: Prisma.TicketWhereInput = {
      OR: baseWhereOr,
    }
    const appendAnd = (condition: Prisma.TicketWhereInput) => {
      const currentAnd = baseWhere.AND
      if (!currentAnd) {
        baseWhere.AND = [condition]
        return
      }
      baseWhere.AND = Array.isArray(currentAnd) ? [...currentAnd, condition] : [currentAnd, condition]
    }

    const ownerFilter = buildTicketListOwnerFilter(role, userName, position, userSubdivision, userDivision)
    if (ownerFilter) appendAnd(ownerFilter)

    const normalizedDivision = String(division ?? 'ALL').trim().toUpperCase()
    if (isAdminRole(role)) {
      if (normalizedDivision === 'CS_ADMIN') {
        appendAnd({
          OR: [
            { teknisi: null },
            { teknisi: '' },
          ],
        })
      } else if (normalizedDivision === 'CREATOR_DIGITAL') {
        baseWhere.id = -1
      }
    }

    // Filter khusus Ticket PSB: '1' sudah didistribusikan ke teknisi, '0' belum.
    if (psb === '1') appendAnd({ assignedTechnicianId: { not: null } })
    else if (psb === '0') appendAnd({ assignedTechnicianId: null })

    const isManager = isMarketingServiceManager(role, position, userDivision)
    const isSupervisor = isSalesSupervisor(role, position, userSubdivision, userDivision)
    if ((!isMarketingNameScopedRole(role) || isManager || isSupervisor) && marketing && marketing.trim()) {
      baseWhere.marketingName = {
        contains: marketing.trim(),
      }
    }

    if (search && search.trim()) {
      const searchTrimmed = search.trim()
      const searchInt = parseInt(searchTrimmed, 10)
      const isNum = !Number.isNaN(searchInt)

      baseWhere.OR = [
        { customerName: { contains: searchTrimmed, mode: 'insensitive' } },
        { pengawalan: { contains: searchTrimmed, mode: 'insensitive' } },
      ]

      if (isNum) baseWhere.OR.push({ id: searchInt })
    }

    const where: Prisma.TicketWhereInput = { ...baseWhere }
    const statusNormalized = status === 'PENDING' ? 'ON_PROGRESS' : status
    if (statusNormalized && statusNormalized !== 'ALL') {
      if (statusNormalized === 'ON_PROGRESS') {
        where.status = { in: ['ON_PROGRESS', 'PENDING'] }
      } else {
        where.status = statusNormalized
      }
    }

    const selectFull = {
      id: true,
      customerName: true,
      birthDate: true,
      locationMap: true,
      requestDate: true,
      installedDate: true,
      package: true,
      marketingName: true,
      teknisi: true,
      description: true,
      phoneNumber: true,
      pengawalan: true,
      kmz: true,
      priority: true,
      status: true,
      pembayaran: true,
      hasPhoto: true,
      assignedTechnicianId: true,
      scheduledDate: true,
      dispatchedAt: true,
      dispatchedBy: { select: { name: true } },
      unassignedAt: true,
      unassignedBy: { select: { name: true } },
      unassignReason: true,
      closedBy: {
        select: {
          name: true,
          role: true,
        },
      },
    } satisfies Prisma.TicketSelect

    const selectMinimal = {
      id: true,
      customerName: true,
      birthDate: true,
      locationMap: true,
      requestDate: true,
      installedDate: true,
      package: true,
      marketingName: true,
      description: true,
      phoneNumber: true,
      pengawalan: true,
      kmz: true,
      priority: true,
      status: true,
      assignedTechnicianId: true,
      scheduledDate: true,
      dispatchedAt: true,
      dispatchedBy: { select: { name: true } },
      unassignedAt: true,
      unassignedBy: { select: { name: true } },
      unassignReason: true,
      closedBy: {
        select: {
          name: true,
          role: true,
        },
      },
    } satisfies Prisma.TicketSelect

    const orderByWithStatusOrder: Prisma.TicketOrderByWithRelationInput[] = [
      { requestDate: 'desc' }
    ]
    const orderByFallback: Prisma.TicketOrderByWithRelationInput[] = [
      { requestDate: 'desc' }
    ]

    const [totalCount, groupedCountsRaw] = await Promise.all([
      prisma.ticket.count({ where }),
      prisma.ticket.groupBy({
        by: ['status'],
        _count: { status: true },
        where: baseWhere,
      }),
    ])

    const skip = (page - 1) * pageSize

    const fetchTickets = async () => {
      try {
        const rows = await prisma.ticket.findMany({
          where,
          orderBy: orderByWithStatusOrder,
          skip,
          take: pageSize,
          select: selectFull,
        })
        return rows as unknown as TicketListRow[]
      } catch {
        try {
          const rows = await prisma.ticket.findMany({
            where,
            orderBy: orderByFallback,
            skip,
            take: pageSize,
            select: selectFull,
          })
          return rows as unknown as TicketListRow[]
        } catch {
          try {
            const rows = await prisma.ticket.findMany({
              where,
              orderBy: orderByFallback,
              skip,
              take: pageSize,
              select: selectMinimal,
            })
            return rows.map((t) => ({
              ...(t as unknown as Omit<TicketListRow, 'teknisi' | 'pembayaran' | 'hasPhoto'>),
              teknisi: null,
              pembayaran: null,
              hasPhoto: false,
            })) as unknown as TicketListRow[]
          } catch {
            // Jaring pengaman terakhir: hanya kolom inti yang pasti ada (tanpa
            // relasi & tanpa kolom audit baru), agar daftar tidak pernah kosong
            // hanya karena kolom baru belum termigrasi di database.
            const selectLegacy = {
              id: true,
              customerName: true,
              birthDate: true,
              locationMap: true,
              requestDate: true,
              installedDate: true,
              package: true,
              marketingName: true,
              description: true,
              phoneNumber: true,
              pengawalan: true,
              kmz: true,
              priority: true,
              status: true,
              assignedTechnicianId: true,
              scheduledDate: true,
              dispatchedAt: true,
            } satisfies Prisma.TicketSelect
            const rows = await prisma.ticket.findMany({
              where,
              orderBy: orderByFallback,
              skip,
              take: pageSize,
              select: selectLegacy,
            })
            return rows.map((t) => ({
              ...(t as unknown as Omit<
                TicketListRow,
                'teknisi' | 'pembayaran' | 'hasPhoto' | 'closedBy'
              >),
              teknisi: null,
              pembayaran: null,
              hasPhoto: false,
              dispatchedBy: null,
              unassignedAt: null,
              unassignedBy: null,
              unassignReason: null,
              closedBy: null,
            })) as unknown as TicketListRow[]
          }
        }
      }
    }

    const tickets = await fetchTickets()

    // Ringkasan status dihitung untuk semua role (termasuk MARKETING) dengan
    // cakupan data (baseWhere) yang sama seperti daftar tiket yang ditampilkan.
    const counts: TicketListCounts = { OPEN: 0, ON_PROGRESS: 0, CLOSE: 0 }
    const grouped = groupedCountsRaw as Array<{ status: string; _count: { status: number } }>
    for (const item of grouped) {
      const s = item.status
      if (s === 'PENDING') counts.ON_PROGRESS += item._count.status
      else if (s in counts) counts[s as keyof TicketListCounts] = item._count.status
    }

    const normalizedTickets = tickets.map((t) => ({
      ...t,
      marketingName: toDisplayMarketingName(t.marketingName),
      status: t.status === 'PENDING' ? 'ON_PROGRESS' : t.status,
    }))

    return { tickets: normalizedTickets, totalCount, counts }
}

export async function getTicketsListData(args: Args) {
  const shouldUseCache = process.env.NODE_ENV !== 'production'
  if (shouldUseCache) {
    const key = toCacheKey(args)
    const cached = cache.get<Awaited<ReturnType<typeof queryTicketsList>>>(key)
    if (cached) return cached
    const value = await queryTicketsList(args)
    cache.set(key, value, 15_000)
    return value
  }

  return queryTicketsList(args)
}
