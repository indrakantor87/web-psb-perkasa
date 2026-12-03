'use client'

import Link from 'next/link'
import { memo, useMemo, useState } from 'react'
import {
  Users, Wrench, Trash2, MessageCircle, TrendingUp, TrendingDown,
  AlertTriangle, Lightbulb, Download, ChevronRight,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { Card } from '@/components/ui/Card'
import { chartAxisTick, chartCursorFill, chartTooltipStyle } from '@/components/ui/chart'

export type CsStats = {
  totalPsb: number
  antrianPemasangan: number
  totalDismantle: number
  chatPelanggan: number
  deltas: { psb: number; antrian: number; dismantle: number; chat: number }
  activityTrend: Array<{ label: string; chat: number; psb: number; dismantle: number }>
  problemCategories: Array<{ name: string; value: number; color: string }>
  workStatus: Array<{ label: string; count: number; percent: number; color: string }>
  recentActivities: Array<{ time: string; text: string; color: string }>
  periodLabel: string
}

const TREND_COLORS = {
  chat: '#3b82f6',
  psb: '#10b981',
  dismantle: '#a855f7',
}

function DeltaBadge({ value }: { value: number }) {
  const positive = value >= 0
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
        positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
      }`}
    >
      {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {positive ? '+' : ''}
      {value.toFixed(1)}%
    </span>
  )
}

const KpiCard = memo(function KpiCard({
  label,
  value,
  icon: Icon,
  iconBg,
  iconColor,
  delta,
  spark,
  sparkColor,
}: {
  label: string
  value: number
  icon: React.ElementType
  iconBg: string
  iconColor: string
  delta: number
  spark: number[]
  sparkColor: string
}) {
  const sparkData = spark.map((v, i) => ({ i, v }))
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${iconBg} ${iconColor}`}>
          <Icon className="h-5 w-5" />
        </div>
        <DeltaBadge value={delta} />
      </div>
      <div className="mt-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</div>
        <div className="mt-1 text-3xl font-bold tabular-nums tracking-tight text-ink">
          {value.toLocaleString('id-ID')}
        </div>
      </div>
      <div className="mt-3 h-8 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={sparkData} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={`spark-${label}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={sparkColor} stopOpacity={0.35} />
                <stop offset="100%" stopColor={sparkColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey="v"
              stroke={sparkColor}
              strokeWidth={2}
              fill={`url(#spark-${label})`}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 text-[11px] text-ink-muted">vs bulan lalu</div>
    </Card>
  )
})

