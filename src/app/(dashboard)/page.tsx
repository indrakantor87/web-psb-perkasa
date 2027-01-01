import { DashboardView } from '@/components/DashboardView'
import { InventoryDashboard } from '@/components/InventoryDashboard'
import { MarketingServiceManagerDashboard } from '@/components/MarketingServiceManagerDashboard'
import { SalesSupervisorDashboard } from '@/components/SalesSupervisorDashboard'
import { MobileHome } from '@/components/MobileHome'
import { NocDashboard } from '@/components/NocDashboard'
import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { Prisma as PrismaSql } from '@prisma/client'
import { ensureDbOptimizations, ensureUserDivisionColumn } from '@/lib/db-init'
import { cache } from '@/lib/cache'
import { jakartaMonthRange, jakartaMonthStartOffset, jakartaNow, JAKARTA_OFFSET_MS } from '@/lib/jakarta-time'
import { ensureOdpTable } from '@/lib/odp-init'
import { ensureIsolationColumnsOnce } from '@/lib/isolation-schema'
import { ensureCsDailyReportTableOnce } from '@/lib/cs-daily-report-schema'
import { getMarketingNameMap, marketingNameKey, normalizeMarketingName, toDashboardMarketingLabel } from '@/lib/marketing-users'
import { rankActiveMarketingCustomers } from '@/lib/marketing-dashboard'
import {
  canAccessMenu,
  getDivisionFromRole,
  isAdminRole,
  isMarketingServiceManager,
  isSalesSupervisor,
  normalizeRole,
} from '@/lib/access'
import { getAllDailyActivityDivisions, getDailyActivitySubdivisions, normalizeDailyActivitySubdivision } from '@/lib/daily-activity-org'
import type { CsStats } from '@/components/CsDashboard'

export const dynamic = 'force-dynamic'

type DivisionSummary = {
  code: 'PENJUALAN' | 'CS_ADMIN' | 'NOC_TROUBLESHOOTS' | 'CREATOR_DIGITAL'
  label: string
  description: string
  members: number
  primaryValue: number
  primaryLabel: string
  secondaryValue: number
  secondaryLabel: string
  extraStats?: Array<{ label: string; value: number; tone?: 'danger' | 'info' | 'success' }>
  note?: string
}

type DivisionFilter = DivisionSummary['code'] | 'ALL'

type DashboardKpiCard = {
  label: string
  value: string | number
  hint: string
}

type HrDepartmentCount = { department: string; count: number }

type HrDashboardStats = {
  activeEmployees: number
  withFingerprint: number
  presentToday: number
  absentToday: number
  departmentBreakdown: HrDepartmentCount[]
}

type GaDailyActivityStats = {
  total: number
  done: number
  planned: number
  pending: number
  cancel: number
  pendingApproval: number
  byDivision: Array<{ division: string; total: number; done: number }>
  board?: {
    date: string
    doneCount: number
    kurangCount: number
    belumCount: number
    divisions: Array<{
      division: string
      totalSubdivisions: number
      filledSubdivisions: number
      fillStatus: 'done' | 'kurang' | 'belum'
      activities: Array<{ title: string; executionStatus: string }>
      subdivisionGroups: Array<{
        subdivision: string
        activities: Array<{ title: string; executionStatus: string }>
      }>
    }>
  }
  ranking?: Array<{
    rank: number
    division: string
    total: number
    done: number
    percent: number
  }>
}

type DashboardPayload = {
  packageData: { name: string; count: number }[]
  marketingDataWithIsolir: { name: string; count: number; open: number; on_progress: number; close: number; isolir?: number }[]
  monthlyData: { name: string; count: number }[]
  yearTopPackages: { name: string; count: number }[]
  yearMarketingMonthly: {
    months: string[]
    rows: Array<{ name: string; total: number; byMonth: number[] }>
  }
  statusCounts: { total: number; open: number; close: number; on_progress: number }
  isolationCount: number
  marketingActivityTotal: number
  odpTotal: number
  ticketingMonthRecap: Array<{ type: string; total: number; open: number; close: number }>
  troubleTicketClosedMonthly: { months: string[]; counts: number[] }
  troubleTicketProblemMonthly: {
    months: string[]
    rows: Array<{ problemCategory: string; total: number; byMonth: number[] }>
  }
  divisionSummary: DivisionSummary[]
  focusedDivisionKpis: DashboardKpiCard[]
  hrStats?: HrDashboardStats
  gaDailyActivityStats?: GaDailyActivityStats
  csStats?: CsStats
}

function aggregateMarketingRows<T extends { name: string }>(
  rows: T[],
  nameMap: Map<string, string>
) {
  const aggregated = new Map<string, T>()
  for (const row of rows) {
    const label = toDashboardMarketingLabel(row.name, nameMap)
    const existing = aggregated.get(label)
    if (existing) {
      for (const [key, value] of Object.entries(row)) {
        if (key === 'name') continue
        if (typeof value === 'number') {
          ;(existing as Record<string, unknown>)[key] = Number((existing as Record<string, unknown>)[key] || 0) + value
        }
      }
      continue
    }
    aggregated.set(label, { ...row, name: label })
  }

  return Array.from(aggregated.values())
}

