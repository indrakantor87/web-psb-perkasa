import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { isSalesSupervisor } from '@/lib/access'
import { jakartaDayKey, jakartaMonthRange, jakartaMonthStartOffset, jakartaNow, JAKARTA_OFFSET_MS } from '@/lib/jakarta-time'
import { getMarketingActivityDirectory } from '@/lib/marketing-activity-directory'
import { getMarketingNameMap, marketingNameKey, toDashboardMarketingLabel } from '@/lib/marketing-users'

export const dynamic = 'force-dynamic'

const DAY_MS = 24 * 60 * 60 * 1000
const PSB_TARGET_PER_MARKETING = 20
const OPEN_STATUSES = ['OPEN', 'ON_PROGRESS', 'PENDING']
const MONTH_LABELS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]
const MONTH_SHORT_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

type SalesTicket = {
  marketingName: string
  requestDate: Date
  installedDate: Date | null
  status: string
}

type ActivityRecord = {
  id: number
  date: Date
  marketingName: string
  activity: string
  flyer: number
  dataBase: number
  event: number
  area: { name: string } | null
}

type MarketingStatusRow = {
  name: string
  count: number
  open: number
  on_progress: number
  close: number
}

function inRange(value: Date | null, start: Date, end: Date) {
  return Boolean(value && value >= start && value < end)
}

