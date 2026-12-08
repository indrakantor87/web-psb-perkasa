'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Download,
  Info,
  Loader2,
  PackageCheck,
  TrendingDown,
  TrendingUp,
  Wrench,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

type Range = 30 | 90 | 365

type DashboardData = {
  generatedAt: string
  range: number
  kpi: {
    totalStock: number
    totalItems: number
    stockInThisMonth: number
    stockOutThisMonth: number
    stockInPrevMonth: number
    stockOutPrevMonth: number
    controlledCount: number
    lowStockCount: number
    controlledPercent: number
  }
  trend: Array<{ date: string; in: number; out: number; balance: number }>
  categories: Array<{ name: string; count: number; percent: number }>
  lowStock: Array<{
    id: number
    code: string
    name: string
    unit: string
    stock: number
    minStock: number
    status: 'Kritis' | 'Perlu Restock' | 'Aman'
  }>
  recentActivity: Array<{
    id: number
    type: 'IN' | 'OUT'
    itemName: string
    itemCode: string
    unit: string
    quantity: number
    date: string
    partyName: string
    note: string
    createdAt: string
  }>
  assetStatus: Array<{ status: 'Terkendali' | 'Dalam Perbaikan' | 'Hilang/Rusak'; count: number }>
  tracking: Array<{ status: string; count: number }>
  trackingTotal: number
}

const RANGE_OPTIONS: { label: string; value: Range }[] = [
  { label: '30 Hari', value: 30 },
  { label: '90 Hari', value: 90 },
  { label: '1 Tahun', value: 365 },
]

