'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Download,
  FileText,
  Filter,
  RefreshCw,
  Target,
  Trophy,
  TrendingUp,
  Users,
  UserRoundPlus,
  UserRound,
} from 'lucide-react'
import {
  CartesianGrid,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card } from '@/components/ui/Card'
import { chartCursorFill, chartTooltipStyle } from '@/components/ui/chart'
import { jakartaNow } from '@/lib/jakarta-time'

type SalesDashboardData = {
  period: { month: number; year: number; label: string }
  generatedAt: string
  kpis: {
    requested: number
    installed: number
    psbTotal: number
    events: number
    flyer: number
    database: number
    installationQueue: number
    converted: number
    conversion: number
    targetPerMarketing: number
    targetTotal: number
    targetAchievement: number
    closingRate: number
    changes: { requested: number; installed: number; events: number; closingRatePoints: number | null }
  }
  trend: Array<{
    date: string
    label: string
    requests: number
    installed: number
    events: number
    flyer: number
    database: number
  }>
  monthSpark: Array<{ date: string; requests: number; installed: number; events: number }>
  yearlyPsbTrend: Array<{ month: number; label: string; count: number }>
  yearlyPsbTotal: number
  yearlyTroubleClosedTrend: Array<{ month: number; label: string; count: number }>
  yearlyTroubleClosedTotal: number
  team: Array<{
    id: number
    name: string
    requested: number
    installed: number
    converted: number
    target: number
    achievement: number
    flyer: number
    database: number
    events: number
    conversion: number
  }>
  marketingPerformance: Array<{
    name: string
    count: number
    open: number
    on_progress: number
    close: number
    isolir: number
  }>
  eventActivities: Array<{
    id: number
    date: string
    name: string
    title: string
    area: string
    count: number
  }>
  recentActivities: Array<{
    id: number
    date: string
    name: string
    title: string
    area: string
    flyer: number
    database: number
    events: number
  }>
}

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]
const numberFormat = new Intl.NumberFormat('id-ID')
const dateTime = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
})

function number(value: number) {
  return numberFormat.format(Number(value || 0))
}

function percent(value: number) {
  return `${Number(value || 0).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`
}

function dateLabel(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '-' : dateTime.format(date)
}

