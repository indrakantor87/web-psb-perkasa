import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { jakartaMonthRange, jakartaMonthStartOffset, jakartaNow } from '@/lib/jakarta-time'
import { getSession } from '@/lib/auth'
import { ensureMenuAccess } from '@/lib/access-server'

export async function GET(request: Request) {
  const session = await getSession()
  const denied = ensureMenuAccess(session, 'dashboard')
  if (denied) return denied

  const { searchParams } = new URL(request.url)
  const month = searchParams.get('month')
  const year = searchParams.get('year')

  // Default to current month if not specified? 
  // The requirement says "tiap tanggal 1 di bulan baru data menjadi 0".
  // So default view is current month.
  
  const now = jakartaNow()
  const currentMonth = month ? parseInt(month) : now.getMonth() + 1
  const currentYear = year ? parseInt(year) : now.getFullYear()

  // Construct date range for the selected month
  // Note: month is 1-indexed in our params, but 0-indexed in Date constructor
  const { start: startDate, end: endDate } = jakartaMonthRange(currentYear, currentMonth)

  try {
    const isSelectedCurrentMonth = (now.getFullYear() === currentYear && (now.getMonth() + 1) === currentMonth)
    const openStatuses = ['OPEN', 'ON_PROGRESS']

    const whereOr: Prisma.TicketWhereInput[] = [
      { AND: [{ installedDate: { not: null } }, { installedDate: { gte: startDate, lt: endDate } }] },
    ]
    if (isSelectedCurrentMonth) {
      // Carry-over tiket belum terpasang dibatasi hanya dari BULAN SEBELUMNYA,
      // agar data lama (mis. dari tahun sebelumnya) tidak ikut dihitung di periode berjalan.
      const carryOverStart = jakartaMonthStartOffset(currentYear, currentMonth, 1)
      whereOr.push({
        AND: [
          { installedDate: null },
          { status: { in: openStatuses } },
          { requestDate: { gte: carryOverStart, lt: endDate } },
        ],
      })
    }
    const where: Prisma.TicketWhereInput = { OR: whereOr }

    // Fetch tickets for manual aggregation (workaround for Prisma groupBy issues on Vercel)
    const tickets = await prisma.ticket.findMany({
      where,
      select: {
        package: true,
        marketingName: true
      }
    })

    // 1. Group by Package
    const packageCounts: Record<string, number> = {}
    tickets.forEach((t) => {
      const pkg = t.package || 'Unknown'
      packageCounts[pkg] = (packageCounts[pkg] || 0) + 1
    })

    // 2. Group by Marketing
    const marketingMap = new Map<string, { name: string, count: number }>()
    
    tickets.forEach((t) => {
      const rawName = t.marketingName || 'Unknown'
      const name = rawName.trim()
      const key = name.toLowerCase()
      
      const current = marketingMap.get(key) || { name, count: 0 }
      current.count += 1
      marketingMap.set(key, current)
    })

    // Format for frontend
    const packageData = Object.entries(packageCounts).map(([name, count]) => ({
      name,
      count
    }))

    const marketingData = Array.from(marketingMap.values())
      .sort((a, b) => b.count - a.count)

    return NextResponse.json({
      packageData,
      marketingData,
      period: {
        month: currentMonth,
        year: currentYear
      }
    }, {
      headers: {
        // Data dashboard bersifat internal; jangan di-cache publik/CDN.
        'Cache-Control': 'private, no-store'
      }
    })

  } catch (error) {
    console.error(error)
    return NextResponse.json({ error: 'Failed to fetch dashboard data' }, { status: 500 })
  }
}