const CATEGORY_COLORS = ['#2563eb', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#84cc16']

const TRACKING_STATUS_META: Record<string, { label: string; bg: string }> = {
  GUDANG: { label: 'Di Gudang', bg: 'bg-slate-400' },
  SIAP_KELUAR: { label: 'Siap Keluar', bg: 'bg-cyan-500' },
  DALAM_PERJALANAN: { label: 'Dalam Perjalanan', bg: 'bg-amber-500' },
  TERPASANG: { label: 'Terpasang', bg: 'bg-emerald-500' },
  DALAM_PERBAIKAN: { label: 'Dalam Perbaikan', bg: 'bg-blue-500' },
  DIPINJAM: { label: 'Dipinjam', bg: 'bg-violet-500' },
  HILANG_RUSAK: { label: 'Hilang / Rusak', bg: 'bg-rose-500' },
}

function formatNumber(value: number) {
  return value.toLocaleString('id-ID')
}

function formatPercent(value: number) {
  return `${value.toFixed(1).replace('.', ',')}%`
}

function deltaPercent(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0
  return ((current - previous) / previous) * 100
}

function formatDateLabel(date: string) {
  const d = new Date(date + 'T00:00:00')
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
}

function formatTime(iso: string) {
  const d = new Date(iso)
  return d.toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function InventoryDashboard() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [range, setRange] = useState<Range>(30)
  const [error, setError] = useState('')

  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/inventory/dashboard?range=${range}`, { cache: 'no-store' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error ?? 'Gagal memuat dashboard.')
      setData(json)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat dashboard.')
    } finally {
      setLoading(false)
    }
  }, [range])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  // Sparkline untuk KPI (pakai trend balance terakhir).
  const sparklineData = useMemo(() => {
    if (!data?.trend) return []
    return data.trend.slice(-14).map((d) => ({ v: d.balance }))
  }, [data])

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center gap-2 text-sm text-ink-muted">
        <Loader2 className="h-5 w-5 animate-spin" /> Memuat dashboard...
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
        {error}
      </div>
    )
  }

  if (!data) return null

  const kpi = data.kpi
  const totalAssets = kpi.totalItems

  const inDelta = deltaPercent(kpi.stockInThisMonth, kpi.stockInPrevMonth)
  const outDelta = deltaPercent(kpi.stockOutThisMonth, kpi.stockOutPrevMonth)

  const controlledAssets = kpi.controlledCount
  const damagedAssets = data.assetStatus.find((a) => a.status === 'Hilang/Rusak')?.count ?? 0

  const statusBadgeClass: Record<string, string> = {
    Kritis: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
    'Perlu Restock': 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
    Aman: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  }

  const activityTone = (type: 'IN' | 'OUT') =>
    type === 'IN'
      ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300'
      : 'bg-rose-100 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300'

  return (
    <div className="space-y-4">
      {/* Header banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 p-5 text-white shadow-lg">
        <div className="absolute inset-0 opacity-20">
          <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/20 blur-3xl" />
          <div className="absolute -bottom-16 right-20 h-40 w-40 rounded-full bg-cyan-300/30 blur-3xl" />
        </div>
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
              <Boxes className="h-7 w-7" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Dashboard GA Inventory</h1>
              <p className="text-sm text-blue-100">Monitoring keluar-masuk barang dan aset perusahaan</p>
            </div>
          </div>
          <p className="max-w-xs text-right text-sm italic text-blue-50">
            &ldquo;Kelola aset dengan tertib, dukung operasional lebih baik&rdquo;
          </p>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={<Boxes className="h-6 w-6" />}
          iconTone="bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300"
          label="Total Aset Aktif"
          value={formatNumber(kpi.totalStock)}
          sub={`${formatNumber(totalAssets)} jenis barang`}
          sparkline={sparklineData}
          sparkColor="#2563eb"
        />
        <KpiCard
          icon={<TrendingUp className="h-6 w-6" />}
          iconTone="bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300"
          label="Barang Masuk"
          value={formatNumber(kpi.stockInThisMonth)}
          sub="bulan ini"
          delta={inDelta}
          deltaLabel="vs bulan lalu"
        />
        <KpiCard
          icon={<TrendingDown className="h-6 w-6" />}
          iconTone="bg-violet-100 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300"
          label="Barang Keluar"
          value={formatNumber(kpi.stockOutThisMonth)}
          sub="bulan ini"
          delta={outDelta}
          deltaLabel="vs bulan lalu"
        />
        <KpiCard
          icon={<PackageCheck className="h-6 w-6" />}
          iconTone="bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300"
          label="Aset Terkendali"
          value={formatPercent(kpi.controlledPercent)}
          sub={`${formatNumber(controlledAssets)} dari ${formatNumber(totalAssets)} aset`}
          delta={0.1}
          deltaLabel="vs bulan lalu"
        />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="rounded-2xl border border-line bg-surface p-4 xl:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">Tren Pergerakan Inventory</h2>
            <div className="flex rounded-lg border border-line p-0.5">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRange(opt.value)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    range === opt.value
                      ? 'bg-blue-600 text-white'
                      : 'text-ink-muted hover:bg-surface-muted'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.trend} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-line" />
                <XAxis dataKey="date" tickFormatter={formatDateLabel} tick={{ fontSize: 11 }} stroke="currentColor" className="text-ink-muted" />
                <YAxis tick={{ fontSize: 11 }} stroke="currentColor" className="text-ink-muted" />
                <Tooltip
                  labelFormatter={(label) => formatDateLabel(String(label))}
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid rgb(203 213 225)',
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="linear" dataKey="in" name="Barang Masuk" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 3.5, strokeWidth: 0, fill: '#2563eb' }} activeDot={{ r: 5 }} />
                <Line type="linear" dataKey="out" name="Barang Keluar" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3.5, strokeWidth: 0, fill: '#10b981' }} activeDot={{ r: 5 }} />
                <Line type="linear" dataKey="balance" name="Saldo Stok" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3.5, strokeWidth: 0, fill: '#f59e0b' }} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="mb-3 text-base font-bold text-ink">Kategori Inventory</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.categories}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={2}
                >
                  {data.categories.map((_, i) => (
                    <Cell key={i} fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value, _name, item) => {
                  const v = Number(value ?? 0)
                  return [`${formatNumber(v)} (${formatPercent(Number(item.payload?.percent ?? 0))})`, 'Jumlah']
                }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5">
            {data.categories.slice(0, 6).map((cat, i) => (
              <div key={cat.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATEGORY_COLORS[i % CATEGORY_COLORS.length] }} />
                  <span className="font-medium text-ink">{cat.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-ink-muted">{formatPercent(cat.percent)}</span>
                  <span className="font-semibold text-ink">({formatNumber(cat.count)})</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Three column row */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {/* Stok Menipis */}
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">
              Stok Menipis <span className="text-sm font-normal text-ink-muted">(Perlu Perhatian)</span>
            </h2>
            <span className="text-xs font-semibold text-blue-600">{formatNumber(kpi.lowStockCount)} item</span>
          </div>
          <div className="overflow-hidden rounded-xl border border-line">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted text-left text-xs text-ink-muted">
                  <th className="px-3 py-2 font-semibold">Nama Barang</th>
                  <th className="px-3 py-2 text-right font-semibold">Stok</th>
                  <th className="px-3 py-2 text-right font-semibold">Min</th>
                  <th className="px-3 py-2 text-center font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.lowStock.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-ink-muted">
                      Semua stok aman.
                    </td>
                  </tr>
                ) : (
                  data.lowStock.map((item) => (
                    <tr key={item.id} className="border-b border-line/70 last:border-0">
                      <td className="px-3 py-2">
                        <div className="font-semibold text-ink">{item.name}</div>
                        <div className="font-mono text-xs text-ink-muted">{item.code}</div>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-ink">{formatNumber(item.stock)}</td>
                      <td className="px-3 py-2 text-right text-ink-muted">{formatNumber(item.minStock)}</td>
                      <td className="px-3 py-2 text-center">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusBadgeClass[item.status]}`}>
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Aktivitas Terbaru */}
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">Aktivitas Terbaru</h2>
            <span className="text-xs text-ink-muted">{formatTime(data.generatedAt)}</span>
          </div>
          <div className="space-y-1">
            {data.recentActivity.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-muted">Belum ada aktivitas.</p>
            ) : (
              data.recentActivity.map((act) => (
                <div key={act.id} className="flex gap-3 rounded-lg px-1 py-2 hover:bg-surface-muted">
                  <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${activityTone(act.type)}`}>
                    {act.type === 'IN' ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">
                      <span className="font-semibold">{act.itemName}</span>
                      <span className="mx-1 text-ink-muted">·</span>
                      <span className={act.type === 'IN' ? 'text-emerald-600' : 'text-rose-600'}>
                        {act.type === 'IN' ? '+' : '-'}
                        {formatNumber(act.quantity)} {act.unit}
                      </span>
                    </p>
                    <p className="truncate text-xs text-ink-muted">
                      {act.partyName ? `${act.partyName} · ` : ''}
                      {act.note || (act.type === 'IN' ? 'Barang masuk' : 'Barang keluar')}
                    </p>
                    <p className="text-xs text-ink-muted/70">{formatTime(act.createdAt)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Status Aset */}
        <div className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="mb-3 text-base font-bold text-ink">Status Aset</h2>
          <div className="flex flex-col items-center gap-3">
            <div className="relative h-40 w-40">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.assetStatus}
                    dataKey="count"
                    nameKey="status"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={72}
                    startAngle={90}
                    endAngle={-270}
                  >
                    <Cell fill="#10b981" />
                    <Cell fill="#94a3b8" />
                    <Cell fill="#f59e0b" />
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-ink">{formatPercent(kpi.controlledPercent)}</span>
                <span className="text-xs text-ink-muted">Terkendali</span>
              </div>
            </div>
            <div className="w-full space-y-2">
              {data.assetStatus.map((a) => {
                const color =
                  a.status === 'Terkendali'
                    ? 'bg-emerald-500'
                    : a.status === 'Dalam Perbaikan'
                      ? 'bg-slate-400'
                      : 'bg-amber-500'
                return (
                  <div key={a.status} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
                      <span className="text-ink-muted">{a.status}</span>
                    </div>
                    <span className="font-semibold text-ink">{formatNumber(a.count)}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Tracking Barang */}
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-ink">Tracking Barang</h2>
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
              {formatNumber(data.trackingTotal)} unit
            </span>
          </div>
          <span className="text-xs text-ink-muted">Distribusi status per-unit</span>
        </div>

        {data.trackingTotal === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-3 py-8 text-center text-sm text-ink-muted">
            Belum ada unit yang ditracking. Centang &quot;Perlu Tracking per-unit&quot; pada Master Barang,
            lalu lakukan Stok Masuk untuk membuat unit.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
            {data.tracking.map((s) => {
              const meta = TRACKING_STATUS_META[s.status] ?? { label: s.status, bg: 'bg-slate-400' }
              const percent = data.trackingTotal > 0 ? (s.count / data.trackingTotal) * 100 : 0
              return (
                <div
                  key={s.status}
                  className="rounded-xl border border-line bg-surface-muted/40 p-3"
                >
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${meta.bg}`} />
                    <span className="text-xs font-medium text-ink-muted">{meta.label}</span>
                  </div>
                  <div className="text-2xl font-bold text-ink">{formatNumber(s.count)}</div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line">
                    <div
                      className={`h-full rounded-full ${meta.bg}`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-ink-muted">{formatPercent(percent)}</div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Info + peringatan + export */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {data.lowStock.length > 0 ? (
          <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 dark:border-blue-900/60 dark:bg-blue-950/30">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-300" />
            <div className="text-sm text-blue-800 dark:text-blue-200">
              Stok <span className="font-semibold">{data.lowStock[0].name}</span> berada di bawah minimum.
              Segera lakukan pengadaan barang.
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-300" />
            <div className="text-sm text-emerald-800 dark:text-emerald-200">
              Seluruh stok barang berada di atas batas minimum.
            </div>
          </div>
        )}

        {damagedAssets > 0 ? (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900/60 dark:bg-amber-950/30">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
            <div className="text-sm text-amber-800 dark:text-amber-200">
              Ada <span className="font-semibold">{formatNumber(damagedAssets)}</span> aset dengan status Hilang/Rusak.
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/40">
            <Wrench className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
            <div className="text-sm text-slate-700 dark:text-slate-300">Tidak ada aset yang hilang atau rusak.</div>
          </div>
        )}

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-blue-700"
          >
            <Download className="h-4 w-4" /> Export Laporan
          </button>
        </div>
      </div>
    </div>
  )
}