function percentChange(current: number, previous: number) {
  if (previous === 0) return current > 0 ? 100 : 0
  return ((current - previous) / previous) * 100
}

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isSalesSupervisor(
    session.user.role,
    session.user.position,
    session.user.subdivision,
    session.user.division
  )) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const params = new URL(request.url).searchParams
  const now = jakartaNow()
  const month = Number(params.get('month') || now.getUTCMonth() + 1)
  const year = Number(params.get('year') || now.getUTCFullYear())
  const trendDaysParam = Number(params.get('trendDays'))
  const trendDays = [7, 30, 90].includes(trendDaysParam) ? trendDaysParam : 7

  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2020 || year > now.getUTCFullYear() + 1) {
    return NextResponse.json({ error: 'Periode tidak valid' }, { status: 400 })
  }

  const { start: periodStart, end: periodEnd } = jakartaMonthRange(year, month)
  const { start: yearStart } = jakartaMonthRange(year, 1)
  const { end: yearEnd } = jakartaMonthRange(year, 12)
  const isCurrentPeriod = now.getUTCFullYear() === year && now.getUTCMonth() + 1 === month
  // Carry-over dibatasi hanya dari BULAN SEBELUMNYA agar data lama (mis. tahun sebelumnya) tidak ikut terbawa.
  const carryStart = jakartaMonthStartOffset(year, month, 1)
  const carryClause = isCurrentPeriod
    ? Prisma.sql`OR ("installedDate" IS NULL AND "status" IN ('OPEN', 'ON_PROGRESS') AND "requestDate" >= ${carryStart} AND "requestDate" < ${periodEnd})`
    : Prisma.sql``
  const previousMonthDate = new Date(Date.UTC(year, month - 2, 1))
  const previousRange = jakartaMonthRange(previousMonthDate.getUTCFullYear(), previousMonthDate.getUTCMonth() + 1)
  const localToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const trendFirstDay = new Date(localToday.getTime() - (trendDays - 1) * DAY_MS)
  const trendStart = new Date(trendFirstDay.getTime() - JAKARTA_OFFSET_MS)
  const trendEnd = new Date(localToday.getTime() + DAY_MS - JAKARTA_OFFSET_MS)

  try {
    const [
      directory,
      marketingNameMap,
      currentTickets,
      previousTickets,
      currentActivities,
      trendTickets,
      trendActivities,
      yearlyPsbRows,
      yearlyTroubleRows,
    ] = await Promise.all([
      getMarketingActivityDirectory(),
      getMarketingNameMap().catch(() => new Map<string, string>()),
      prisma.ticket.findMany({
        where: {
          OR: [
            { requestDate: { gte: periodStart, lt: periodEnd } },
            { installedDate: { gte: periodStart, lt: periodEnd } },
          ],
        },
        select: { marketingName: true, requestDate: true, installedDate: true, status: true },
      }),
      prisma.ticket.findMany({
        where: {
          OR: [
            { requestDate: { gte: previousRange.start, lt: previousRange.end } },
            { installedDate: { gte: previousRange.start, lt: previousRange.end } },
          ],
        },
        select: { marketingName: true, requestDate: true, installedDate: true },
      }),
      prisma.marketingActivity.findMany({
        where: { date: { gte: periodStart, lt: periodEnd } },
        select: {
          id: true,
          date: true,
          marketingName: true,
          activity: true,
          flyer: true,
          dataBase: true,
          event: true,
          area: { select: { name: true } },
        },
        orderBy: [{ date: 'desc' }, { id: 'desc' }],
      }),
      prisma.ticket.findMany({
        where: {
          OR: [
            { requestDate: { gte: trendStart, lt: trendEnd } },
            { installedDate: { gte: trendStart, lt: trendEnd } },
          ],
        },
        select: { requestDate: true, installedDate: true },
      }),
      prisma.marketingActivity.findMany({
        where: { date: { gte: trendStart, lt: trendEnd } },
        select: { date: true, marketingName: true, flyer: true, dataBase: true, event: true },
      }),
      prisma.$queryRaw<Array<{ month: number; count: number }>>(Prisma.sql`
        SELECT
          EXTRACT(MONTH FROM ("installedDate" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta'))::int AS month,
          COUNT(*)::int AS count
        FROM "Ticket"
        WHERE "installedDate" >= ${yearStart} AND "installedDate" < ${yearEnd}
        GROUP BY 1
        ORDER BY 1
      `),
      prisma.$queryRaw<Array<{ month: number; count: number }>>(Prisma.sql`
        SELECT
          EXTRACT(MONTH FROM ("closedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta'))::int AS month,
          COUNT(*)::int AS count
        FROM "TroubleTicket"
        WHERE "closedAt" >= ${yearStart} AND "closedAt" < ${yearEnd}
        GROUP BY 1
        ORDER BY 1
      `),
    ])

    const psbByMonth = new Map(yearlyPsbRows.map((row) => [Number(row.month), Number(row.count)]))
    const troubleByMonth = new Map(yearlyTroubleRows.map((row) => [Number(row.month), Number(row.count)]))
    const yearlyPsbTrend = MONTH_SHORT_LABELS.map((label, index) => ({
      month: index + 1,
      label,
      count: psbByMonth.get(index + 1) ?? 0,
    }))
    const yearlyTroubleClosedTrend = MONTH_SHORT_LABELS.map((label, index) => ({
      month: index + 1,
      label,
      count: troubleByMonth.get(index + 1) ?? 0,
    }))

    const eligibleNameKeys = new Set(directory.marketingUsers.map((user) => marketingNameKey(user.name)))
    const [marketingStatusRows, isolationRows] = await Promise.all([
      prisma.$queryRaw<MarketingStatusRow[]>(Prisma.sql`
        SELECT
          COALESCE(NULLIF(TRIM("marketingName"), ''), 'Unknown') AS name,
          COUNT(*)::int AS count,
          SUM(CASE WHEN UPPER(TRIM("status")) = 'OPEN' THEN 1 ELSE 0 END)::int AS open,
          SUM(CASE WHEN UPPER(TRIM("status")) IN ('ON_PROGRESS', 'PENDING') THEN 1 ELSE 0 END)::int AS on_progress,
          SUM(CASE WHEN UPPER(TRIM("status")) = 'CLOSE' THEN 1 ELSE 0 END)::int AS close
        FROM "Ticket"
        WHERE (
          ("installedDate" >= ${periodStart} AND "installedDate" < ${periodEnd})
          ${carryClause}
        )
        GROUP BY COALESCE(NULLIF(TRIM("marketingName"), ''), 'Unknown')
      `),
      prisma.$queryRaw<Array<{ name: string; count: number }>>(Prisma.sql`
        SELECT COALESCE(NULLIF(TRIM("marketing"), ''), 'Unknown') AS name, COUNT(*)::int AS count
        FROM "Isolation"
        WHERE "status" = 'OPEN'
        GROUP BY COALESCE(NULLIF(TRIM("marketing"), ''), 'Unknown')
      `),
    ])

    const performanceMap = new Map<string, Omit<MarketingStatusRow, 'name'> & { name: string }>()
    for (const row of marketingStatusRows) {
      const name = toDashboardMarketingLabel(row.name, marketingNameMap)
      const key = marketingNameKey(name)
      const performance = performanceMap.get(key) ?? { name, count: 0, open: 0, on_progress: 0, close: 0 }
      performance.count += Number(row.count || 0)
      performance.open += Number(row.open || 0)
      performance.on_progress += Number(row.on_progress || 0)
      performance.close += Number(row.close || 0)
      performanceMap.set(key, performance)
    }
    const isolirByMarketing = new Map<string, number>()
    for (const row of isolationRows) {
      const name = toDashboardMarketingLabel(row.name, marketingNameMap)
      const key = marketingNameKey(name)
      isolirByMarketing.set(key, (isolirByMarketing.get(key) || 0) + Number(row.count || 0))
    }
    const marketingPerformance = Array.from(performanceMap.values())
      .map((row) => ({ ...row, isolir: isolirByMarketing.get(marketingNameKey(row.name)) || 0 }))
      .sort((a, b) => b.close - a.close || a.name.localeCompare(b.name))

    const visibleActivities = (currentActivities as ActivityRecord[]).filter((activity) =>
      eligibleNameKeys.has(marketingNameKey(activity.marketingName))
    )
    const teamMap = new Map(directory.marketingUsers.map((user) => [
      marketingNameKey(user.name),
      { id: user.id, name: user.name, requested: 0, installed: 0, converted: 0, flyer: 0, database: 0, events: 0 },
    ]))
    const teamFor = (name: string) => teamMap.get(marketingNameKey(name))

    let requested = 0
    let installed = 0
    let converted = 0
    let installationQueue = 0
    for (const ticket of currentTickets as SalesTicket[]) {
      const isRequested = inRange(ticket.requestDate, periodStart, periodEnd)
      const isInstalled = inRange(ticket.installedDate, periodStart, periodEnd)
      if (isRequested) {
        requested += 1
        if (!ticket.installedDate && OPEN_STATUSES.includes(String(ticket.status).toUpperCase())) installationQueue += 1
        const team = teamFor(ticket.marketingName)
        if (team) team.requested += 1
        if (ticket.installedDate && ticket.installedDate < periodEnd) {
          converted += 1
          if (team) team.converted += 1
        }
      }
      if (isInstalled) {
        installed += 1
        const team = teamFor(ticket.marketingName)
        if (team) team.installed += 1
      }
    }

    // Total PSB bulan berjalan: PSB terpasang periode ini + antrian OPEN/ON_PROGRESS
    // yang terbawa dari periode sebelumnya (sama dengan logika "Kinerja Marketing").
    const psbCarry = isCurrentPeriod
      ? await prisma.ticket.count({
          where: { installedDate: null, status: { in: ['OPEN', 'ON_PROGRESS'] }, requestDate: { gte: carryStart, lt: periodEnd } },
        }).catch(() => 0)
      : 0
    const psbTotal = installed + psbCarry

    const eventActivities = visibleActivities.filter((activity) => activity.event > 0)
    const events = eventActivities.reduce((sum, activity) => sum + activity.event, 0)
    let flyer = 0
    let database = 0
    for (const activity of visibleActivities) {
      flyer += activity.flyer
      database += activity.dataBase
      const team = teamFor(activity.marketingName)
      if (team) {
        team.flyer += activity.flyer
        team.database += activity.dataBase
        team.events += activity.event
      }
    }

    const previousRequested = (previousTickets as SalesTicket[]).filter((ticket) =>
      inRange(ticket.requestDate, previousRange.start, previousRange.end)
    ).length
    const previousInstalled = (previousTickets as SalesTicket[]).filter((ticket) =>
      inRange(ticket.installedDate, previousRange.start, previousRange.end)
    ).length
    const previousActivities = await prisma.marketingActivity.findMany({
      where: { date: { gte: previousRange.start, lt: previousRange.end } },
      select: { event: true, flyer: true, marketingName: true },
    })
    const previousFlyer = previousActivities.reduce(
      (sum, activity) => sum + (eligibleNameKeys.has(marketingNameKey(activity.marketingName)) ? activity.flyer : 0),
      0
    )
    const previousTeamConverted = (previousTickets as SalesTicket[]).filter((ticket) =>
      eligibleNameKeys.has(marketingNameKey(ticket.marketingName))
      && inRange(ticket.requestDate, previousRange.start, previousRange.end)
      && Boolean(ticket.installedDate && ticket.installedDate < previousRange.end)
    ).length
    const previousClosingRate = previousFlyer > 0 ? (previousTeamConverted / previousFlyer) * 100 : null
    const previousEvents = previousActivities.reduce(
      (sum, activity) => sum + (eligibleNameKeys.has(marketingNameKey(activity.marketingName)) ? activity.event : 0),
      0
    )

    const trendMap = new Map<string, {
      date: string
      label: string
      requests: number
      installed: number
      events: number
      flyer: number
      database: number
    }>()
    for (let index = 0; index < trendDays; index += 1) {
      const day = new Date(trendFirstDay.getTime() + index * DAY_MS)
      const date = day.toISOString().slice(0, 10)
      trendMap.set(date, {
        date,
        label: new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(day),
        requests: 0,
        installed: 0,
        events: 0,
        flyer: 0,
        database: 0,
      })
    }
    for (const ticket of trendTickets as SalesTicket[]) {
      if (inRange(ticket.requestDate, trendStart, trendEnd)) {
        const point = trendMap.get(jakartaDayKey(ticket.requestDate))
        if (point) point.requests += 1
      }
      if (inRange(ticket.installedDate, trendStart, trendEnd)) {
        const point = trendMap.get(jakartaDayKey(ticket.installedDate!))
        if (point) point.installed += 1
      }
    }
    for (const activity of trendActivities) {
      if (!eligibleNameKeys.has(marketingNameKey(activity.marketingName))) continue
      const point = trendMap.get(jakartaDayKey(activity.date))
      if (!point) continue
      point.events += activity.event
      point.flyer += activity.flyer
      point.database += activity.dataBase
    }

    const monthDays = new Map<string, { requests: number; installed: number; events: number }>()
    const ensureMonthDay = (date: Date) => {
      const key = jakartaDayKey(date)
      let point = monthDays.get(key)
      if (!point) {
        point = { requests: 0, installed: 0, events: 0 }
        monthDays.set(key, point)
      }
      return point
    }
    for (const ticket of currentTickets as SalesTicket[]) {
      if (inRange(ticket.requestDate, periodStart, periodEnd)) ensureMonthDay(ticket.requestDate).requests += 1
      if (inRange(ticket.installedDate, periodStart, periodEnd)) ensureMonthDay(ticket.installedDate!).installed += 1
    }
    for (const activity of visibleActivities) {
      ensureMonthDay(activity.date).events += activity.event
    }
    const monthSpark = Array.from({ length: new Date(Date.UTC(year, month, 0)).getUTCDate() }, (_, index) => {
      const key = `${year}-${String(month).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`
      return { date: key, ...(monthDays.get(key) ?? { requests: 0, installed: 0, events: 0 }) }
    })

    const team = Array.from(teamMap.values())
      .map((row) => ({
        ...row,
        target: PSB_TARGET_PER_MARKETING,
        achievement: (row.requested / PSB_TARGET_PER_MARKETING) * 100,
        conversion: row.requested > 0 ? (row.converted / row.requested) * 100 : 0,
      }))
      .sort((a, b) => b.requested - a.requested || b.installed - a.installed || a.name.localeCompare(b.name))
    const targetTotal = team.length * PSB_TARGET_PER_MARKETING
    const teamRequested = team.reduce((sum, row) => sum + row.requested, 0)
    const teamConverted = team.reduce((sum, row) => sum + row.converted, 0)
    const closingRate = flyer > 0 ? (teamConverted / flyer) * 100 : 0

    const formatPeriod = `${MONTH_LABELS[month - 1]} ${year}`
    return NextResponse.json({
      period: { month, year, label: formatPeriod },
      generatedAt: new Date().toISOString(),
      kpis: {
        requested,
        installed,
        psbTotal,
        events,
        flyer,
        database,
        installationQueue,
        converted,
        conversion: requested > 0 ? (converted / requested) * 100 : 0,
        targetPerMarketing: PSB_TARGET_PER_MARKETING,
        targetTotal,
        targetAchievement: targetTotal > 0 ? (teamRequested / targetTotal) * 100 : 0,
        closingRate,
        changes: {
          requested: percentChange(requested, previousRequested),
          installed: percentChange(installed, previousInstalled),
          events: percentChange(events, previousEvents),
          closingRatePoints: previousClosingRate === null ? null : closingRate - previousClosingRate,
        },
      },
      trend: Array.from(trendMap.values()),
      monthSpark,
      yearlyPsbTrend,
      yearlyPsbTotal: yearlyPsbTrend.reduce((sum, row) => sum + row.count, 0),
      yearlyTroubleClosedTrend,
      yearlyTroubleClosedTotal: yearlyTroubleClosedTrend.reduce((sum, row) => sum + row.count, 0),
      team,
      marketingPerformance,
      eventActivities: eventActivities.slice(0, 4).map((activity) => ({
        id: activity.id,
        date: activity.date,
        name: activity.marketingName,
        title: activity.activity,
        area: activity.area?.name ?? '',
        count: activity.event,
      })),
      recentActivities: (currentActivities as ActivityRecord[])
        .filter((activity) => eligibleNameKeys.has(marketingNameKey(activity.marketingName)))
        .slice(0, 6)
        .map((activity) => ({
          id: activity.id,
          date: activity.date,
          name: activity.marketingName,
          title: activity.activity,
          area: activity.area?.name ?? '',
          flyer: activity.flyer,
          database: activity.dataBase,
          events: activity.event,
        })),
    })
  } catch (error) {
    console.error('Failed to build sales supervisor dashboard:', error)
    return NextResponse.json({ error: 'Dashboard SPV Penjualan gagal dimuat' }, { status: 500 })
  }
}
