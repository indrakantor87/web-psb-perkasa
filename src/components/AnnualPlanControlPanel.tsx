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

type BudgetStatus = 'sesuai' | 'mendekati' | 'diBawah' | 'over' | 'pending'

type BudgetMonth = {
  month: number
  plan: number
  actual: number
  diff: number
  absorptionPct: number
  status: BudgetStatus
  isElapsed: boolean
}

type BudgetProgram = {
  program: string
  volume: string | null
  actualVolume: string | null
  plan: number
  actual: number
  remaining: number
  absorptionPct: number
  status: BudgetStatus
}

type BudgetSummary = {
  planYear: number
  actualYear: number
  remaining: number
  absorptionPct: number
  planToDate: number
  actualToDate: number
  status: BudgetStatus
  months: BudgetMonth[]
  programs: BudgetProgram[]
}

type MonitoringPayload = {
  year: number
  division: AnnualPlanDivisionCode
  meta: { label: string; kpiLabel: string; unit: string; kpiHint: string; direction: 'up' | 'down' }
  annualTarget: number
  annualBudget: number
  months: MonitoringMonth[]
  totals: { target: number; actual: number; budget: number; achievementPct: number; remainingTarget: number }
  desa: { count: number; targetTotal: number }
  budget: BudgetSummary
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

const BUDGET_STATUS_META: Record<BudgetStatus, { label: string; className: string }> = {
  sesuai: {
    label: 'Sesuai',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  mendekati: {
    label: 'Mendekati',
    className: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300',
  },
  diBawah: {
    label: 'Di bawah',
    className: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300',
  },
  over: {
    label: 'Over',
    className: 'border-red-300 bg-red-100 text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300',
  },
  pending: {
    label: 'Belum berjalan',
    className: 'border-line bg-surface-muted text-ink-muted',
  },
}

const formatNumber = (value: number) => new Intl.NumberFormat('id-ID').format(Number(value) || 0)
const formatRupiah = (value: number) => `Rp ${new Intl.NumberFormat('id-ID').format(Number(value) || 0)}`

/** Angka KPI desimal (mis. rasio %) dibulatkan 2 desimal; satuan lain bilangan bulat. */
const formatMetric = (value: number, unit: string) =>
  unit === '%'
    ? new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(value) || 0)
    : formatNumber(value)

/** Angka KPI dengan satuan menempel (mis. "5%"); satuan non-persen tidak ditampilkan. */
const formatMetricCell = (value: number, unit: string) =>
  unit === '%' ? `${formatMetric(value, unit)}%` : formatMetric(value, unit)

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

  const budget = data.budget
  const overallBudgetStatus = BUDGET_STATUS_META[budget.status]

  return (
    <section className="space-y-6">
      {/* ------------------------------------------------------------------ */}
      {/* Section A — KPI                                                     */}
      {/* ------------------------------------------------------------------ */}
      <div className="space-y-4">
        <div>
          <h3 className="text-base font-semibold text-ink">KPI — Target vs Realisasi {data.meta.kpiLabel}</h3>
          <p className="mt-1 text-sm text-ink-muted">{data.meta.kpiHint}</p>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-line bg-surface px-3 py-3">
            <span className="text-xs font-medium text-ink-muted">Total Target Bulanan</span>
            <p className="mt-1 text-lg font-semibold text-ink">{formatMetric(data.totals.target, data.meta.unit)}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{data.meta.unit}</p>
          </div>
          <div className="rounded-xl border border-line bg-surface px-3 py-3">
            <span className="text-xs font-medium text-ink-muted">Realisasi {data.meta.kpiLabel}</span>
            <p className="mt-1 text-lg font-semibold text-ink">{formatMetric(data.totals.actual, data.meta.unit)}</p>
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
            <p className="mt-1 text-lg font-semibold text-ink">{formatMetric(data.totals.remainingTarget, data.meta.unit)}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{data.meta.unit}</p>
          </div>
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
                <YAxis allowDecimals={data.meta.unit === '%'} tickLine={false} axisLine={false} fontSize={12} width={36} />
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
            <h3 className="text-base font-semibold text-ink">Rincian Bulanan KPI</h3>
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
                  <th className="px-3 py-2 text-right font-medium">Selisih</th>
                  <th className="px-3 py-2 text-right font-medium">Capaian</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.months.map((row) => {
                  const meta = STATUS_META[row.status]
                  const isDown = data.meta.direction === 'down'
                  const diff = row.actual - row.target
                  const pct =
                    row.target > 0
                      ? isDown
                        ? row.actual <= row.target
                          ? 100
                          : Math.round((row.target / row.actual) * 100)
                        : Math.round((row.actual / row.target) * 100)
                      : 0
                  const diffGood = isDown ? diff <= 0 : diff >= 0
                  return (
                    <tr key={row.month} className="border-b border-line last:border-0">
                      <td className="px-3 py-2 font-medium text-ink">{MONTH_LABELS[row.month - 1]}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatMetricCell(row.target, data.meta.unit)}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatMetricCell(row.actual, data.meta.unit)}</td>
                      <td
                        className={clsx(
                          'px-3 py-2 text-right',
                          diffGood ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        )}
                      >
                        {diff > 0 ? `+${formatMetricCell(diff, data.meta.unit)}` : formatMetricCell(diff, data.meta.unit)}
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
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Section B — Anggaran                                                */}
      {/* ------------------------------------------------------------------ */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-ink">Anggaran — Rencana vs Realisasi</h3>
            <p className="mt-1 text-sm text-ink-muted">
              Realisasi anggaran {data.meta.label} berasal dari impor Excel atau input manual. Status diukur terhadap
              rencana s.d. bulan berjalan.
            </p>
          </div>
          <span
            className={clsx(
              'inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold',
              overallBudgetStatus.className
            )}
          >
            Status setahun: {overallBudgetStatus.label}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-line bg-surface px-3 py-3">
            <span className="text-xs font-medium text-ink-muted">Total Rencana</span>
            <p className="mt-1 text-lg font-semibold text-ink">{formatRupiah(budget.planYear)}</p>
          </div>
          <div className="rounded-xl border border-line bg-surface px-3 py-3">
            <span className="text-xs font-medium text-ink-muted">Total Realisasi</span>
            <p className="mt-1 text-lg font-semibold text-ink">{formatRupiah(budget.actualYear)}</p>
          </div>
          <div className="rounded-xl border border-line bg-surface px-3 py-3">
            <span className="text-xs font-medium text-ink-muted">% Serap</span>
            <p
              className={clsx(
                'mt-1 text-lg font-semibold',
                budget.absorptionPct >= 90 && budget.absorptionPct <= 110
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : budget.absorptionPct >= 70
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {formatNumber(budget.absorptionPct)}%
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              Rencana s.d. sekarang {formatRupiah(budget.planToDate)}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface px-3 py-3">
            <span className="text-xs font-medium text-ink-muted">Sisa Anggaran</span>
            <p
              className={clsx(
                'mt-1 text-lg font-semibold',
                budget.remaining < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ink'
              )}
            >
              {formatRupiah(budget.remaining)}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-surface">
          <div className="border-b border-line px-4 py-3">
            <h3 className="text-base font-semibold text-ink">Anggaran per Program/Kegiatan</h3>
          </div>
          {budget.programs.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-ink-muted">
              Belum ada rincian anggaran untuk {data.meta.label} tahun {year}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                    <th className="px-3 py-2 font-medium">#</th>
                    <th className="px-3 py-2 font-medium">Program / Kegiatan</th>
                    <th className="px-3 py-2 font-medium">QTT / Volume (rencana → realisasi)</th>
                    <th className="px-3 py-2 text-right font-medium">Rencana</th>
                    <th className="px-3 py-2 text-right font-medium">Realisasi</th>
                    <th className="px-3 py-2 text-right font-medium">Sisa</th>
                    <th className="px-3 py-2 text-right font-medium">%Serap</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {budget.programs.map((row, index) => {
                    const meta = BUDGET_STATUS_META[row.status]
                    return (
                      <tr key={`${row.program}-${index}`} className="border-b border-line last:border-0">
                        <td className="px-3 py-2 text-ink-muted">{index + 1}</td>
                        <td className="px-3 py-2 font-medium text-ink">{row.program}</td>
                        <td className="px-3 py-2 text-ink-muted">
                          {row.volume || '-'} → {row.actualVolume || '-'}
                        </td>
                        <td className="px-3 py-2 text-right text-ink">{formatRupiah(row.plan)}</td>
                        <td className="px-3 py-2 text-right text-ink">{formatRupiah(row.actual)}</td>
                        <td
                          className={clsx(
                            'px-3 py-2 text-right',
                            row.remaining < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ink-muted'
                          )}
                        >
                          {formatRupiah(row.remaining)}
                        </td>
                        <td className="px-3 py-2 text-right text-ink">{row.plan > 0 ? `${row.absorptionPct}%` : '-'}</td>
                        <td className="px-3 py-2">
                          <span className={clsx('inline-flex rounded-full border px-2 py-0.5 text-xs font-medium', meta.className)}>
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-surface-muted/40 font-semibold text-ink">
                    <td className="px-3 py-2" />
                    <td className="px-3 py-2" colSpan={2}>
                      Total
                    </td>
                    <td className="px-3 py-2 text-right">{formatRupiah(budget.planYear)}</td>
                    <td className="px-3 py-2 text-right">{formatRupiah(budget.actualYear)}</td>
                    <td className="px-3 py-2 text-right">{formatRupiah(budget.remaining)}</td>
                    <td className="px-3 py-2 text-right">{formatNumber(budget.absorptionPct)}%</td>
                    <td className="px-3 py-2" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-line bg-surface">
          <div className="border-b border-line px-4 py-3">
            <h3 className="text-base font-semibold text-ink">Realisasi Anggaran per Bulan</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                  <th className="px-3 py-2 font-medium">Bulan</th>
                  <th className="px-3 py-2 text-right font-medium">Rencana</th>
                  <th className="px-3 py-2 text-right font-medium">Realisasi</th>
                  <th className="px-3 py-2 text-right font-medium">Selisih</th>
                  <th className="px-3 py-2 text-right font-medium">%Serap</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {budget.months.map((row) => {
                  const meta = BUDGET_STATUS_META[row.status]
                  return (
                    <tr key={row.month} className="border-b border-line last:border-0">
                      <td className="px-3 py-2 font-medium text-ink">{MONTH_LABELS[row.month - 1]}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatRupiah(row.plan)}</td>
                      <td className="px-3 py-2 text-right text-ink">
                        {row.isElapsed ? formatRupiah(row.actual) : '—'}
                      </td>
                      <td
                        className={clsx(
                          'px-3 py-2 text-right',
                          !row.isElapsed
                            ? 'text-ink-muted'
                            : row.diff < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        )}
                      >
                        {row.isElapsed ? formatRupiah(row.diff) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right text-ink">
                        {row.isElapsed && row.plan > 0 ? `${row.absorptionPct}%` : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <span className={clsx('inline-flex rounded-full border px-2 py-0.5 text-xs font-medium', meta.className)}>
                          {meta.label}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-line bg-surface-muted/40 font-semibold text-ink">
                  <td className="px-3 py-2">Total</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(budget.planYear)}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(budget.actualYear)}</td>
                  <td
                    className={clsx(
                      'px-3 py-2 text-right',
                      budget.remaining < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ink'
                    )}
                  >
                    {formatRupiah(budget.actualYear - budget.planYear)}
                  </td>
                  <td className="px-3 py-2 text-right">{formatNumber(budget.absorptionPct)}%</td>
                  <td className="px-3 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </section>
  )
}