function createEmptyDashboardPayload(): DashboardPayload {
  return {
    packageData: [],
    marketingDataWithIsolir: [],
    monthlyData: [],
    yearTopPackages: [],
    yearMarketingMonthly: { months: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'], rows: [] },
    statusCounts: { total: 0, open: 0, close: 0, on_progress: 0 },
    isolationCount: 0,
    marketingActivityTotal: 0,
    odpTotal: 0,
    ticketingMonthRecap: [],
    troubleTicketClosedMonthly: {
      months: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
      counts: Array.from({ length: 12 }, () => 0),
    },
    troubleTicketProblemMonthly: { months: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'], rows: [] },
    focusedDivisionKpis: [],
    hrStats: undefined,
    gaDailyActivityStats: undefined,
    csStats: undefined,
    divisionSummary: [
      {
        code: 'PENJUALAN',
        label: 'Penjualan',
        description: 'Fokus pada performa PSB dan aktivitas marketing',
        members: 0,
        primaryValue: 0,
        primaryLabel: 'PSB periode ini',
        secondaryValue: 0,
        secondaryLabel: 'Aktivitas marketing',
      },
      {
        code: 'CS_ADMIN',
        label: 'CS',
        description: 'Ringkasan status tiket PSB pada periode aktif',
        members: 0,
        primaryValue: 0,
        primaryLabel: 'Open',
        secondaryValue: 0,
        secondaryLabel: 'On Progress',
        extraStats: [
          { label: 'Open', value: 0, tone: 'danger' },
          { label: 'On Progress', value: 0, tone: 'info' },
          { label: 'Close', value: 0, tone: 'success' },
        ],
      },
      {
        code: 'NOC_TROUBLESHOOTS',
        label: 'NOC',
        description: 'Fokus pada penanganan dan penyelesaian gangguan',
        members: 0,
        primaryValue: 0,
        primaryLabel: 'Ticket close',
        secondaryValue: 0,
        secondaryLabel: 'Ticket open',
        extraStats: [
          { label: 'Trouble Open', value: 0, tone: 'danger' },
          { label: 'Preventive Open', value: 0, tone: 'info' },
          { label: 'Close', value: 0, tone: 'success' },
        ],
      },
      {
        code: 'CREATOR_DIGITAL',
        label: 'Creator Digital',
        description: 'Konten, campaign, leads, dan analytics untuk pengembangan digital',
        members: 0,
        primaryValue: 0,
        primaryLabel: 'Digital leads',
        secondaryValue: 0,
        secondaryLabel: 'Konten tercatat',
      },
    ],
  }
}

function formatDecimal(value: number, digits = 1) {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(value)
}

function formatPercent(value: number) {
  return `${formatDecimal(value, 1)}%`
}

// Status PSB bulan berjalan (zona Jakarta) untuk Ringkasan pada dashboard mobile.
// Sama dengan logika "Kinerja Marketing": PSB terpasang bulan ini (installedDate)
// ditambah antrian OPEN/ON_PROGRESS yang terbawa dari periode sebelumnya.
async function getJakartaMonthStatusCounts() {
  try {
    const now = jakartaNow()
    const { start, end } = jakartaMonthRange(now.getFullYear(), now.getMonth() + 1)
    // Carry-over dibatasi hanya dari BULAN SEBELUMNYA agar data lama (mis. tahun sebelumnya) tidak ikut dihitung.
    const carryStart = jakartaMonthStartOffset(now.getFullYear(), now.getMonth() + 1, 1)
    const rows = await prisma.ticket.groupBy({
      by: ['status'],
      where: {
        OR: [
          { installedDate: { gte: start, lt: end } },
          { installedDate: null, status: { in: ['OPEN', 'ON_PROGRESS'] }, requestDate: { gte: carryStart, lt: end } },
        ],
      },
      _count: { _all: true },
    })
    const countFor = (statuses: string[]) =>
      rows
        .filter((row) => statuses.includes(String(row.status).toUpperCase()))
        .reduce((acc, row) => acc + (row._count?._all ?? 0), 0)
    return {
      total: rows.reduce((acc, row) => acc + (row._count?._all ?? 0), 0),
      open: countFor(['OPEN']),
      close: countFor(['CLOSE']),
      on_progress: countFor(['ON_PROGRESS', 'PENDING']),
    }
  } catch {
    return { total: 0, open: 0, close: 0, on_progress: 0 }
  }
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const session = await getSession()
  if (!session) redirect('/login')
  const isSalesSupervisorUser = isSalesSupervisor(
    session.user.role,
    session.user.position,
    session.user.subdivision,
    session.user.division
  )
  if (
    normalizeRole(session.user.role) === 'NOC' &&
    !isMarketingServiceManager(session.user.role, session.user.position, session.user.division)
  ) {
    return (
      <>
        {/* Portrait (HP ≤639px) pakai tampilan mobile; landscape/desktop tampilkan dashboard penuh. */}
        <div className="mp-only-mobile-portrait">
          <MobileHome
            userName={session.user.name}
            userRole={session.user.role}
            position={session.user.position}
            subdivision={session.user.subdivision}
            statusCounts={{ total: 0, open: 0, close: 0, on_progress: 0 }}
            showPsbSummaryOverride={false}
          />
        </div>
        <div className="mp-hide-mobile-portrait">
          <NocDashboard />
        </div>
      </>
    )
  }
  if (isMarketingServiceManager(session.user.role, session.user.position, session.user.division)) {
    const statusCounts = await getJakartaMonthStatusCounts()
    return (
      <>
        {/* Portrait (HP ≤639px) pakai tampilan mobile; landscape/desktop tampilkan dashboard penuh. */}
        <div className="mp-only-mobile-portrait">
          <MobileHome
            userName={session.user.name}
            userRole={session.user.role}
            position={session.user.position}
            subdivision={session.user.subdivision}
            division={session.user.division}
            statusCounts={statusCounts}
          />
        </div>
        <div className="mp-hide-mobile-portrait">
          <MarketingServiceManagerDashboard
            userRole={session.user.role}
            userPosition={session.user.position}
            userSubdivision={session.user.subdivision}
            userDivision={session.user.division}
          />
        </div>
      </>
    )
  }
  if (isSalesSupervisorUser) {
    const statusCounts = await getJakartaMonthStatusCounts()
    return (
      <>
        {/* Portrait (HP ≤639px) pakai tampilan mobile; landscape/desktop tampilkan dashboard penuh. */}
        <div className="mp-only-mobile-portrait">
          <MobileHome
            userName={session.user.name}
            userRole={session.user.role}
            position={session.user.position}
            subdivision={session.user.subdivision}
            division={session.user.division}
            statusCounts={statusCounts}
          />
        </div>
        <div className="mp-hide-mobile-portrait">
          <SalesSupervisorDashboard />
        </div>
      </>
    )
  }
  await ensureDbOptimizations()

  const resolvedSearchParams = await searchParams
  const monthParam = resolvedSearchParams.month
  const yearParam = resolvedSearchParams.year
  const divisionParam = resolvedSearchParams.division
  const roleDivision = getDivisionFromRole(session.user.role) as DivisionFilter

  const now = jakartaNow()
  const currentMonth = typeof monthParam === 'string' ? parseInt(monthParam) : now.getMonth() + 1
  const currentYear = typeof yearParam === 'string' ? parseInt(yearParam) : now.getFullYear()
  const selectedDivision: DivisionFilter =
    isAdminRole(session.user.role)
      ? typeof divisionParam === 'string' &&
        ['PENJUALAN', 'CS_ADMIN', 'NOC_TROUBLESHOOTS', 'CREATOR_DIGITAL'].includes(divisionParam)
        ? (divisionParam as DivisionSummary['code'])
        : 'ALL'
      : roleDivision

  const cacheKey = `dashboard:${JSON.stringify({
    role: session.user.role,
    name: session.user.name,
    position: session.user.position,
    subdivision: session.user.subdivision,
    userDivision: session.user.division,
    isSalesSupervisor: isSalesSupervisorUser,
    month: currentMonth,
    year: currentYear,
    division: selectedDivision,
  })}`
  const hasInventoryAccess = canAccessMenu(
    session.user.role,
    'inventory',
    session.user.position,
    session.user.subdivision,
    session.user.division
  )
  const renderDashboard = (payload: DashboardPayload, localNotice?: string) => (
    <div className="space-y-4">
      {localNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          {localNotice}
        </div>
      )}
      {hasInventoryAccess ? (
        <>
          {/* Portrait (HP ≤639px) pakai tampilan mobile; landscape/desktop tampilkan dashboard penuh. */}
          <div className="mp-only-mobile-portrait">
            <MobileHome
              userName={session.user.name}
              userRole={session.user.role}
              position={session.user.position}
              subdivision={session.user.subdivision}
              division={session.user.division}
              statusCounts={{ total: 0, open: 0, close: 0, on_progress: 0 }}
              showPsbSummaryOverride={false}
            />
          </div>
          <div className="mp-hide-mobile-portrait">
            <InventoryDashboard />
          </div>
        </>
      ) : (
        <DashboardView
          packageData={payload.packageData}
          marketingData={payload.marketingDataWithIsolir}
          monthlyData={payload.monthlyData}
          yearTopPackages={payload.yearTopPackages}
          yearMarketingMonthly={payload.yearMarketingMonthly}
          statusCounts={payload.statusCounts}
          ticketingMonthRecap={payload.ticketingMonthRecap}
          troubleTicketClosedMonthly={payload.troubleTicketClosedMonthly}
          troubleTicketProblemMonthly={payload.troubleTicketProblemMonthly}
          initialPeriod={{ month: currentMonth, year: currentYear }}
          userRole={session.user.role}
          userName={session.user.name}
          userPosition={session.user.position}
          userSubdivision={session.user.subdivision}
          userDivision={session.user.division}
          divisionSummary={payload.divisionSummary}
          focusedDivisionKpis={payload.focusedDivisionKpis}
          selectedDivision={selectedDivision}
          hrStats={payload.hrStats}
          gaDailyActivityStats={payload.gaDailyActivityStats}
          csStats={payload.csStats}
        />
      )}
    </div>
  )

  const cached = cache.get<DashboardPayload>(cacheKey)
  if (cached) {
    return renderDashboard(cached)
  }

  try {
    await ensureUserDivisionColumn().catch(() => {})
    await ensureIsolationColumnsOnce().catch(() => {})
    const { start: startDate, end: endDate } = jakartaMonthRange(currentYear, currentMonth)
    const isSelectedCurrentMonth = (() => {
      const n = jakartaNow()
      return n.getFullYear() === currentYear && (n.getMonth() + 1) === currentMonth
    })()
    const openStatuses = ['OPEN', 'ON_PROGRESS']

    const marketingRole = normalizeRole(session.user.role) === 'MARKETING' && !isSalesSupervisorUser
    const creatorRole = session.user.role === 'CREATOR_DIGITAL'
    const creatorOwnerId = creatorRole ? session.user.id : -1
    const marketingName = session.user.name || ''
    const marketingNameFilter = normalizeMarketingName(marketingName)
    const marketingNameMap = await getMarketingNameMap()

    const statusVals = PrismaSql.join(openStatuses.map((s) => PrismaSql.sql`${s}`))
    // Data PSB untuk MARKETING & CREATOR_DIGITAL discope dengan nama marketing
    // (sama seperti "Kinerja Marketing"), bukan id akun pembuat.
    const marketingClause = marketingRole || creatorRole
      ? PrismaSql.sql`AND LOWER(TRIM("marketingName")) = ${marketingNameFilter.toLowerCase()}`
      : PrismaSql.sql``
    const creatorClause = creatorRole
      ? PrismaSql.sql`AND "createdById" = ${creatorOwnerId}`
      : PrismaSql.sql``
    const creatorAnalyticsClause = creatorRole
      ? PrismaSql.sql`AND ("contentId" IN (SELECT "id" FROM "ContentCalendar" WHERE "creatorId" = ${creatorOwnerId}) OR "campaignId" IN (SELECT "id" FROM "Campaign" WHERE "createdById" = ${creatorOwnerId}))`
      : PrismaSql.sql``
    // Carry-over dibatasi hanya dari BULAN SEBELUMNYA agar data lama (mis. tahun sebelumnya) tidak ikut dihitung.
    const carryStart = jakartaMonthStartOffset(currentYear, currentMonth, 1)
    const carryClause = isSelectedCurrentMonth
      ? PrismaSql.sql`OR ("installedDate" IS NULL AND "status" IN (${statusVals}) AND "requestDate" >= ${carryStart} AND "requestDate" < ${endDate})`
      : PrismaSql.sql``
    // Tiket Trouble OPEN (belum ditutup) dibawa dari BULAN SEBELUMNYA ke bulan berjalan.
    const troubleCarryClause = isSelectedCurrentMonth
      ? PrismaSql.sql`OR ("closedAt" IS NULL AND COALESCE(UPPER(TRIM("status")), '') NOT IN ('CLOSE','CLOSED') AND "openedAt" >= ${carryStart} AND "openedAt" < ${endDate})`
      : PrismaSql.sql``

    const [statusRows, packageRows, marketingRows] = await Promise.all([
    prisma.$queryRaw<Array<{ status: string; count: number }>>(PrismaSql.sql`
      SELECT "status" AS status, COUNT(*)::int AS count
      FROM "Ticket"
      WHERE (
        ("installedDate" IS NOT NULL AND "installedDate" >= ${startDate} AND "installedDate" < ${endDate})
        ${carryClause}
      )
      ${marketingClause}
      ${creatorClause}
      GROUP BY "status"
    `),
    prisma.$queryRaw<Array<{ name: string; count: number }>>(PrismaSql.sql`
      WITH src AS (
        SELECT CASE
          WHEN UPPER("package") LIKE '%HOME LITE%' THEN 'HOME LITE'
          WHEN UPPER("package") LIKE '%HOME BASIC%' THEN 'HOME BASIC'
          WHEN UPPER("package") LIKE '%HOME STREAM%' THEN 'HOME STREAM'
          WHEN UPPER("package") LIKE '%HOME ENTERTAIN%' THEN 'HOME ENTERTAIN'
          WHEN UPPER("package") LIKE '%HOME SMALL%' THEN 'HOME SMALL'
          WHEN UPPER("package") LIKE '%HOME ADVAN%' THEN 'HOME ADVAN'
          ELSE COALESCE("package",'Unknown')
        END AS name
        FROM "Ticket"
        WHERE (
          ("installedDate" IS NOT NULL AND "installedDate" >= ${startDate} AND "installedDate" < ${endDate})
          ${carryClause}
        )
        ${marketingClause}
        ${creatorClause}
      )
      SELECT name, COUNT(*)::int AS count
      FROM src
      GROUP BY name
      ORDER BY COUNT(*) DESC
    `),
    prisma.$queryRaw<Array<{ name: string; count: number; open: number; on_progress: number; close: number }>>(PrismaSql.sql`
      SELECT
        COALESCE(NULLIF(TRIM("marketingName"), ''), 'Unknown') AS name,
        COUNT(*)::int AS count,
        SUM(CASE WHEN "status" = 'OPEN' THEN 1 ELSE 0 END)::int AS open,
        SUM(CASE WHEN "status" IN ('ON_PROGRESS','PENDING') THEN 1 ELSE 0 END)::int AS on_progress,
        SUM(CASE WHEN "status" = 'CLOSE' THEN 1 ELSE 0 END)::int AS close
      FROM "Ticket"
      WHERE (
        ("installedDate" IS NOT NULL AND "installedDate" >= ${startDate} AND "installedDate" < ${endDate})
        ${carryClause}
      )
      ${marketingClause}
      ${creatorClause}
      GROUP BY COALESCE(NULLIF(TRIM("marketingName"), ''), 'Unknown')
      ORDER BY SUM(CASE WHEN "status" = 'CLOSE' THEN 1 ELSE 0 END) DESC
    `),
  ])

    const packageOrder = ['HOME LITE', 'HOME BASIC', 'HOME STREAM', 'HOME ENTERTAIN', 'HOME SMALL', 'HOME ADVAN']
    const packageData = packageRows
    .map((r) => ({ name: r.name || 'Unknown', count: Number(r.count || 0) }))
    .sort((a, b) => {
      const indexA = packageOrder.indexOf(a.name)
      const indexB = packageOrder.indexOf(b.name)
      if (indexA !== -1 && indexB !== -1) return indexA - indexB
      if (indexA !== -1) return -1
      if (indexB !== -1) return 1
      return a.name.localeCompare(b.name)
    })

    const marketingData = aggregateMarketingRows(
      marketingRows.map((r) => ({
        name: String(r.name || ''),
        count: Number(r.count || 0),
        open: Number(r.open || 0),
        on_progress: Number(r.on_progress || 0),
        close: Number(r.close || 0),
      })),
      marketingNameMap
    ).sort((a, b) => b.close - a.close || b.count - a.count || a.name.localeCompare(b.name))

  // 2b. Monthly recap untuk tahun terpilih (Jan..Dec) – hanya berdasarkan installedDate (pemasangan selesai)
    const yearStart = new Date(Date.UTC(currentYear, 0, 1) - JAKARTA_OFFSET_MS)
    const yearEnd = new Date(Date.UTC(currentYear + 1, 0, 1) - JAKARTA_OFFSET_MS)
  // Gunakan date_trunc di Postgres pada installedDate saja agar selaras dengan List PSB
    const monthlyRows = await prisma.$queryRaw<Array<{ month: number; count: number }>>`
    SELECT
      EXTRACT(MONTH FROM date_trunc('month', "installedDate"))::int AS month,
      COUNT(*)::int AS count
    FROM "Ticket"
    WHERE "installedDate" IS NOT NULL
      AND "installedDate" >= ${yearStart}
      AND "installedDate" < ${yearEnd}
    GROUP BY 1
    ORDER BY 1
  `
    const monthlyBuckets: number[] = Array.from({ length: 12 }, () => 0)
    for (const row of monthlyRows) {
      const idx = Math.max(1, Math.min(12, row.month)) - 1
      monthlyBuckets[idx] = row.count || 0
    }
    const monthLabels = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des']
    const monthlyData = monthLabels.map((label, idx) => ({
      name: label,
      count: monthlyBuckets[idx] || 0
    }))

  // 2c. Top packages of the year (untuk kebijakan)
    const yearTopPackagesRows = await prisma.$queryRaw<Array<{ name: string; count: number }>>`
    WITH src AS (
      SELECT CASE
        WHEN UPPER("package") LIKE '%HOME LITE%' THEN 'HOME LITE'
        WHEN UPPER("package") LIKE '%HOME BASIC%' THEN 'HOME BASIC'
        WHEN UPPER("package") LIKE '%HOME STREAM%' THEN 'HOME STREAM'
        WHEN UPPER("package") LIKE '%HOME ENTERTAIN%' THEN 'HOME ENTERTAIN'
        WHEN UPPER("package") LIKE '%HOME SMALL%' THEN 'HOME SMALL'
        WHEN UPPER("package") LIKE '%HOME ADVAN%' THEN 'HOME ADVAN'
        ELSE COALESCE("package",'Unknown')
      END AS name
      FROM "Ticket"
      WHERE "installedDate" >= ${yearStart}
        AND "installedDate" < ${yearEnd}
    )
    SELECT name, COUNT(*)::int AS count
    FROM src
    GROUP BY name
    ORDER BY COUNT(*) DESC
    LIMIT 5
  `
    const yearTopPackages = yearTopPackagesRows.map(r => ({ name: r.name || 'Unknown', count: Number(r.count || 0) }))

    const yearMarketingMonthlyRows = await prisma
    .$queryRaw<Array<{ month: number; name: string; count: number }>>(PrismaSql.sql`
      SELECT
        EXTRACT(MONTH FROM ("installedDate" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta'))::int AS month,
        COALESCE(NULLIF(TRIM("marketingName"), ''), 'Unknown') AS name,
        COUNT(*)::int AS count
      FROM "Ticket"
      WHERE "installedDate" >= ${yearStart}
        AND "installedDate" < ${yearEnd}
        ${marketingClause}
      GROUP BY 1, 2
      ORDER BY 2, 1
    `)
    .catch(() => [])

    const yearMarketingMonthly = (() => {
    const months = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des']
    const byName = new Map<string, { total: number; byMonth: number[] }>()
    for (const row of yearMarketingMonthlyRows) {
      const month = Math.max(1, Math.min(12, Number(row.month || 0)))
      const idx = month - 1
      const name = toDashboardMarketingLabel(row.name, marketingNameMap)
      const count = Number(row.count || 0)
      const existing = byName.get(name) ?? { total: 0, byMonth: Array.from({ length: 12 }, () => 0) }
      existing.byMonth[idx] = (existing.byMonth[idx] || 0) + count
      existing.total += count
      byName.set(name, existing)
    }

    const rows = rankActiveMarketingCustomers(
      Array.from(byName.entries()).map(([name, value]) => ({
        name,
        total: value.total,
        byMonth: value.byMonth,
      })),
      marketingData.map((row) => row.name)
    )

    return { months, rows }
  })()

    const onProgressCount = (statusRows.find((r) => r.status === 'ON_PROGRESS')?.count || 0) + (statusRows.find((r) => r.status === 'PENDING')?.count || 0)
    const statusCounts = {
    total: statusRows.reduce((acc, r) => acc + Number(r.count || 0), 0),
    open: statusRows.find((r) => r.status === 'OPEN')?.count || 0,
    close: statusRows.find((r) => r.status === 'CLOSE')?.count || 0,
    on_progress: onProgressCount,
  }

    const isoRoleClause = marketingRole || creatorRole
      ? marketingNameFilter
        ? PrismaSql.sql`AND LOWER(TRIM("marketing")) = ${marketingNameFilter.toLowerCase()}`
        : PrismaSql.sql`AND 1 = 0`
      : PrismaSql.sql``
    const isoRows = await prisma.$queryRaw<Array<{ name: string; count: number }>>(PrismaSql.sql`
    SELECT COALESCE(NULLIF(TRIM("marketing"), ''), 'Unknown') AS name, COUNT(*)::int AS count
    FROM "Isolation"
    WHERE "status" = 'OPEN'
    ${isoRoleClause}
    GROUP BY COALESCE(NULLIF(TRIM("marketing"), ''), 'Unknown')
  `)
    const isolirByMarketing = new Map<string, number>()
    for (const row of isoRows) {
      const label = toDashboardMarketingLabel(row.name, marketingNameMap)
      const key = marketingNameKey(label)
      isolirByMarketing.set(key, (isolirByMarketing.get(key) || 0) + Number(row.count || 0))
    }
    const isolationCount = isoRows.reduce((acc, r) => acc + Number(r.count || 0), 0)

    const [marketingActivityTotal, odpTotal, creatorContentCount, creatorLeadCount, dismantleOpenCount] = await Promise.all([
    prisma.marketingActivity.count({
      where: {
        ...(marketingRole
          ? {
              marketingName: {
                equals: marketingNameFilter,
                mode: 'insensitive' as const,
              },
            }
          : {}),
        date: { gte: startDate, lt: endDate },
      },
    }).catch(() => 0),
    (async () => {
      try {
        await ensureOdpTable()
        const rows = await prisma.$queryRaw<Array<{ count: number }>>(PrismaSql.sql`
          SELECT COUNT(*)::int AS count
          FROM psb_odp
          WHERE is_active = TRUE
        `)
        return Number(rows[0]?.count || 0)
      } catch {
        return 0
      }
    })(),
    creatorRole
      ? prisma.contentCalendar.count({ where: { creatorId: creatorOwnerId } }).catch(() => 0)
      : prisma.contentCalendar.count().catch(() => 0),
    creatorRole
      ? prisma.digitalLead.count({ where: { createdById: creatorOwnerId } }).catch(() => 0)
      : prisma.digitalLead.count().catch(() => 0),
    (async () => {
      try {
        await ensureIsolationColumnsOnce()
        const rows = await prisma.$queryRaw<Array<{ count: number }>>(PrismaSql.sql`
          SELECT COUNT(*)::int AS count
          FROM "Isolation"
          WHERE "status" = 'OPEN'
            AND COALESCE(TRIM("ticketDismantle"), '') <> ''
            ${isoRoleClause}
        `)
        return Number(rows[0]?.count || 0)
      } catch {
        return 0
      }
    })(),
  ])

    const ticketingMonthRecap = await prisma
    .$queryRaw<Array<{ type: string; total: number; open: number; close: number }>>(PrismaSql.sql`
      SELECT
        COALESCE(NULLIF(TRIM(UPPER("type")), ''), 'UNKNOWN') AS type,
        COUNT(*)::int AS total,
        COUNT(*) FILTER (
          WHERE "closedAt" IS NULL
            AND COALESCE(UPPER(TRIM("status")), '') NOT IN ('CLOSE','CLOSED')
        )::int AS open,
        COUNT(*) FILTER (
          WHERE "closedAt" >= ${startDate}
            AND "closedAt" < ${endDate}
        )::int AS close
      FROM "TroubleTicket"
      WHERE (
        ("closedAt" >= ${startDate} AND "closedAt" < ${endDate})
        ${troubleCarryClause}
      )
      GROUP BY 1
      ORDER BY COUNT(*) DESC, type ASC
    `)
    .catch(() => [])

    const nocTicketCountRows = await prisma
      .$queryRaw<Array<{ trouble_open: number; preventive_open: number; close: number }>>(PrismaSql.sql`
        SELECT
          COUNT(*) FILTER (
            WHERE "closedAt" IS NULL
              AND COALESCE(NULLIF(TRIM(UPPER("status")), ''), 'OPEN') = 'OPEN'
              AND COALESCE(NULLIF(TRIM(UPPER("category")), ''), 'TT') <> 'PV'
              AND COALESCE(NULLIF(TRIM(UPPER("type")), ''), '') <> 'PREVENTIVE'
          )::int AS trouble_open,
          COUNT(*) FILTER (
            WHERE "closedAt" IS NULL
              AND COALESCE(NULLIF(TRIM(UPPER("status")), ''), 'OPEN') = 'OPEN'
              AND (
                COALESCE(NULLIF(TRIM(UPPER("category")), ''), 'TT') = 'PV'
                OR COALESCE(NULLIF(TRIM(UPPER("type")), ''), '') = 'PREVENTIVE'
              )
          )::int AS preventive_open,
          COUNT(*) FILTER (
            WHERE "closedAt" >= ${startDate}
              AND "closedAt" < ${endDate}
          )::int AS close
        FROM "TroubleTicket"
        WHERE (
          ("closedAt" >= ${startDate} AND "closedAt" < ${endDate})
          ${troubleCarryClause}
        )
      `)
      .catch(() => [])
    const nocTicketCounts = {
      troubleOpen: Number(nocTicketCountRows[0]?.trouble_open || 0),
      preventiveOpen: Number(nocTicketCountRows[0]?.preventive_open || 0),
      close: Number(nocTicketCountRows[0]?.close || 0),
    }

    const troubleTicketClosedMonthlyRows = await prisma
      .$queryRaw<Array<{ month: number; count: number }>>(PrismaSql.sql`
        SELECT
          EXTRACT(MONTH FROM date_trunc('month', "closedAt"))::int AS month,
          COUNT(*)::int AS count
        FROM "TroubleTicket"
        WHERE "closedAt" >= ${yearStart}
          AND "closedAt" < ${yearEnd}
          AND COALESCE(NULLIF(TRIM(UPPER("category")), ''), 'TT') <> 'PV'
        GROUP BY 1
        ORDER BY 1 ASC
      `)
      .catch(() => [])
    const troubleTicketClosedMonthlyCounts = Array.from({ length: 12 }, () => 0)
    for (const row of troubleTicketClosedMonthlyRows) {
      const monthIndex = Math.max(1, Math.min(12, Number(row.month || 0))) - 1
      troubleTicketClosedMonthlyCounts[monthIndex] = Number(row.count || 0)
    }
    const troubleTicketClosedMonthly = {
      months: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
      counts: troubleTicketClosedMonthlyCounts,
    }

    const troubleTicketProblemMonthlyRows = await prisma
    .$queryRaw<Array<{ month: number; problemCategory: string; count: number }>>(PrismaSql.sql`
      SELECT
        EXTRACT(MONTH FROM date_trunc('month', "openedAt"))::int AS month,
        COALESCE(NULLIF(TRIM(UPPER("problemCategory")), ''), 'UNKNOWN') AS "problemCategory",
        COUNT(*)::int AS count
      FROM "TroubleTicket"
      WHERE "openedAt" >= ${yearStart}
        AND "openedAt" < ${yearEnd}
        AND COALESCE(NULLIF(TRIM("category"), ''), 'TT') = 'TT'
      GROUP BY 1, 2
      ORDER BY 1 ASC
    `)
    .catch(() => [])

    const troubleTicketProblemMonthly = (() => {
    const months = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des']
    const byCategory = new Map<string, { total: number; byMonth: number[] }>()
    for (const row of troubleTicketProblemMonthlyRows) {
      const month = Math.max(1, Math.min(12, Number(row.month || 0)))
      const idx = month - 1
      const key = String(row.problemCategory || 'UNKNOWN').trim() || 'UNKNOWN'
      const count = Number(row.count || 0)
      const existing = byCategory.get(key) ?? { total: 0, byMonth: Array.from({ length: 12 }, () => 0) }
      existing.byMonth[idx] = (existing.byMonth[idx] || 0) + count
      existing.total += count
      byCategory.set(key, existing)
    }

    const rows = Array.from(byCategory.entries())
      .map(([problemCategory, v]) => ({ problemCategory, total: v.total, byMonth: v.byMonth }))
      .sort((a, b) => b.total - a.total || a.problemCategory.localeCompare(b.problemCategory))
      .slice(0, 5)

    return { months, rows }
  })()

  // Merge isolir count into marketingData
    const marketingDataWithIsolir = marketingData.map((m) => ({
      ...m,
      isolir: isolirByMarketing.get(marketingNameKey(m.name)) || 0
    }))

    const divisionCountRows = await prisma
      .$queryRaw<Array<{ division: string; count: number }>>(PrismaSql.sql`
        SELECT CASE
          WHEN UPPER(TRIM(CAST("role" AS TEXT))) = 'MARKETING' THEN 'PENJUALAN'
          WHEN UPPER(TRIM(CAST("role" AS TEXT))) IN ('CS', 'ADMIN_CS') THEN 'CS_ADMIN'
          WHEN UPPER(TRIM(CAST("role" AS TEXT))) IN ('NOC', 'TEKNISI', 'TROUBLESHOOTS', 'DISMANTLE') THEN 'NOC_TROUBLESHOOTS'
          WHEN UPPER(TRIM(CAST("role" AS TEXT))) = 'CREATOR_DIGITAL' THEN 'CREATOR_DIGITAL'
          ELSE 'UNASSIGNED'
        END AS division, COUNT(*)::int AS count
        FROM "User"
        GROUP BY 1
      `)
      .catch(() => [])

    const divisionCounts = new Map<string, number>(
      divisionCountRows.map((row) => [String(row.division || 'UNASSIGNED').trim().toUpperCase(), Number(row.count || 0)])
    )
    const divisionSummary: DivisionSummary[] = [
      {
        code: 'PENJUALAN',
        label: 'Penjualan',
        description: 'Fokus pada performa PSB dan aktivitas marketing',
        members: divisionCounts.get('PENJUALAN') || 0,
        primaryValue: statusCounts.total,
        primaryLabel: 'PSB periode ini',
        secondaryValue: marketingActivityTotal,
        secondaryLabel: 'Aktivitas marketing',
      },
      {
        code: 'CS_ADMIN',
        label: 'CS',
        description: 'Ringkasan status tiket PSB pada periode aktif',
        members: divisionCounts.get('CS_ADMIN') || 0,
        primaryValue: statusCounts.open,
        primaryLabel: 'Open',
        secondaryValue: statusCounts.on_progress,
        secondaryLabel: 'On Progress',
        extraStats: [
          { label: 'Open', value: statusCounts.open, tone: 'danger' },
          { label: 'On Progress', value: statusCounts.on_progress, tone: 'info' },
          { label: 'Close', value: statusCounts.close, tone: 'success' },
        ],
      },
      {
        code: 'NOC_TROUBLESHOOTS',
        label: 'NOC',
        description: 'Fokus pada penanganan dan penyelesaian gangguan',
        members: divisionCounts.get('NOC_TROUBLESHOOTS') || 0,
        primaryValue: nocTicketCounts.close,
        primaryLabel: 'Ticket close',
        secondaryValue: nocTicketCounts.troubleOpen + nocTicketCounts.preventiveOpen,
        secondaryLabel: 'Ticket open',
        extraStats: [
          { label: 'Trouble Open', value: nocTicketCounts.troubleOpen, tone: 'danger' },
          { label: 'Preventive Open', value: nocTicketCounts.preventiveOpen, tone: 'info' },
          { label: 'Close', value: nocTicketCounts.close, tone: 'success' },
        ],
      },
      {
        code: 'CREATOR_DIGITAL',
        label: 'Creator Digital',
        description: 'Konten, campaign, leads, dan analytics untuk pengembangan digital',
        members: divisionCounts.get('CREATOR_DIGITAL') || 0,
        primaryValue: creatorLeadCount,
        primaryLabel: 'Digital leads',
        secondaryValue: creatorContentCount,
        secondaryLabel: 'Konten tercatat',
      },
    ]

    let focusedDivisionKpis: DashboardKpiCard[] = []

    if (selectedDivision === 'PENJUALAN') {
      const [inputCount, installedCount, backlogCount, avgLeadRows] = await Promise.all([
        prisma.ticket.count({
          where: {
            ...(marketingRole
              ? {
                  marketingName: {
                    equals: marketingNameFilter,
                    mode: 'insensitive' as const,
                  },
                }
              : {}),
            requestDate: { gte: startDate, lt: endDate },
          },
        }),
        prisma.ticket.count({
          where: {
            ...(marketingRole
              ? {
                  marketingName: {
                    equals: marketingNameFilter,
                    mode: 'insensitive' as const,
                  },
                }
              : {}),
            installedDate: { gte: startDate, lt: endDate },
          },
        }),
        prisma.ticket.count({
          where: {
            ...(marketingRole
              ? {
                  marketingName: {
                    equals: marketingNameFilter,
                    mode: 'insensitive' as const,
                  },
                }
              : {}),
            requestDate: { gte: startDate, lt: endDate },
            status: { in: ['OPEN', 'ON_PROGRESS', 'PENDING'] },
          },
        }),
        prisma.$queryRaw<Array<{ avg_days: number | null }>>(PrismaSql.sql`
          SELECT ROUND(AVG(EXTRACT(EPOCH FROM ("installedDate" - "requestDate")) / 86400)::numeric, 1) AS avg_days
          FROM "Ticket"
          WHERE "installedDate" IS NOT NULL
            AND "installedDate" >= ${startDate}
            AND "installedDate" < ${endDate}
            AND "requestDate" IS NOT NULL
            ${marketingClause}
        `),
      ])
      const conversionRate = inputCount > 0 ? (installedCount / inputCount) * 100 : 0
      const avgLeadTime = Number(avgLeadRows[0]?.avg_days || 0)
      focusedDivisionKpis = [
        { label: 'Input PSB', value: inputCount, hint: 'Data masuk pada bulanan aktif ini' },
        { label: 'Pemasangan', value: installedCount, hint: 'Tiket dengan tanggal pasang pada periode ini' },
        { label: 'Conversion Rate', value: formatPercent(conversionRate), hint: 'Pemasangan dibanding input baru' },
        { label: 'Aktivitas Marketing', value: marketingActivityTotal, hint: 'Aktivitas lapangan yang tercatat' },
        { label: 'Backlog Open', value: backlogCount, hint: 'Prospek yang masih perlu follow up' },
        { label: 'Lead Time Rata-rata', value: `${formatDecimal(avgLeadTime)} hari`, hint: 'Rata-rata dari input ke pemasangan' },
      ]
    }

    if (selectedDivision === 'CS_ADMIN') {
      const [newIsolationCount, restoredCount, avgRestoreRows] = await Promise.all([
        prisma.isolation.count({
          where: {
            isolationDate: { gte: startDate, lt: endDate },
          },
        }),
        prisma.isolation.count({
          where: {
            restorationDate: { gte: startDate, lt: endDate },
          },
        }),
        prisma.$queryRaw<Array<{ avg_days: number | null }>>(PrismaSql.sql`
          SELECT ROUND(AVG(EXTRACT(EPOCH FROM ("restorationDate" - "isolationDate")) / 86400)::numeric, 1) AS avg_days
          FROM "Isolation"
          WHERE "restorationDate" IS NOT NULL
            AND "restorationDate" >= ${startDate}
            AND "restorationDate" < ${endDate}
        `),
      ])
      const closeRate = newIsolationCount > 0 ? (restoredCount / newIsolationCount) * 100 : 0
      const avgRestoreDays = Number(avgRestoreRows[0]?.avg_days || 0)
      focusedDivisionKpis = [
        { label: 'Isolir Baru', value: newIsolationCount, hint: 'Data isolir yang dibuat pada bulanan aktif ini' },
        { label: 'Restorasi', value: restoredCount, hint: 'Pelanggan yang kembali normal pada periode ini' },
        { label: 'Close Rate', value: formatPercent(closeRate), hint: 'Restorasi dibanding isolir baru' },
        { label: 'Isolir Aktif', value: isolationCount, hint: 'Akumulasi data yang masih berstatus OPEN' },
        { label: 'Siap Dismantle', value: dismantleOpenCount, hint: 'Data isolir terbuka dengan tiket dismantle' },
        { label: 'Siklus Rata-rata', value: `${formatDecimal(avgRestoreDays)} hari`, hint: 'Rata-rata dari isolir ke restorasi' },
      ]
    }

    if (selectedDivision === 'NOC_TROUBLESHOOTS') {
      const [openedCount, closedCount, openNowCount, avgHoursRows] = await Promise.all([
        prisma.troubleTicket.count({
          where: {
            openedAt: { gte: startDate, lt: endDate },
          },
        }),
        prisma.troubleTicket.count({
          where: {
            closedAt: { gte: startDate, lt: endDate },
          },
        }),
        prisma.troubleTicket.count({
          where: {
            status: 'OPEN',
          },
        }),
        prisma.$queryRaw<Array<{ avg_hours: number | null }>>(PrismaSql.sql`
          SELECT ROUND(AVG(EXTRACT(EPOCH FROM ("closedAt" - "openedAt")) / 3600)::numeric, 1) AS avg_hours
          FROM "TroubleTicket"
          WHERE "closedAt" IS NOT NULL
            AND "closedAt" >= ${startDate}
            AND "closedAt" < ${endDate}
        `),
      ])
      const closeRate = openedCount > 0 ? (closedCount / openedCount) * 100 : 0
      const avgHours = Number(avgHoursRows[0]?.avg_hours || 0)
      focusedDivisionKpis = [
        { label: 'Ticket Masuk', value: openedCount, hint: 'Trouble ticket dibuka pada bulanan aktif ini' },
        { label: 'Ticket Close', value: closedCount, hint: 'Ticket yang selesai pada periode ini' },
        { label: 'Close Rate', value: formatPercent(closeRate), hint: 'Close dibanding ticket masuk' },
        { label: 'Backlog Open', value: openNowCount, hint: 'Akumulasi ticket yang masih terbuka' },
        { label: 'Waktu Selesai', value: `${formatDecimal(avgHours)} jam`, hint: 'Rata-rata durasi open ke close' },
        { label: 'ODP Aktif', value: odpTotal, hint: 'Aset jaringan yang masih aktif di sistem' },
      ]
    }

    if (selectedDivision === 'CREATOR_DIGITAL') {
      try {
        const [
          contentCreated,
          contentPublished,
          activeCampaigns,
          leadsIncoming,
          leadsConverted,
          analyticsSummaryRows,
        ] = await Promise.all([
          prisma.$queryRaw<Array<{ total: number }>>(PrismaSql.sql`
            SELECT COALESCE(SUM(COALESCE("posterProduksi", 0) + COALESCE("videoProduksi", 0)), 0)::int AS total
            FROM "digital_creator_reports"
            WHERE "date" >= ${startDate}
              AND "date" < ${endDate}
              ${creatorClause}
          `).catch(() => [{ total: 0 }]),
          prisma.$queryRaw<Array<{ total: number }>>(PrismaSql.sql`
            SELECT COALESCE(SUM(COALESCE("posterPosting", 0) + COALESCE("videoPosting", 0)), 0)::int AS total
            FROM "digital_creator_reports"
            WHERE "date" >= ${startDate}
              AND "date" < ${endDate}
              ${creatorClause}
          `).catch(() => [{ total: 0 }]),
          prisma.$queryRaw<Array<{ total: number }>>(PrismaSql.sql`
            SELECT COUNT(*)::int AS total
            FROM "Campaign"
            WHERE "startDate" < ${endDate}
              AND COALESCE("endDate", ${endDate}) >= ${startDate}
              AND "status" = 'ACTIVE'
              ${creatorClause}
          `).catch(() => [{ total: 0 }]),
          prisma.$queryRaw<Array<{ total: number }>>(PrismaSql.sql`
            SELECT COUNT(*)::int AS total
            FROM "DigitalLead"
            WHERE "createdAt" >= ${startDate}
              AND "createdAt" < ${endDate}
              ${creatorClause}
          `).catch(() => [{ total: 0 }]),
          prisma.$queryRaw<Array<{ total: number }>>(PrismaSql.sql`
            SELECT COUNT(*)::int AS total
            FROM "DigitalLead"
            WHERE "status" = 'CONVERTED'
              AND "updatedAt" >= ${startDate}
              AND "updatedAt" < ${endDate}
              ${creatorClause}
          `).catch(() => [{ total: 0 }]),
          prisma.$queryRaw<
            Array<{
              reach: number
              impressions: number
              clicks: number
              engagement: number
            }>
          >(PrismaSql.sql`
            SELECT
              COALESCE(SUM("reach"), 0)::int AS reach,
              COALESCE(SUM("impressions"), 0)::int AS impressions,
              COALESCE(SUM("clicks"), 0)::int AS clicks,
              COALESCE(SUM("likes" + "comments" + "shares" + "saves"), 0)::int AS engagement
            FROM "ContentAnalytics"
            WHERE "date" >= ${startDate}
              AND "date" < ${endDate}
              ${creatorAnalyticsClause}
          `).catch(() => [{ reach: 0, impressions: 0, clicks: 0, engagement: 0 }]),
        ])
        const analyticsSummary = analyticsSummaryRows[0] ?? {
          reach: 0,
          impressions: 0,
          clicks: 0,
          engagement: 0,
        }
        const leadCount = Number(leadsIncoming[0]?.total || 0)
        const convertedCount = Number(leadsConverted[0]?.total || 0)
        const conversionRate = leadCount > 0 ? (convertedCount / leadCount) * 100 : 0
        focusedDivisionKpis = [
          { label: 'Konten Dibuat', value: Number(contentCreated[0]?.total || 0), hint: 'Total konten diproduksi (poster + video) pada periode ini' },
          { label: 'Konten Publish', value: Number(contentPublished[0]?.total || 0), hint: 'Konten yang sudah diposting pada periode ini' },
          { label: 'Campaign Aktif', value: Number(activeCampaigns[0]?.total || 0), hint: 'Campaign yang overlap dengan periode laporan' },
          { label: 'Leads Masuk', value: leadCount, hint: 'Leads baru dari channel digital' },
          { label: 'Lead Converted', value: convertedCount, hint: `Conversion rate ${formatPercent(conversionRate)}` },
          { label: 'Total Reach', value: formatDecimal(Number(analyticsSummary.reach || 0), 0), hint: `Engagement ${formatDecimal(Number(analyticsSummary.engagement || 0), 0)}` },
        ]
      } catch {
        focusedDivisionKpis = [
          { label: 'Konten Dibuat', value: 0, hint: 'Belum ada data pada periode ini' },
          { label: 'Konten Publish', value: 0, hint: 'Belum ada data pada periode ini' },
          { label: 'Campaign Aktif', value: 0, hint: 'Belum ada data pada periode ini' },
          { label: 'Leads Masuk', value: 0, hint: 'Belum ada data pada periode ini' },
          { label: 'Lead Converted', value: 0, hint: 'Belum ada data pada periode ini' },
          { label: 'Total Reach', value: 0, hint: 'Belum ada data pada periode ini' },
        ]
      }
    }

    // Statistik HR untuk role HR (fokus ke karyawan & absensi, bukan performa divisi).
    let hrStats: HrDashboardStats | undefined
    if (normalizeRole(session.user.role) === 'HR' || normalizeRole(session.user.role) === 'FINANCE') {
      try {
        const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
        const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000 - 1)

        const activeEmployees = await prisma.employee.count({ where: { isActive: true } })
        const withFingerprint = await prisma.employee.count({
          where: {
            isActive: true,
            AND: [{ fingerprintId: { not: null } }, { fingerprintId: { not: '' } }],
          },
        })
        const presentToday = await prisma.attendance.count({
          where: {
            date: { gte: todayStart, lte: todayEnd },
            checkIn: { not: null },
            employee: {
              is: {
                isActive: true,
                AND: [{ fingerprintId: { not: null } }, { fingerprintId: { not: '' } }],
              },
            },
          },
        })
        const deptRows = await prisma.$queryRaw<Array<{ department: string; count: number }>>(PrismaSql.sql`
          SELECT COALESCE(NULLIF(TRIM("department"), ''), 'Tanpa Divisi') AS department, COUNT(*)::int AS count
          FROM "Employee"
          WHERE "isActive" = TRUE
          GROUP BY 1
          ORDER BY count DESC, department ASC
        `).catch(() => [])

        hrStats = {
          activeEmployees,
          withFingerprint,
          presentToday,
          absentToday: Math.max(0, withFingerprint - presentToday),
          departmentBreakdown: deptRows.map((r) => ({
            department: String(r.department || 'Tanpa Divisi'),
            count: Number(r.count || 0),
          })),
        }
      } catch {
        hrStats = {
          activeEmployees: 0,
          withFingerprint: 0,
          presentToday: 0,
          absentToday: 0,
          departmentBreakdown: [],
        }
      }
    }

    // Rekap Daily Activity lintas divisi untuk General Affair (sub divisi Legal),
    // Manager, dan General Manager (laporan manajemen).
    let gaDailyActivityStats: GaDailyActivityStats | undefined
    const userPos = String(session.user.position ?? '').trim().toLowerCase()
    const isGaLegal =
      normalizeRole(session.user.role) === 'GENERAL_AFFAIR' &&
      String(session.user.subdivision ?? '').trim().toLowerCase() === 'legal'
    const isMgmt = userPos === 'manager' || userPos === 'general manager'
    if (isGaLegal || isMgmt) {
      try {
        const where = { activityDate: { gte: startDate, lt: endDate } }
        const [total, done, planned, pending, cancel, pendingApproval, divisionRows] = await Promise.all([
          prisma.dailyActivityItem.count({ where }),
          prisma.dailyActivityItem.count({ where: { ...where, executionStatus: 'DONE' } }),
          prisma.dailyActivityItem.count({ where: { ...where, executionStatus: 'PLANNED' } }),
          prisma.dailyActivityItem.count({ where: { ...where, executionStatus: 'PENDING' } }),
          prisma.dailyActivityItem.count({ where: { ...where, executionStatus: 'CANCEL' } }),
          prisma.dailyActivityItem.count({ where: { ...where, approvalStatus: 'PENDING' } }),
          prisma.$queryRaw<Array<{ division: string; total: number; done: number }>>(PrismaSql.sql`
            SELECT
              COALESCE(NULLIF(TRIM("division"), ''), 'Tanpa Divisi') AS division,
              COUNT(*)::int AS total,
              SUM(CASE WHEN "executionStatus" = 'DONE' THEN 1 ELSE 0 END)::int AS done
            FROM "psb_daily_activity_items"
            WHERE "activityDate" >= ${startDate}
              AND "activityDate" < ${endDate}
            GROUP BY 1
            ORDER BY total DESC, division ASC
          `).catch(() => []),
        ])

        // Daily Board: status pengisian daily activity per divisi berdasarkan kelengkapan sub divisi.
        const allDivisions = getAllDailyActivityDivisions()
        const todayKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`
        const activityStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - JAKARTA_OFFSET_MS)
        const activityEnd = new Date(activityStart.getTime() + 24 * 60 * 60 * 1000)

        const todayActivities = await prisma.dailyActivityItem.findMany({
          where: { activityDate: { gte: activityStart, lt: activityEnd } },
          select: { division: true, subdivision: true, title: true, executionStatus: true },
          orderBy: [{ division: 'asc' }],
        })

        // Group activities by division, then track which subdivisions have at least one activity.
        const activitiesByDivision = new Map<string, Array<{ title: string; executionStatus: string }>>()
        const filledSubdivisionsByDivision = new Map<string, Set<string>>()
        // Kelompokkan kegiatan per divisi lalu per sub divisi (untuk tampilan papan harian).
        const activitiesByDivisionSubdivision = new Map<string, Map<string, Array<{ title: string; executionStatus: string }>>>()
        for (const a of todayActivities) {
          const div = String(a.division || '').trim() || 'Tanpa Divisi'
          const list = activitiesByDivision.get(div) ?? []
          list.push({ title: a.title, executionStatus: a.executionStatus })
          activitiesByDivision.set(div, list)
          const sub = normalizeDailyActivitySubdivision(a.subdivision)
          if (sub) {
            const set = filledSubdivisionsByDivision.get(div) ?? new Set<string>()
            set.add(sub)
            filledSubdivisionsByDivision.set(div, set)

            const bySub = activitiesByDivisionSubdivision.get(div) ?? new Map<string, Array<{ title: string; executionStatus: string }>>()
            const subList = bySub.get(sub) ?? []
            subList.push({ title: a.title, executionStatus: a.executionStatus })
            bySub.set(sub, subList)
            activitiesByDivisionSubdivision.set(div, bySub)
          }
        }

        let doneCount = 0
        let kurangCount = 0
        let belumCount = 0
        const boardDivisions = allDivisions.map((division) => {
          const subdivisions = getDailyActivitySubdivisions(division)
          const totalSubdivisions = subdivisions.length
          const filledSet = filledSubdivisionsByDivision.get(division) ?? new Set<string>()
          // Jika divisi punya daftar sub divisi, hitung yang sudah mengisi.
          // Jika divisi tidak punya sub divisi (mis. Operasional), cukup cek apakah ada aktivitas hari ini.
          let filledSubdivisions: number
          let fillStatus: 'done' | 'kurang' | 'belum'
          if (totalSubdivisions > 0) {
            filledSubdivisions = subdivisions.filter((s) => filledSet.has(s)).length
            if (filledSubdivisions === 0) fillStatus = 'belum'
            else if (filledSubdivisions < totalSubdivisions) fillStatus = 'kurang'
            else fillStatus = 'done'
          } else {
            const hasActivities = (activitiesByDivision.get(division)?.length ?? 0) > 0
            filledSubdivisions = hasActivities ? 1 : 0
            fillStatus = hasActivities ? 'done' : 'belum'
          }
          if (fillStatus === 'done') doneCount += 1
          else if (fillStatus === 'kurang') kurangCount += 1
          else belumCount += 1

          // Susun kelompok sub divisi: ikut urutan daftar resmi, lalu sub divisi tak dikenal (jika ada) di akhir.
          const bySub = activitiesByDivisionSubdivision.get(division)
          const subdivisionGroups: Array<{ subdivision: string; activities: Array<{ title: string; executionStatus: string }> }> = []
          if (bySub) {
            const ordered = new Set<string>([...subdivisions, ...bySub.keys()])
            for (const sub of ordered) {
              const acts = bySub.get(sub)
              if (acts && acts.length > 0) {
                subdivisionGroups.push({ subdivision: sub, activities: acts })
              }
            }
          }

          return {
            division,
            totalSubdivisions,
            filledSubdivisions,
            fillStatus,
            activities: activitiesByDivision.get(division) ?? [],
            subdivisionGroups,
          }
        })

        // Ranking performa divisi berdasarkan % penyelesaian daily activity (top 5).
        const ranking = divisionRows
          .map((r) => {
            const total = Number(r.total || 0)
            const done = Number(r.done || 0)
            return {
              division: String(r.division || 'Tanpa Divisi'),
              total,
              done,
              percent: total > 0 ? Math.round((done / total) * 100) : 0,
            }
          })
          .sort((a, b) => b.percent - a.percent || b.total - a.total || a.division.localeCompare(b.division))
          .slice(0, 5)
          .map((item, idx) => ({ rank: idx + 1, ...item }))

        gaDailyActivityStats = {
          total,
          done,
          planned,
          pending,
          cancel,
          pendingApproval,
          byDivision: divisionRows.map((r) => ({
            division: String(r.division || 'Tanpa Divisi'),
            total: Number(r.total || 0),
            done: Number(r.done || 0),
          })),
          board: {
            date: todayKey,
            doneCount,
            kurangCount,
            belumCount,
            divisions: boardDivisions,
          },
          ranking,
        }
      } catch {
        gaDailyActivityStats = {
          total: 0, done: 0, planned: 0, pending: 0, cancel: 0, pendingApproval: 0, byDivision: [],
        }
      }
    }

    const isCsFocus = selectedDivision === 'CS_ADMIN'
    let csStats: CsStats | undefined = undefined

    if (isCsFocus) {
      try {
        await ensureCsDailyReportTableOnce().catch(() => {})
        const now = jakartaNow()
        const trendStart = new Date(now)
        trendStart.setDate(trendStart.getDate() - 90)
        const prevStart = new Date(startDate)
        prevStart.setMonth(prevStart.getMonth() - 1)
        const prevEnd = startDate
        // Batas bawah carry-over untuk periode pembanding: hanya dari bulan sebelum periode sebelumnya.
        const prevCarryStart = new Date(prevStart)
        prevCarryStart.setMonth(prevCarryStart.getMonth() - 1)

        const [
          dismantleCountRows,
          chatCount,
          prevPsbCount,
          prevAntrianCount,
          prevDismantleRows,
          prevChatCount,
          csCategoryRows,
          psbTrendRows,
          dismantleTrendRows,
          chatTrendRows,
          recentTickets,
          recentTt,
        ] = await Promise.all([
          prisma.$queryRaw<Array<{ count: number }>>(PrismaSql.sql`
            SELECT COUNT(*)::int AS count
            FROM "DismantleTickets"
            WHERE COALESCE("status", 'OPEN') = 'OPEN'
          `).catch(() => [{ count: 0 }]),
          prisma.troubleTicket.count({ where: { openedAt: { gte: startDate, lt: endDate } } }).catch(() => 0),
          prisma.ticket.count({ where: { OR: [{ installedDate: { gte: prevStart, lt: prevEnd } }, { installedDate: null, status: { in: openStatuses }, requestDate: { gte: prevCarryStart, lt: prevEnd } }] } }).catch(() => 0),
          prisma.ticket.count({ where: { status: { in: openStatuses }, requestDate: { gte: prevCarryStart, lt: prevEnd } } }).catch(() => 0),
          prisma.$queryRaw<Array<{ count: number }>>(PrismaSql.sql`
            SELECT (
              (SELECT COUNT(*) FROM "DismantleTickets"
                WHERE COALESCE("status", 'OPEN') = 'OPEN' AND "createdAt" < ${prevEnd})
              + (SELECT COUNT(*) FROM "DismantleHistory" WHERE "closedAt" >= ${prevEnd})
            )::int AS count
          `).catch(() => [{ count: 0 }]),
          prisma.troubleTicket.count({ where: { openedAt: { gte: prevStart, lt: prevEnd } } }).catch(() => 0),
          prisma.$queryRaw<Array<{ paymentLink: number; productInquiry: number; passwordChange: number; issue: number; dataChange: number }>>(PrismaSql.sql`
            SELECT COALESCE(SUM("paymentLink"),0)::int AS "paymentLink",
                   COALESCE(SUM("productInquiry"),0)::int AS "productInquiry",
                   COALESCE(SUM("passwordChange"),0)::int AS "passwordChange",
                   COALESCE(SUM("issue"),0)::int AS "issue",
                   COALESCE(SUM("dataChange"),0)::int AS "dataChange"
            FROM "CsDailyReport"
            WHERE "date" >= ${startDate} AND "date" < ${endDate}
          `).catch(() => []),
          prisma.$queryRaw<Array<{ d: Date; count: number }>>(PrismaSql.sql`
            SELECT date_trunc('day', "installedDate")::date AS d, COUNT(*)::int AS count
            FROM "Ticket"
            WHERE "installedDate" >= ${trendStart} AND "installedDate" <= ${now}
            GROUP BY 1 ORDER BY 1 ASC
          `).catch(() => []),
          prisma.$queryRaw<Array<{ d: Date; count: number }>>(PrismaSql.sql`
            SELECT d, COUNT(*)::int AS count FROM (
              SELECT date_trunc('day', "isolationDate")::date AS d
              FROM "DismantleTickets"
              WHERE "isolationDate" >= ${trendStart} AND "isolationDate" <= ${now}
              UNION ALL
              SELECT date_trunc('day', "isolationDate")::date AS d
              FROM "DismantleHistory"
              WHERE "isolationDate" >= ${trendStart} AND "isolationDate" <= ${now}
            ) t
            GROUP BY d ORDER BY d ASC
          `).catch(() => []),
          prisma.$queryRaw<Array<{ d: Date; count: number }>>(PrismaSql.sql`
            SELECT date_trunc('day', "openedAt")::date AS d, COUNT(*)::int AS count
            FROM "TroubleTicket"
            WHERE "openedAt" >= ${trendStart} AND "openedAt" <= ${now}
            GROUP BY 1 ORDER BY 1 ASC
          `).catch(() => []),
          prisma.ticket.findMany({ orderBy: { requestDate: 'desc' }, take: 5, select: { id: true, customerName: true, requestDate: true, status: true } }).catch(() => []),
          prisma.troubleTicket.findMany({ orderBy: { openedAt: 'desc' }, take: 5, select: { ticketCode: true, customerName: true, openedAt: true, type: true } }).catch(() => []),
        ])

        const currentPsb = statusCounts.total
        const currentAntrian = statusCounts.open + statusCounts.on_progress
        const dismantleCount = Number(dismantleCountRows[0]?.count ?? 0)
        const prevDismantleCount = Number(prevDismantleRows[0]?.count ?? 0)
        const pct = (cur: number, prev: number) => (prev > 0 ? ((cur - prev) / prev) * 100 : 0)

        const psbMap = new Map(psbTrendRows.map((r) => [r.d.toISOString().slice(0, 10), Number(r.count || 0)]))
        const dismantleMap = new Map(dismantleTrendRows.map((r) => [r.d.toISOString().slice(0, 10), Number(r.count || 0)]))
        const chatMap = new Map(chatTrendRows.map((r) => [r.d.toISOString().slice(0, 10), Number(r.count || 0)]))

        const activityTrend: Array<{ label: string; chat: number; psb: number; dismantle: number }> = []
        for (let i = 89; i >= 0; i--) {
          const d = new Date(now)
          d.setDate(d.getDate() - i)
          const key = d.toISOString().slice(0, 10)
          activityTrend.push({
            label: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
            chat: chatMap.get(key) || 0,
            psb: psbMap.get(key) || 0,
            dismantle: dismantleMap.get(key) || 0,
          })
        }

        const categoryColors = ['#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#ef4444', '#06b6d4', '#8b5cf6']
        const catRow = csCategoryRows[0]
        const problemCategories = [
          { name: 'Link Pembayaran', value: Number(catRow?.paymentLink || 0) },
          { name: 'Tanya Produk / Pemasangan', value: Number(catRow?.productInquiry || 0) },
          { name: 'Ganti Password', value: Number(catRow?.passwordChange || 0) },
          { name: 'Kendala', value: Number(catRow?.issue || 0) },
          { name: 'Rubah Data', value: Number(catRow?.dataChange || 0) },
        ]
          .filter((c) => c.value > 0)
          .map((c, i) => ({ ...c, color: categoryColors[i % categoryColors.length] }))

        const workStatus = [
          { label: 'PSB Baru', count: statusCounts.open, color: '#3b82f6' },
          { label: 'Dalam Proses', count: statusCounts.on_progress, color: '#10b981' },
          { label: 'Selesai', count: statusCounts.close, color: '#a855f7' },
        ].map((s) => ({ ...s, percent: currentPsb > 0 ? (s.count / currentPsb) * 100 : 0 }))

        const allRecent = [
          ...recentTickets.map((t) => ({ at: t.requestDate ?? new Date(0), text: `PSB #${t.id}: ${t.customerName || '-'} (${t.status})`, color: '#3b82f6' })),
          ...recentTt.map((t) => ({ at: t.openedAt, text: `Chat ${t.ticketCode || t.type || '-'}: ${t.customerName || '-'}`, color: '#f59e0b' })),
        ]
          .sort((a, b) => b.at.getTime() - a.at.getTime())
          .slice(0, 5)
          .map((a) => {
            const hh = String(a.at.getHours()).padStart(2, '0')
            const mm = String(a.at.getMinutes()).padStart(2, '0')
            return { time: `${hh}:${mm}`, text: a.text, color: a.color }
          })

        csStats = {
          totalPsb: currentPsb,
          antrianPemasangan: currentAntrian,
          totalDismantle: dismantleCount,
          chatPelanggan: chatCount,
          deltas: {
            psb: pct(currentPsb, prevPsbCount),
            antrian: pct(currentAntrian, prevAntrianCount),
            dismantle: pct(dismantleCount, prevDismantleCount),
            chat: pct(chatCount, prevChatCount),
          },
          activityTrend,
          problemCategories,
          workStatus,
          recentActivities: allRecent,
          periodLabel: `${startDate.getDate()} - ${endDate.getDate()} ${['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'][startDate.getMonth()]} ${startDate.getFullYear()}`,
        }
      } catch {
        csStats = undefined
      }
    }

    const payload: DashboardPayload = {
      packageData,
      marketingDataWithIsolir,
      monthlyData,
      yearTopPackages,
      statusCounts,
      isolationCount,
      marketingActivityTotal,
      odpTotal,
      ticketingMonthRecap,
      troubleTicketClosedMonthly,
      yearMarketingMonthly,
      troubleTicketProblemMonthly,
      focusedDivisionKpis,
      divisionSummary,
      hrStats,
      gaDailyActivityStats,
      csStats,
    }

    cache.set(cacheKey, payload, 120_000)
    return renderDashboard(payload)
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      return renderDashboard(
        createEmptyDashboardPayload(),
        'Mode lokal aktif: dashboard ditampilkan tanpa data karena koneksi database remote sedang tidak tersedia.'
      )
    }
    throw error
  }
}