function initials(value: string) {
  return value
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const points = useMemo(() => {
    if (values.length < 2) return '0,30 100,30'
    const max = Math.max(...values, 1)
    const min = Math.min(...values, 0)
    const span = max - min || 1
    return values
      .map((value, index) => {
        const x = (index / (values.length - 1)) * 100
        const y = 32 - ((value - min) / span) * 26
        return `${x},${y}`
      })
      .join(' ')
  }, [values])

  return (
    <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="h-10 w-full" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function KpiCard({
  title,
  value,
  caption,
  icon: Icon,
  tone,
  delta,
  spark,
  suffix,
}: {
  title: string
  value: string
  caption: string
  icon: typeof Users
  tone: 'blue' | 'green' | 'violet' | 'orange'
  delta?: number
  spark: number[]
  suffix?: string
}) {
  const palette = {
    blue: { icon: 'bg-blue-500 text-white shadow-blue-500/25', text: 'text-blue-600 dark:text-blue-400', stroke: '#1684ff', glow: 'from-blue-500/10' },
    green: { icon: 'bg-emerald-500 text-white shadow-emerald-500/25', text: 'text-emerald-600 dark:text-emerald-400', stroke: '#12b981', glow: 'from-emerald-500/10' },
    violet: { icon: 'bg-violet-500 text-white shadow-violet-500/25', text: 'text-violet-600 dark:text-violet-400', stroke: '#a855f7', glow: 'from-violet-500/10' },
    orange: { icon: 'bg-orange-500 text-white shadow-orange-500/25', text: 'text-orange-600 dark:text-orange-400', stroke: '#f97316', glow: 'from-orange-500/10' },
  }[tone]
  const positive = (delta ?? 0) >= 0

  return (
    <Card className="relative min-w-0 overflow-hidden p-3 shadow-sm sm:p-4">
      <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t ${palette.glow} to-transparent`} />
      <div className="relative flex h-full items-center gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-lg sm:h-12 sm:w-12 ${palette.icon}`}>
          <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-semibold text-ink-muted sm:text-xs">{title}</p>
          <p className="mt-0.5 truncate text-xl font-extrabold leading-tight tabular-nums text-ink sm:text-2xl">
            {value}{suffix && <span className="ml-0.5 text-base">{suffix}</span>}
          </p>
          <div className="mt-1 flex min-w-0 items-center gap-1 text-[10px]">
            {typeof delta === 'number' && (
              positive
                ? <ArrowUpRight className={`h-3 w-3 shrink-0 ${palette.text}`} />
                : <ArrowDownRight className="h-3 w-3 shrink-0 text-rose-500" />
            )}
            <span className={`truncate font-semibold ${typeof delta === 'number' ? (positive ? palette.text : 'text-rose-500') : 'text-ink-muted'}`}>
              {typeof delta === 'number' ? `${Math.abs(delta).toLocaleString('id-ID', { maximumFractionDigits: 1 })}% vs bulan lalu` : caption}
            </span>
          </div>
        </div>
        <div className="hidden w-20 shrink-0 self-end 2xl:block lg:w-24">
          <Sparkline values={spark} color={palette.stroke} />
        </div>
      </div>
    </Card>
  )
}

function PanelHeading({
  icon: Icon,
  title,
  href,
  linkLabel = 'Lihat Detail',
}: {
  icon: typeof Activity
  title: string
  href?: string
  linkLabel?: string
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="flex min-w-0 items-center gap-2 text-sm font-bold text-ink sm:text-base">
        <Icon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
        <span className="truncate">{title}</span>
      </h2>
      {href && (
        <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-blue-600 hover:underline dark:text-blue-400 sm:text-xs">
          {linkLabel}<ArrowRight className="h-3 w-3" />
        </Link>
      )}
    </div>
  )
}

function exportTeamCsv(data: SalesDashboardData) {
  const rows = [
    ['Nama Marketing', 'Progres', 'Close', 'On Process', 'Open', 'Total', 'Isolir'],
    ...data.marketingPerformance.map((row) => [
      row.name,
      percent(data.kpis.targetPerMarketing > 0 ? (row.close / data.kpis.targetPerMarketing) * 100 : 0),
      String(row.close),
      String(row.on_progress),
      String(row.open),
      String(row.count),
      String(row.isolir),
    ]),
  ]
  const csv = rows.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `performa-penjualan-${data.period.year}-${String(data.period.month).padStart(2, '0')}.csv`
  anchor.click()
  URL.revokeObjectURL(url)
}

export function SalesSupervisorDashboard() {
  const [initialPeriod] = useState(() => {
    const now = jakartaNow()
    return { month: now.getUTCMonth() + 1, year: now.getUTCFullYear() }
  })
  const [month, setMonth] = useState(initialPeriod.month)
  const [year, setYear] = useState(initialPeriod.year)
  const [trendDays, setTrendDays] = useState(7)
  const [refreshKey, setRefreshKey] = useState(0)
  const [data, setData] = useState<SalesDashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const years = Array.from({ length: Math.max(1, initialPeriod.year - 2023) }, (_, index) => initialPeriod.year - index)

  const loadDashboard = useCallback(async (signal: AbortSignal) => {
    const params = new URLSearchParams({
      month: String(month),
      year: String(year),
      trendDays: String(trendDays),
    })
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/sales-supervisor-dashboard?${params}`, { cache: 'no-store', signal })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.error || 'Dashboard gagal dimuat')
      setData(body as SalesDashboardData)
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return
      setError(cause instanceof Error ? cause.message : 'Dashboard gagal dimuat')
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [month, trendDays, year])

  useEffect(() => {
    const controller = new AbortController()
    void loadDashboard(controller.signal)
    return () => controller.abort()
  }, [loadDashboard, refreshKey])

  const sparkValues = useMemo(() => ({
    installed: data?.monthSpark.map((point) => point.installed) ?? [],
    requested: data?.monthSpark.map((point) => point.requests) ?? [],
    events: data?.monthSpark.map((point) => point.events) ?? [],
  }), [data?.monthSpark])
  const totalRequested = data?.team.reduce((sum, row) => sum + row.requested, 0) ?? 0
  const totalConvertedByTeam = data?.team.reduce((sum, row) => sum + row.converted, 0) ?? 0
  const performanceRows = data?.marketingPerformance ?? []
  const performanceTotals = performanceRows.reduce(
    (totals, row) => ({
      count: totals.count + row.count,
      open: totals.open + row.open,
      onProgress: totals.onProgress + row.on_progress,
      close: totals.close + row.close,
      isolir: totals.isolir + row.isolir,
    }),
    { count: 0, open: 0, onProgress: 0, close: 0, isolir: 0 }
  )
  const pipelineTotal = (data?.kpis.flyer ?? 0) + (data?.kpis.database ?? 0) + totalConvertedByTeam
  const funnelStages = data ? [
    { label: 'Flyer', value: data.kpis.flyer, color: 'from-sky-500 to-blue-600', icon: FileText, width: 100, inset: 6 },
    { label: 'Prospek & Database', value: data.kpis.database, color: 'from-emerald-400 to-emerald-600', icon: Users, width: 84, inset: 8 },
    { label: 'Closing (PSB)', value: totalConvertedByTeam, color: 'from-amber-400 to-orange-500', icon: CheckCircle2, width: 66, inset: 10 },
  ] : []
  const miniTrend = data?.trend.slice(-6).map((point) => point.installed) ?? []
  const miniTrendMax = Math.max(...miniTrend, 1)

  return (
    <div className="space-y-3 pb-6 sm:space-y-4">
      <section className="relative isolate overflow-hidden rounded-2xl bg-gradient-to-r from-[#061d5b] via-[#0757c8] to-[#092b78] px-4 py-4 text-white shadow-md sm:px-6 sm:py-5">
        <div className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(115deg,transparent_42%,rgba(255,255,255,.45)_43%,transparent_44%),repeating-linear-gradient(90deg,transparent_0,transparent_32px,rgba(255,255,255,.1)_33px,transparent_34px)]" />
        <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full border-[28px] border-white/10" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 sm:flex">
              <BarChart3 className="h-8 w-8" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold leading-tight sm:text-2xl">Dashboard Supervisor Penjualan</h1>
              <p className="mt-1 text-xs text-blue-100 sm:text-sm">Monitor performa penjualan dan pipeline akuisisi pelanggan</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-2 text-xs">
              <CalendarDays className="h-4 w-4" />
              <span className="sr-only">Pilih bulan</span>
              <select
                aria-label="Pilih bulan dashboard"
                value={month}
                onChange={(event) => setMonth(Number(event.target.value))}
                className="max-w-28 bg-transparent font-semibold text-white outline-none [color-scheme:dark]"
              >
                {MONTHS.map((label, index) => <option key={label} value={index + 1} className="text-gray-900">{label}</option>)}
              </select>
            </label>
            <label className="sr-only" htmlFor="sales-dashboard-year">Pilih tahun</label>
            <select
              id="sales-dashboard-year"
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
              className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-2 text-xs font-semibold text-white outline-none [color-scheme:dark]"
            >
              {years.map((item) => <option key={item} value={item} className="text-gray-900">{item}</option>)}
            </select>
            <button
              type="button"
              onClick={() => setRefreshKey((key) => key + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-2 text-xs font-semibold hover:bg-white/20"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>
        <div className="relative mt-3 flex flex-wrap items-center gap-2 text-[10px] text-blue-100">
          <span className="rounded-full bg-white/10 px-2.5 py-1">{data?.period.label ?? `${MONTHS[month - 1]} ${year}`}</span>
            <span>Target bulanan {number(data?.kpis.targetPerMarketing ?? 20)} PSB per marketing.</span>
        </div>
      </section>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />{error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-2xl border border-line bg-surface-muted" />)}
        </div>
      ) : data && (
        <>
          <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              title="Total Penjualan"
              value={number(data.kpis.psbTotal)}
              caption="Total PSB periode (antrian + masuk)"
              icon={Users}
              tone="blue"
              delta={data.kpis.changes.installed}
              spark={sparkValues.installed}
            />
            <KpiCard
              title="Pelanggan Baru"
              value={number(data.kpis.installed)}
              caption="PSB terpasang (close) periode ini"
              icon={UserRoundPlus}
              tone="green"
              delta={data.kpis.changes.installed}
              spark={sparkValues.installed}
            />
            <KpiCard
              title="Event Terlaksana"
              value={number(data.kpis.events)}
              caption="Jumlah event dari laporan marketing"
              icon={CalendarDays}
              tone="violet"
              delta={data.kpis.changes.events}
              spark={sparkValues.events}
            />
            <KpiCard
              title="Pencapaian Target"
              value={percent(data.kpis.targetAchievement)}
              caption={`${number(totalRequested)} / ${number(data.kpis.targetTotal)} PSB · ${number(data.kpis.targetPerMarketing)} per marketing`}
              icon={Target}
              tone="orange"
              spark={sparkValues.installed}
            />
          </section>

          <section className="hidden grid-cols-1 gap-3 md:grid lg:grid-cols-2">
            <Card className="min-w-0 p-4 shadow-sm sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                    <TrendingUp className="h-4 w-4 text-blue-600 dark:text-blue-400" /> Tren PSB {year}
                  </h2>
                  <p className="text-xs text-ink-muted">Berdasarkan tanggal pasang</p>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                  {number(data.yearlyPsbTotal)} data
                </span>
              </div>
              <div className="h-56 min-w-0 sm:h-64">
                {data.yearlyPsbTotal === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-ink-muted">Belum ada data PSB tahun {year}.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.yearlyPsbTrend} margin={{ top: 14, right: 12, left: -14, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
                      <XAxis dataKey="label" tick={{ fill: 'var(--chart-axis)', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: 'var(--chart-axis)', fontSize: 10 }} axisLine={false} tickLine={false} width={36} />
                      <Tooltip contentStyle={chartTooltipStyle} cursor={chartCursorFill} />
                      <Line type="monotone" dataKey="count" name="PSB terpasang" stroke="#3785ff" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }}>
                        <LabelList dataKey="count" position="top" fill="var(--ink-muted)" fontSize={10} />
                      </Line>
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            <Card className="min-w-0 p-4 shadow-sm sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                    <AlertTriangle className="h-4 w-4 text-orange-500" /> Tren Trouble Ticket {year}
                  </h2>
                  <p className="text-xs text-ink-muted">Jumlah tiket yang ditutup pada tiap bulan</p>
                </div>
                <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-bold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
                  {number(data.yearlyTroubleClosedTotal)} tiket ditutup
                </span>
              </div>
              <div className="h-56 min-w-0 sm:h-64">
                {data.yearlyTroubleClosedTotal === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-ink-muted">Belum ada data Trouble Ticket tahun {year}.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.yearlyTroubleClosedTrend} margin={{ top: 14, right: 12, left: -14, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
                      <XAxis dataKey="label" tick={{ fill: 'var(--chart-axis)', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: 'var(--chart-axis)', fontSize: 10 }} axisLine={false} tickLine={false} width={36} />
                      <Tooltip contentStyle={chartTooltipStyle} cursor={chartCursorFill} />
                      <Line type="monotone" dataKey="count" name="Tiket ditutup" stroke="#ff9b18" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }}>
                        <LabelList dataKey="count" position="top" fill="var(--ink-muted)" fontSize={10} />
                      </Line>
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>
          </section>

          <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <Card className="min-w-0 p-3 shadow-sm sm:p-4 lg:col-span-7">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <PanelHeading icon={BarChart3} title="Tren Penjualan" />
                <div className="flex rounded-lg bg-surface-muted p-1">
                  {[7, 30, 90].map((days) => (
                    <button
                      key={days}
                      type="button"
                      aria-pressed={trendDays === days}
                      onClick={() => setTrendDays(days)}
                      className={`rounded-md px-2 py-1 text-[10px] font-semibold sm:px-2.5 ${
                        trendDays === days ? 'bg-blue-600 text-white shadow-sm' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {days} Hari
                    </button>
                  ))}
                </div>
              </div>
              <div className="h-56 min-w-0 sm:h-64">
                {data.trend.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-ink-muted">Belum ada data tren.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.trend} margin={{ top: 0, right: 10, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical stroke="var(--chart-grid)" />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: '#14254f', fontSize: 10, fontWeight: 600 }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: '#14254f', fontSize: 10, fontWeight: 600 }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                        width={34}
                        domain={[0, 'auto']}
                        tickCount={6}
                      />
                      <Legend
                        verticalAlign="top"
                        align="center"
                        height={26}
                        iconType="circle"
                        iconSize={8}
                        wrapperStyle={{ fontSize: 10, fontWeight: 600, color: '#14254f' }}
                      />
                      <Tooltip contentStyle={chartTooltipStyle} cursor={chartCursorFill} />
                      <Line type="linear" dataKey="installed" name="Penjualan (Pelanggan)" stroke="#0878ff" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 4 }} />
                      <Line type="linear" dataKey="requests" name="Pelanggan Baru" stroke="#10bf7a" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 4 }} />
                      <Line type="linear" dataKey="events" name="Event" stroke="#ff9417" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 4 }} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            <Card className="min-w-0 p-3 shadow-sm sm:p-4 lg:col-span-5">
              <PanelHeading icon={Filter} title="Pipeline Penjualan" href="/marketing-activities" />
              <div className="grid min-h-52 grid-cols-1 items-center gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="flex min-w-0 flex-col items-center gap-1.5 py-1">
                  {funnelStages.map((stage) => {
                    const share = pipelineTotal > 0 ? (stage.value / pipelineTotal) * 100 : 0
                    return (
                      <div
                        key={stage.label}
                        className={`flex min-h-[50px] items-center justify-between gap-2 bg-gradient-to-r px-[10%] text-white shadow-sm ${stage.color}`}
                        style={{
                          width: `${stage.width}%`,
                          clipPath: `polygon(0 0, 100% 0, ${100 - stage.inset}% 100%, ${stage.inset}% 100%)`,
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2 text-[10px] font-semibold sm:text-xs">
                          <stage.icon className="h-5 w-5 shrink-0" />
                          <span className="truncate">{stage.label}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-sm font-extrabold leading-tight tabular-nums sm:text-base">{number(stage.value)}</span>
                          <span className="block text-[9px] leading-tight text-white/90">({percent(share)})</span>
                        </span>
                      </div>
                    )
                  })}
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-line pt-3 sm:min-w-32 sm:flex-col sm:justify-center sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0 sm:text-center">
                  <div>
                    <p className="text-[10px] font-semibold text-ink-muted">Rasio Closing</p>
                    <p className="mt-1 text-3xl font-extrabold leading-none tabular-nums text-ink">{percent(data.kpis.closingRate)}</p>
                    <p className="mt-1 text-[10px] text-ink-muted">({number(totalConvertedByTeam)} / {number(data.kpis.flyer)})</p>
                    {typeof data.kpis.changes.closingRatePoints === 'number' ? (
                      <p className={`mt-2 inline-flex items-center gap-1 text-xs font-bold ${
                        data.kpis.changes.closingRatePoints >= 0 ? 'text-emerald-500' : 'text-rose-500'
                      }`}>
                        <TrendingUp className="h-4 w-4" />
                        {data.kpis.changes.closingRatePoints >= 0 ? '+' : ''}
                        {data.kpis.changes.closingRatePoints.toLocaleString('id-ID', { maximumFractionDigits: 1 })} pp
                      </p>
                    ) : (
                      <p className="mt-2 text-[10px] text-ink-muted">Belum ada pembanding</p>
                    )}
                  </div>
                  <div className="flex h-12 w-20 items-end gap-1 sm:w-24" aria-label="Tren pemasangan harian">
                    {miniTrend.map((value, index) => (
                      <span
                        key={index}
                        className="flex-1 rounded-t-sm bg-sky-500/25"
                        style={{ height: value > 0 ? `${Math.max(8, (value / miniTrendMax) * 100)}%` : '0%' }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          </section>

          <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <Card className="min-w-0 overflow-hidden shadow-sm lg:col-span-12">
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-ink sm:text-base">
                    <Trophy className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    Kinerja Marketing
                  </h2>
                  <p className="mt-1 text-xs text-ink-muted">Ringkasan progres per marketing periode {data.period.label}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="rounded-full bg-surface-muted px-3 py-1 text-[10px] font-semibold text-ink-muted sm:text-xs">Target close</span>
                  <Link href="/marketing-activities" className="hidden items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 sm:inline-flex">
                    Lihat Detail <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left">
                  <thead>
                    <tr className="border-b border-line">
                      <th className="px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Nama Marketing</th>
                      <th className="px-4 py-2.5 text-center text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Progres</th>
                      <th className="px-4 py-2.5 text-center text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">Close</th>
                      <th className="px-4 py-2.5 text-center text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">On Process</th>
                      <th className="px-4 py-2.5 text-center text-[10px] font-semibold uppercase tracking-wide text-rose-600 dark:text-rose-400">Open</th>
                      <th className="px-4 py-2.5 text-center text-[10px] font-semibold uppercase tracking-wide text-ink">Total</th>
                      <th className="px-4 py-2.5 text-center text-[10px] font-semibold uppercase tracking-wide text-orange-600 dark:text-orange-400">Isolir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {performanceRows.map((row) => {
                      const progress = (row.close / data.kpis.targetPerMarketing) * 100
                      const progressColor = progress >= 75 ? 'bg-emerald-500' : progress >= 50 ? 'bg-amber-500' : 'bg-rose-500'
                      return (
                        <tr key={row.name} className="text-xs transition-colors hover:bg-surface-muted/60">
                          <td className="whitespace-nowrap px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[9px] font-bold text-blue-700 dark:bg-blue-500/20 dark:text-blue-200">
                              {initials(row.name) || <UserRound className="h-3.5 w-3.5" />}
                            </span>
                            <span className="font-semibold text-ink">{row.name}</span>
                          </div>
                          </td>
                          <td className="px-4 py-2.5 align-middle">
                            <div className="mx-auto w-full max-w-[110px]">
                              <div className="mb-1 text-right text-[10px] leading-none tabular-nums text-ink-muted">{Math.round(progress)}%</div>
                              <div className="h-1 w-full overflow-hidden rounded-full bg-surface-muted">
                                <div className={`h-1 rounded-full ${progressColor}`} style={{ width: `${Math.min(progress, 100)}%` }} />
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-center">
                            <span className="inline-flex min-w-8 justify-center rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-bold tabular-nums text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">{number(row.close)}</span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-center">
                            <span className="inline-flex min-w-8 justify-center rounded-full bg-blue-100 px-2 py-1 text-[11px] font-bold tabular-nums text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">{number(row.on_progress)}</span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-center">
                            <span className="inline-flex min-w-8 justify-center rounded-full bg-rose-100 px-2 py-1 text-[11px] font-bold tabular-nums text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{number(row.open)}</span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-center font-bold tabular-nums text-ink">{number(row.count)}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-center">
                            <Link
                              href={`/isolir?marketing=${encodeURIComponent(row.name)}&status=OPEN`}
                              title={`Lihat isolir untuk ${row.name}`}
                              className="inline-flex min-w-8 justify-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold tabular-nums text-amber-700 hover:bg-amber-100 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
                            >
                              {number(row.isolir)}
                            </Link>
                          </td>
                        </tr>
                      )
                    })}
                    {performanceRows.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-ink-muted">Belum ada data marketing untuk periode ini.</td></tr>
                    )}
                  </tbody>
                  {performanceRows.length > 0 && (
                    <tfoot className="border-t border-line bg-surface-muted/60 font-bold text-ink">
                      <tr className="text-xs">
                        <td className="whitespace-nowrap px-4 py-3">TOTAL</td>
                        <td className="px-4 py-3" />
                        <td className="whitespace-nowrap px-4 py-3 text-center tabular-nums text-emerald-600 dark:text-emerald-400">{number(performanceTotals.close)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-center tabular-nums text-blue-600 dark:text-blue-400">{number(performanceTotals.onProgress)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-center tabular-nums text-rose-600 dark:text-rose-400">{number(performanceTotals.open)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-center tabular-nums">{number(performanceTotals.count)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-center tabular-nums text-orange-600 dark:text-orange-400">{number(performanceTotals.isolir)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </Card>

            <Card className="min-w-0 p-3 shadow-sm sm:p-4 lg:col-span-5">
              <PanelHeading icon={CalendarDays} title="Performa Event" href="/marketing-activities" />
              {data.eventActivities.length === 0 ? (
                <div className="flex min-h-44 flex-col items-center justify-center rounded-xl bg-surface-muted px-4 text-center">
                  <CalendarDays className="mb-2 h-8 w-8 text-violet-500" />
                  <p className="text-sm font-semibold text-ink">Belum ada laporan event</p>
                  <p className="mt-1 text-xs text-ink-muted">Laporan event marketing akan tampil di sini.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {data.eventActivities.map((item) => (
                    <div key={item.id} className="rounded-xl border border-line bg-surface-muted/40 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="line-clamp-2 text-xs font-bold text-ink">{item.title || 'Aktivitas event'}</p>
                          <p className="mt-1 truncate text-[10px] text-ink-muted">{item.area || item.name}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-violet-100 px-2 py-1 text-[10px] font-bold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                          {number(item.count)} event
                        </span>
                      </div>
                      <p className="mt-2 text-[10px] text-ink-muted">{item.name} · {dateLabel(item.date)}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="min-w-0 p-3 shadow-sm sm:p-4 lg:col-span-7">
              <PanelHeading icon={Activity} title="Aktivitas Terbaru" href="/marketing-activities" linkLabel="Lihat Semua" />
              {data.recentActivities.length === 0 ? (
                <div className="flex min-h-44 items-center justify-center text-center text-sm text-ink-muted">Belum ada aktivitas pada periode ini.</div>
              ) : (
                <div className="relative space-y-0 before:absolute before:bottom-3 before:left-[7px] before:top-3 before:w-px before:bg-line">
                  {data.recentActivities.slice(0, 5).map((item, index) => (
                    <div key={item.id} className="relative flex gap-3 py-2.5 first:pt-1">
                      <span className={`relative z-10 mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-surface ${index === 0 ? 'bg-emerald-500' : index === 1 ? 'bg-blue-500' : 'bg-violet-500'}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 flex-1 text-xs font-semibold leading-snug text-ink">{item.title || 'Laporan aktivitas'}</p>
                          <span className="shrink-0 text-[10px] tabular-nums text-ink-muted">{dateLabel(item.date)}</span>
                        </div>
                        <p className="mt-1 truncate text-[10px] text-ink-muted">{item.name}{item.area ? ` · ${item.area}` : ''}</p>
                        <p className="mt-1 text-[10px] text-ink-muted">
                          Flyer {number(item.flyer)} · Database {number(item.database)} · Event {number(item.events)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </section>

          <section className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(260px,auto)_auto]">
            <div className="flex min-w-0 items-start gap-3 rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-50 to-indigo-50 p-3 dark:border-blue-900/50 dark:from-blue-950/40 dark:to-indigo-950/30 sm:p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white"><BarChart3 className="h-5 w-5" /></span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-blue-900 dark:text-blue-100">Ringkasan Eksekutif</p>
                <p className="mt-1 text-[11px] leading-relaxed text-blue-800 dark:text-blue-200">
                  Pada {data.period.label}, tim marketing mencatat {number(totalRequested)} PSB dari target {number(data.kpis.targetTotal)}
                  ({percent(data.kpis.targetAchievement)}), serta {number(data.kpis.installed)} PSB terpasang
                  {data.kpis.events > 0 ? ` dan ${number(data.kpis.events)} event dari laporan aktivitas.` : '.'}
                </p>
              </div>
            </div>
            <div className={`flex items-start gap-3 rounded-2xl border p-3 sm:p-4 ${
              data.kpis.installationQueue > 0
                ? 'border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30'
                : 'border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30'
            }`}>
              {data.kpis.installationQueue > 0
                ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                : <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />}
              <div className="min-w-0">
                <p className={`text-xs font-bold ${data.kpis.installationQueue > 0 ? 'text-amber-800 dark:text-amber-200' : 'text-emerald-800 dark:text-emerald-200'}`}>
                  {data.kpis.installationQueue > 0 ? 'Perlu Tindak Lanjut' : 'Antrian Terkendali'}
                </p>
                <p className={`mt-1 text-[10px] leading-relaxed ${data.kpis.installationQueue > 0 ? 'text-amber-800 dark:text-amber-200' : 'text-emerald-700 dark:text-emerald-300'}`}>
                  {number(data.kpis.installationQueue)} permohonan belum terpasang pada periode ini.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => exportTeamCsv(data)}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Download className="h-4 w-4" /> Export Laporan <ChevronDown className="h-4 w-4" />
            </button>
          </section>

          <p className="text-right text-[10px] text-ink-muted">
            Data diperbarui {new Date(data.generatedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB
          </p>
        </>
      )}
    </div>
  )
}