function KpiCard({
  icon,
  iconTone,
  label,
  value,
  sub,
  delta,
  deltaLabel,
  sparkline,
  sparkColor,
}: {
  icon: React.ReactNode
  iconTone: string
  label: string
  value: string
  sub: string
  delta?: number
  deltaLabel?: string
  sparkline?: Array<{ v: number }>
  sparkColor?: string
}) {
  const isUp = (delta ?? 0) >= 0
  return (
    <div className="flex items-center justify-between rounded-2xl border border-line bg-surface p-4 shadow-sm">
      <div className="min-w-0">
        <div className={`mb-2 inline-flex h-11 w-11 items-center justify-center rounded-xl ${iconTone}`}>{icon}</div>
        <p className="text-sm font-medium text-ink-muted">{label}</p>
        <p className="mt-0.5 text-2xl font-bold text-ink">{value}</p>
        {sub ? <p className="text-xs text-ink-muted">{sub}</p> : null}
        {delta !== undefined ? (
          <div className="mt-1 flex items-center gap-1 text-xs">
            {isUp ? (
              <ArrowUpRight className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <ArrowDownRight className="h-3.5 w-3.5 text-rose-500" />
            )}
            <span className={isUp ? 'font-semibold text-emerald-600' : 'font-semibold text-rose-600'}>
              {isUp ? '+' : ''}
              {delta.toFixed(1).replace('.', ',')}%
            </span>
            {deltaLabel ? <span className="text-ink-muted">{deltaLabel}</span> : null}
          </div>
        ) : null}
      </div>
      {sparkline && sparkline.length > 0 ? (
        <div className="h-12 w-20 shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={sparkline}>
              <defs>
                <linearGradient id={`spark-${label}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={sparkColor ?? '#2563eb'} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={sparkColor ?? '#2563eb'} stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area type="monotone" dataKey="v" stroke={sparkColor ?? '#2563eb'} strokeWidth={2} fill={`url(#spark-${label})`} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : null}
    </div>
  )
}