export const CsDashboard = memo(function CsDashboard({ stats }: { stats: CsStats }) {
  const [trendRange, setTrendRange] = useState<'7' | '30' | '90'>('7')
  const visibleTrend = useMemo(
    () => stats.activityTrend.slice(-Number(trendRange)),
    [stats.activityTrend, trendRange],
  )

  const psbSpark = useMemo(
    () => stats.activityTrend.slice(-7).map((d) => d.psb),
    [stats.activityTrend]
  )
  const antrianSpark = useMemo(
    () => stats.activityTrend.slice(-7).map((d) => d.chat),
    [stats.activityTrend]
  )
  const dismantleSpark = useMemo(
    () => stats.activityTrend.slice(-7).map((d) => d.dismantle),
    [stats.activityTrend]
  )
  const chatSpark = useMemo(
    () => stats.activityTrend.slice(-7).map((d) => d.chat),
    [stats.activityTrend]
  )

  const totalChat = stats.problemCategories.reduce((a, b) => a + b.value, 0)

  return (
    <div className="space-y-4">
      {/* Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 p-5 text-white sm:p-6">
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
              <MessageCircle className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Dashboard Customer Service</h2>
              <p className="mt-1 text-sm text-blue-100">Monitoring pelayanan pelanggan secara real-time</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-sm font-medium italic text-blue-100">&ldquo;Melayani Lebih Baik,</p>
            <p className="text-sm font-medium italic text-blue-100">Bersama Perkasa Networks&rdquo;</p>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total PSB"
          value={stats.totalPsb}
          icon={Users}
          iconBg="bg-blue-50 dark:bg-blue-500/10"
          iconColor="text-blue-600 dark:text-blue-400"
          delta={stats.deltas.psb}
          spark={psbSpark}
          sparkColor="#3b82f6"
        />
        <KpiCard
          label="Antrian Pemasangan"
          value={stats.antrianPemasangan}
          icon={Wrench}
          iconBg="bg-emerald-50 dark:bg-emerald-500/10"
          iconColor="text-emerald-600 dark:text-emerald-400"
          delta={stats.deltas.antrian}
          spark={antrianSpark}
          sparkColor="#10b981"
        />
        <KpiCard
          label="Total Dismantle"
          value={stats.totalDismantle}
          icon={Trash2}
          iconBg="bg-purple-50 dark:bg-purple-500/10"
          iconColor="text-purple-600 dark:text-purple-400"
          delta={stats.deltas.dismantle}
          spark={dismantleSpark}
          sparkColor="#a855f7"
        />
        <KpiCard
          label="Chat Pelanggan"
          value={stats.chatPelanggan}
          icon={MessageCircle}
          iconBg="bg-amber-50 dark:bg-amber-500/10"
          iconColor="text-amber-600 dark:text-amber-400"
          delta={stats.deltas.chat}
          spark={chatSpark}
          sparkColor="#f59e0b"
        />
      </div>

      {/* Tren Aktivitas */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-5 sm:p-6 lg:col-span-3">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-ink">Tren Aktivitas CS</h3>
              <p className="text-sm text-ink-muted">Periode {stats.periodLabel}</p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-surface-muted p-1">
              {(['7', '30', '90'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setTrendRange(r)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    trendRange === r
                      ? 'bg-blue-600 text-white shadow'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {r} Hari
                </button>
              ))}
            </div>
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: TREND_COLORS.chat }} />
              Chat Masuk
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: TREND_COLORS.psb }} />
              PSB
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: TREND_COLORS.dismantle }} />
              Dismantle
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={visibleTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
                <XAxis dataKey="label" tick={chartAxisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} tick={chartAxisTick} axisLine={false} tickLine={false} width={32} />
                <Tooltip contentStyle={chartTooltipStyle} cursor={chartCursorFill} />
                <Line type="monotone" dataKey="chat" name="Chat Masuk" stroke={TREND_COLORS.chat} strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
                <Line type="monotone" dataKey="psb" name="PSB" stroke={TREND_COLORS.psb} strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
                <Line type="monotone" dataKey="dismantle" name="Dismantle" stroke={TREND_COLORS.dismantle} strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Kategori + Status + Aktivitas */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Kategori Chat */}
        <Card className="p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-semibold text-ink">Kategori Chat Pelanggan</h3>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative h-36 w-36 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.problemCategories.length ? stats.problemCategories : [{ name: '-', value: 1, color: '#e5e7eb' }]}
                    dataKey="value"
                    innerRadius={42}
                    outerRadius={66}
                    paddingAngle={2}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {stats.problemCategories.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [Number(value ?? 0), String(name ?? '')]}
                    contentStyle={chartTooltipStyle}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className="text-2xl font-bold tabular-nums text-ink">{totalChat}</div>
                <div className="text-[10px] text-ink-muted">Total Chat</div>
              </div>
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              {stats.problemCategories.length === 0 && (
                <div className="text-sm italic text-ink-muted">Belum ada data</div>
              )}
              {stats.problemCategories.map((c) => {
                const pct = totalChat > 0 ? (c.value / totalChat) * 100 : 0
                return (
                  <div key={c.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-ink-muted">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="font-semibold tabular-nums text-ink">{pct.toFixed(1)}%</span>
                  </div>
                )
              })}
            </div>
          </div>
        </Card>

        {/* Status Pekerjaan */}
        <Card className="p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-semibold text-ink">Status Pekerjaan</h3>
          </div>
          <div className="space-y-3">
            {stats.workStatus.map((s) => (
              <div key={s.label}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-ink-muted">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                    {s.label}
                  </span>
                  <span className="font-semibold tabular-nums text-ink">{s.count}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-2 rounded-full transition-all"
                    style={{ width: `${Math.min(s.percent, 100)}%`, background: s.color }}
                  />
                </div>
              </div>
            ))}
            {stats.workStatus.length === 0 && (
              <div className="text-sm italic text-ink-muted">Belum ada data</div>
            )}
          </div>
        </Card>

        {/* Aktivitas Terbaru */}
        <Card className="p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-semibold text-ink">Aktivitas Terbaru</h3>
          </div>
          <div className="space-y-3">
            {stats.recentActivities.map((a, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="mt-0.5 flex flex-col items-center">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: a.color }} />
                  {i < stats.recentActivities.length - 1 && (
                    <span className="mt-1 w-px flex-1 bg-line" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium tabular-nums text-ink-muted">{a.time}</div>
                  <div className="text-sm text-ink">{a.text}</div>
                </div>
              </div>
            ))}
            {stats.recentActivities.length === 0 && (
              <div className="text-sm italic text-ink-muted">Belum ada aktivitas</div>
            )}
          </div>
        </Card>
      </div>

      {/* Ringkasan + Perhatian + Export */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-5 dark:border-blue-500/20 dark:bg-blue-500/10">
          <div className="flex items-start gap-3">
            <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
            <div>
              <h4 className="text-sm font-semibold text-ink">Ringkasan Eksekutif</h4>
              <p className="mt-1 text-sm text-ink-muted">
                Kinerja layanan pelanggan periode ini mencatat total{' '}
                <span className="font-semibold text-ink">{stats.chatPelanggan.toLocaleString('id-ID')}</span> interaksi
                pelanggan.
              </p>
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-5 dark:border-amber-500/20 dark:bg-amber-500/10">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <h4 className="text-sm font-semibold text-ink">Perhatian</h4>
              <p className="mt-1 text-sm text-ink-muted">
                {stats.antrianPemasangan > 0 ? (
                  <>
                    <span className="font-semibold text-ink">{stats.antrianPemasangan}</span> PSB masih dalam antrian
                    pemasangan.
                  </>
                ) : (
                  'Tidak ada antrian pemasangan yang tertunda.'
                )}
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-end">
          <Link
            href="/list"
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700"
          >
            <Download className="h-4 w-4" />
            Export Laporan
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  )
})
