'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, Check, Compass, Loader2, PieChart } from 'lucide-react'
import { clsx } from 'clsx'
import type { AnnualPlanDivisionCode } from '@/lib/annual-plan-divisions'

type BudgetStatus = 'sesuai' | 'mendekati' | 'diBawah' | 'over' | 'pending'

type RekapMonth = { month: number; plan: number; actual: number }

type RekapRow = {
  division: AnnualPlanDivisionCode
  label: string
  programCount: number
  planYear: number
  actualYear: number
  remaining: number
  absorptionPct: number
  status: BudgetStatus
  months: RekapMonth[]
}

type RekapPayload = {
  year: number
  rows: RekapRow[]
  total: {
    programCount: number
    planYear: number
    actualYear: number
    remaining: number
    absorptionPct: number
    months: RekapMonth[]
  }
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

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
const formatCompact = (value: number) => {
  const safe = Number(value) || 0
  if (safe === 0) return '0'
  if (safe >= 1_000_000) return `${Math.round(safe / 1_000_000)} jt`
  if (safe >= 1_000) return `${Math.round(safe / 1_000)} rb`
  return formatNumber(safe)
}

export function AnnualPlanBudgetRekap({
  year,
  refreshKey = 0,
  onSelectDivision,
}: {
  year: number
  refreshKey?: number
  onSelectDivision?: (division: AnnualPlanDivisionCode) => void
}) {
  const [data, setData] = useState<RekapPayload | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/annual-plan/rekap?year=${year}`, { cache: 'no-store' })
      if (!res.ok) throw new Error('Gagal memuat rekap anggaran.')
      const payload = (await res.json()) as RekapPayload
      setData(payload)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat rekap anggaran.')
      setData(null)
    } finally {
      setIsLoading(false)
    }
  }, [year])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  const steps = data
    ? (() => {
        const totalPrograms = data.total.programCount
        const divisionsWithItems = data.rows.filter((row) => row.programCount > 0).length
        const list: Array<{ title: string; desc: string; done: boolean }> = [
          {
            title: 'Impor / Isi Rincian',
            desc:
              totalPrograms > 0
                ? `${formatNumber(totalPrograms)} program tersimpan`
                : 'Belum ada rincian — impor berkas Excel atau tambah manual',
            done: totalPrograms > 0,
          },
          {
            title: 'Cek Rincian',
            desc:
              totalPrograms > 0
                ? `${divisionsWithItems} dari ${data.rows.length} sub-divisi terisi`
                : 'Verifikasi program & nominal bulanan',
            done: totalPrograms > 0,
          },
          {
            title: 'Rekap Otomatis',
            desc:
              totalPrograms > 0
                ? `Total rencana ${formatRupiah(data.total.planYear)}`
                : 'Ringkasan terisi otomatis',
            done: totalPrograms > 0,
          },
          {
            title: 'Realisasi & Monitoring',
            desc:
              data.total.actualYear > 0
                ? `Realisasi ${formatRupiah(data.total.actualYear)} · serap ${formatNumber(
                    data.total.absorptionPct
                  )}%`
                : 'Isi/impor realisasi untuk memantau serapan',
            done: data.total.actualYear > 0,
          },
        ]
        return list
      })()
    : []
  const activeStep = steps.findIndex((step) => !step.done)

  return (
    <>
      {data && !isLoading && !error && (
        <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
          <div className="flex items-start gap-2">
            <Compass className="mt-0.5 h-4 w-4 text-ink-muted" />
            <div>
              <h2 className="text-base font-semibold text-ink">Alur Anggaran {year}</h2>
              <p className="mt-1 text-sm text-ink-muted">
                Empat langkah dari berkas Excel sampai pemantauan serapan — satu berkas jadi sumber tunggal.
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => {
              const isActive = index === activeStep
              return (
                <div
                  key={step.title}
                  className={clsx(
                    'rounded-lg border px-3 py-2',
                    step.done
                      ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/50'
                      : isActive
                        ? 'border-brand bg-brand/5'
                        : 'border-line bg-surface-muted'
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={clsx(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                        step.done
                          ? 'bg-emerald-600 text-white'
                          : isActive
                            ? 'bg-brand text-white'
                            : 'bg-line text-ink-muted'
                      )}
                    >
                      {step.done ? <Check className="h-3 w-3" /> : index + 1}
                    </span>
                    <span className="text-sm font-semibold text-ink">{step.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{step.desc}</p>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex items-start gap-2">
          <PieChart className="mt-0.5 h-4 w-4 text-ink-muted" />
        <div>
          <h2 className="text-base font-semibold text-ink">Rekap Anggaran per Sub-Divisi {year}</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Ringkasan rencana vs realisasi anggaran seluruh sub-divisi. Klik nama sub-divisi untuk melihat
            rinciannya.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="mt-4 inline-flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat rekap anggaran...
        </div>
      ) : error ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : !data ? null : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
              <span className="text-xs font-medium text-ink-muted">Total Rencana</span>
              <p className="mt-1 text-sm font-semibold text-ink">{formatRupiah(data.total.planYear)}</p>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
              <span className="text-xs font-medium text-ink-muted">Total Realisasi</span>
              <p className="mt-1 text-sm font-semibold text-ink">{formatRupiah(data.total.actualYear)}</p>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
              <span className="text-xs font-medium text-ink-muted">% Serap</span>
              <p
                className={clsx(
                  'mt-1 text-sm font-semibold',
                  data.total.absorptionPct >= 90 ? 'text-emerald-600 dark:text-emerald-400' : 'text-ink'
                )}
              >
                {formatNumber(data.total.absorptionPct)}%
              </p>
            </div>
            <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
              <span className="text-xs font-medium text-ink-muted">Sisa Anggaran</span>
              <p
                className={clsx(
                  'mt-1 text-sm font-semibold',
                  data.total.remaining < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ink'
                )}
              >
                {formatRupiah(data.total.remaining)}
              </p>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[1080px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                  <th className="px-3 py-2 font-medium">Sub-Divisi</th>
                  <th className="px-3 py-2 text-right font-medium">Program</th>
                  {MONTH_LABELS.map((label) => (
                    <th key={label} className="px-2 py-2 text-right font-medium">
                      {label}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right font-medium">Total Rencana</th>
                  <th className="px-3 py-2 text-right font-medium">Realisasi</th>
                  <th className="px-3 py-2 text-right font-medium">%Serap</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => {
                  const meta = BUDGET_STATUS_META[row.status]
                  return (
                    <tr key={row.division} className="border-b border-line last:border-0 hover:bg-surface-muted/60">
                      <td className="px-3 py-2">
                        {onSelectDivision ? (
                          <button
                            type="button"
                            onClick={() => onSelectDivision(row.division)}
                            className="font-medium text-brand underline-offset-2 hover:underline"
                          >
                            {row.label}
                          </button>
                        ) : (
                          <span className="font-medium text-ink">{row.label}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-ink-muted">{formatNumber(row.programCount)}</td>
                      {row.months.map((month) => (
                        <td key={month.month} className="px-2 py-2 text-right text-ink-muted">
                          {month.plan > 0 ? formatCompact(month.plan) : '—'}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right font-semibold text-ink">{formatRupiah(row.planYear)}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatRupiah(row.actualYear)}</td>
                      <td className="px-3 py-2 text-right text-ink">
                        {row.planYear > 0 ? `${formatNumber(row.absorptionPct)}%` : '—'}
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
                  <td className="px-3 py-2" colSpan={2}>
                    Total
                  </td>
                  {data.total.months.map((month) => (
                    <td key={month.month} className="px-2 py-2 text-right">
                      {month.plan > 0 ? formatCompact(month.plan) : '—'}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right">{formatRupiah(data.total.planYear)}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(data.total.actualYear)}</td>
                  <td className="px-3 py-2 text-right">{formatNumber(data.total.absorptionPct)}%</td>
                  <td className="px-3 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-ink-muted">
            Angka bulanan dalam juta/ribu rupiah (dibulatkan). Total ditampilkan penuh.
          </p>
        </>
      )}
      </div>
    </>
  )
}
