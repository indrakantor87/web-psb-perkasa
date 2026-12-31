'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { clsx } from 'clsx'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { chartCursorFill, chartTooltipStyle } from '@/components/ui/chart'
import type { AnnualPlanDivisionCode } from '@/lib/annual-plan-divisions'

type MonitoringStatus = 'achieved' | 'warning' | 'below' | 'pending'

type MonitoringMonth = {
  month: number
  target: number
  actual: number
  budget: number
  status: MonitoringStatus
}

type MonitoringPayload = {
  year: number
  division: AnnualPlanDivisionCode
  meta: { label: string; kpiLabel: string; unit: string; kpiHint: string }
  annualTarget: number
  annualBudget: number
  months: MonitoringMonth[]
  totals: { target: number; actual: number; budget: number; achievementPct: number; remainingTarget: number }
  desa: { count: number; targetTotal: number }
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

const STATUS_META: Record<MonitoringStatus, { label: string; className: string }> = {
  achieved: {
    label: 'Tercapai',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  warning: {
    label: 'Mendekati',
    className: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300',
  },
  below: {
    label: 'Di bawah',
    className: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300',
  },
  pending: {
    label: 'Belum berjalan',
    className: 'border-line bg-surface-muted text-ink-muted',
  },
}

const formatNumber = (value: number) => new Intl.NumberFormat('id-ID').format(Number(value) || 0)
const formatRupiah = (value: number) => `Rp ${new Intl.NumberFormat('id-ID').format(Number(value) || 0)}`

export function AnnualPlanControlPanel({
  year,
  division,
  refreshKey = 0,
}: {
  year: number
  division: AnnualPlanDivisionCode
  refreshKey?: number
}) {
  const [data, setData] = useState<MonitoringPayload | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/annual-plan/monitoring?year=${year}&division=${division}`, {
        cache: 'no-store',
      })
      if (!res.ok) throw new Error('Gagal memuat data monitoring.')
      const payload = (await res.json()) as MonitoringPayload
      setData(payload)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data monitoring.')
      setData(null)
    } finally {
      setIsLoading(false)
    }
  }, [year, division])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  const chartData = useMemo(
    () =>
      (data?.months ?? []).map((row) => ({
        name: MONTH_LABELS[row.month - 1],
        Target: row.target,
        Realisasi: row.actual,
      })),
    [data]
  )

  if (isLoading) {
    return (
      <div className="inline-flex items-center gap-2 px-1 py-4 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin" />
        Memuat monitoring...
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{error}</span>
      </div>
    )
  }

  if (!data) return null

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface px-3 py-3">
          <span className="text-xs font-medium text-ink-muted">Total Target Bulanan</span>
          <p className="mt-1 text-lg font-semibold text-ink">{formatNumber(data.totals.target)}</p>
          <p className="mt-0.5 text-[11px] text-ink-muted">{data.meta.unit}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-3 py-3">
          <span className="text-xs font-medium text-ink-muted">Realisasi {data.meta.kpiLabel}</span>
          <p className="mt-1 text-lg font-semibold text-ink">{formatNumber(data.totals.actual)}</p>
          <p className="mt-0.5 text-[11px] text-ink-muted">{data.meta.unit}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-3 py-3">
          <span className="text-xs font-medium text-ink-muted">Pencapaian</span>
          <p
            className={clsx(
              'mt-1 text-lg font-semibold',
              data.totals.achievementPct >= 100
                ? 'text-emerald-600 dark:text-emerald-400'
                : data.totals.achievementPct >= 80
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-rose-600 dark:text-rose-400'
            )}
          >
            {formatNumber(data.totals.achievementPct)}%
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-3 py-3">
          <span className="text-xs font-medium text-ink-muted">Sisa Target</span>
          <p className="mt-1 text-lg font-semibold text-ink">{formatNumber(data.totals.remainingTarget)}</p>
          <p className="mt-0.5 text-[11px] text-ink-muted">{data.meta.unit}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted px-3 py-2.5 text-xs text-ink-muted">
        <span>
          Anggaran Tahunan {data.meta.label}:{' '}
          <span className="font-semibold text-ink">{formatRupiah(data.annualBudget)}</span>
        </span>
        <span>
          Total Rencana Anggaran Bulanan:{' '}
          <span className="font-semibold text-ink">{formatRupiah(data.totals.budget)}</span>
        </span>
      </div>

      <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <h3 className="text-base font-semibold text-ink">
          Grafik Target vs Realisasi {data.meta.label} {year}
        </h3>
        <p className="mt-1 text-sm text-ink-muted">{data.meta.kpiHint}</p>
        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={36} />
              <Tooltip contentStyle={chartTooltipStyle} cursor={chartCursorFill} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Target" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Line type="monotone" dataKey="Realisasi" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <h3 className="text-base font-semibold text-ink">Rincian Bulanan</h3>
          {data.division === 'PENJUALAN' && (
            <span className="text-xs text-ink-muted">
              {formatNumber(data.desa.count)} desa · target desa {formatNumber(data.desa.targetTotal)}
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                <th className="px-3 py-2 font-medium">Bulan</th>
                <th className="px-3 py-2 text-right font-medium">Target</th>
                <th className="px-3 py-2 text-right font-medium">Realisasi</th>
                <th className="px-3 py-2 text-right font-medium">Anggaran</th>
                <th className="px-3 py-2 text-right font-medium">Selisih</th>
                <th className="px-3 py-2 text-right font-medium">Capaian</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.months.map((row) => {
                const meta = STATUS_META[row.status]
                const pct = row.target > 0 ? Math.round((row.actual / row.target) * 100) : 0
                const diff = row.actual - row.target
                return (
                  <tr key={row.month} className="border-b border-line last:border-0">
                    <td className="px-3 py-2 font-medium text-ink">{MONTH_LABELS[row.month - 1]}</td>
                    <td className="px-3 py-2 text-right text-ink">{formatNumber(row.target)}</td>
                    <td className="px-3 py-2 text-right text-ink">{formatNumber(row.actual)}</td>
                    <td className="px-3 py-2 text-right text-ink-muted">{formatRupiah(row.budget)}</td>
                    <td
                      className={clsx(
                        'px-3 py-2 text-right',
                        diff < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {diff > 0 ? `+${formatNumber(diff)}` : formatNumber(diff)}
                    </td>
                    <td className="px-3 py-2 text-right text-ink">{row.target > 0 ? `${pct}%` : '-'}</td>
                    <td className="px-3 py-2">
                      <span className={clsx('inline-flex rounded-full border px-2 py-0.5 text-xs font-medium', meta.className)}>
                        {meta.label}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
