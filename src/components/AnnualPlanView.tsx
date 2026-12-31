'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertCircle, CalendarRange, Check, Layers, Loader2, MapPinned, Save, Target } from 'lucide-react'
import { clsx } from 'clsx'
import { AnnualPlanDesaTab } from '@/components/AnnualPlanDesaTab'
import { AnnualPlanControlPanel } from '@/components/AnnualPlanControlPanel'
import { AnnualPlanBudgetPanel } from '@/components/AnnualPlanBudgetPanel'
import {
  ANNUAL_PLAN_DIVISIONS,
  type AnnualPlanDivisionCode,
} from '@/lib/annual-plan-divisions'

type PlanTabKey = 'desa' | 'control-panel'

type MonthTarget = { month: number; target: number; budget: number; note: string | null }

type AnnualPlanConfig = {
  year: number
  division: AnnualPlanDivisionCode
  annualTarget: number
  annualBudget: number
  note: string | null
  months: MonthTarget[]
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

const TABS: Array<{ key: PlanTabKey; label: string; icon: typeof Target }> = [
  { key: 'desa', label: 'Peta Target Desa', icon: MapPinned },
  { key: 'control-panel', label: 'Control Panel', icon: Target },
]

const formatNumber = (value: number) => new Intl.NumberFormat('id-ID').format(Number(value) || 0)
const formatRupiah = (value: number) => `Rp ${new Intl.NumberFormat('id-ID').format(Number(value) || 0)}`

/**
 * Menu Rencana Tahunan khusus Manager Pemasaran & Pelayanan.
 * Mencakup seluruh sub-divisi (Penjualan, CS, NOC, Creator Digital) dengan
 * target KPI + anggaran tahunan/bulanan, serta peta target desa khusus Penjualan.
 */
export function AnnualPlanView({ canMutate }: { canMutate: boolean }) {
  const currentYear = new Date().getFullYear()
  const [year, setYear] = useState(currentYear)
  const [division, setDivision] = useState<AnnualPlanDivisionCode>('PENJUALAN')
  const [activeTab, setActiveTab] = useState<PlanTabKey>('desa')
  const [annualTarget, setAnnualTarget] = useState(0)
  const [annualBudget, setAnnualBudget] = useState(0)
  const [note, setNote] = useState('')
  const [months, setMonths] = useState<MonthTarget[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [hasBudgetItems, setHasBudgetItems] = useState(false)

  const yearOptions = useMemo(
    () => Array.from({ length: 6 }, (_, index) => currentYear - 1 + index),
    [currentYear]
  )

  const divisionMeta = useMemo(
    () => ANNUAL_PLAN_DIVISIONS.find((item) => item.code === division) ?? ANNUAL_PLAN_DIVISIONS[0],
    [division]
  )

  const loadConfig = useCallback(async (targetYear: number, targetDivision: AnnualPlanDivisionCode) => {
    setIsLoading(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch(
        `/api/annual-plan/config?year=${targetYear}&division=${targetDivision}`,
        { cache: 'no-store' }
      )
      if (!res.ok) throw new Error('Gagal memuat konfigurasi rencana tahunan.')
      const data = (await res.json()) as AnnualPlanConfig
      setAnnualTarget(Number(data.annualTarget) || 0)
      setAnnualBudget(Number(data.annualBudget) || 0)
      setNote(data.note ?? '')
      setMonths(Array.isArray(data.months) ? data.months : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat konfigurasi rencana tahunan.')
      setAnnualTarget(0)
      setAnnualBudget(0)
      setNote('')
      setMonths([])
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadConfig(year, division)
  }, [loadConfig, year, division])

  const totalMonthly = months.reduce((sum, item) => sum + (Number(item.target) || 0), 0)
  const totalMonthlyBudget = months.reduce((sum, item) => sum + (Number(item.budget) || 0), 0)

  const updateMonthTarget = (month: number, value: string) => {
    const target = Math.max(0, Math.trunc(Number(value) || 0))
    setMonths((prev) => prev.map((item) => (item.month === month ? { ...item, target } : item)))
  }

  const updateMonthBudget = (month: number, value: string) => {
    const budget = Math.max(0, Math.trunc(Number(value) || 0))
    setMonths((prev) => prev.map((item) => (item.month === month ? { ...item, budget } : item)))
  }

  const handleSave = async () => {
    if (isSaving || !canMutate) return
    setIsSaving(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/annual-plan/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, division, annualTarget, annualBudget, note, months }),
      })
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(payload?.error || 'Gagal menyimpan konfigurasi rencana tahunan.')
      }
      const data = (await res.json()) as AnnualPlanConfig
      setAnnualTarget(Number(data.annualTarget) || 0)
      setAnnualBudget(Number(data.annualBudget) || 0)
      setNote(data.note ?? '')
      setMonths(Array.isArray(data.months) ? data.months : [])
      setMessage(`Target & anggaran ${divisionMeta.label} berhasil disimpan.`)
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi rencana tahunan.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleBudgetChanged = useCallback(() => {
    void loadConfig(year, division)
    setRefreshKey((key) => key + 1)
  }, [loadConfig, year, division])

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">Rencana Tahunan</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Perencanaan target KPI dan anggaran tahunan seluruh sub-divisi, beserta monitoring pencapaiannya.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'control-panel' && (
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs">
              <Layers className="h-4 w-4 text-ink-muted" />
              <span className="sr-only">Pilih sub-divisi</span>
              <select
                aria-label="Pilih sub-divisi"
                value={division}
                onChange={(event) => setDivision(event.target.value as AnnualPlanDivisionCode)}
                className="bg-transparent font-semibold text-ink outline-none"
              >
                {ANNUAL_PLAN_DIVISIONS.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs">
            <CalendarRange className="h-4 w-4 text-ink-muted" />
            <span className="sr-only">Pilih tahun rencana</span>
            <select
              aria-label="Pilih tahun rencana"
              value={year}
              onChange={(event) => setYear(Number(event.target.value) || currentYear)}
              className="bg-transparent font-semibold text-ink outline-none"
            >
              {yearOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="flex gap-1 border-b border-line">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={clsx(
                '-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'border-brand text-ink'
                  : 'border-transparent text-ink-muted hover:text-ink'
              )}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          )
        })}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          <Check className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {activeTab === 'desa' ? (
        <AnnualPlanDesaTab year={year} canMutate={canMutate} onYearChange={setYear} />
      ) : (
        <section className="space-y-4">
          <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
            <h2 className="text-base font-semibold text-ink">Target &amp; Anggaran {divisionMeta.label}</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Target {divisionMeta.kpiLabel} dan anggaran {divisionMeta.label} untuk tahun {year}. Rincian
              bulanan dipakai sebagai dasar monitoring pada Control Panel.
            </p>

            {isLoading ? (
              <div className="mt-4 inline-flex items-center gap-2 text-sm text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memuat konfigurasi...
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block">
                    <span className="text-xs font-medium text-ink-muted">Target Tahunan ({divisionMeta.unit})</span>
                    <input
                      type="number"
                      min={0}
                      value={annualTarget}
                      disabled={!canMutate}
                      onChange={(event) => setAnnualTarget(Math.max(0, Math.trunc(Number(event.target.value) || 0)))}
                      className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink outline-none focus:border-brand disabled:opacity-60"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-ink-muted">Anggaran Tahunan (Rp)</span>
                    <input
                      type="number"
                      min={0}
                      value={annualBudget}
                      disabled={!canMutate || hasBudgetItems}
                      onChange={(event) => setAnnualBudget(Math.max(0, Math.trunc(Number(event.target.value) || 0)))}
                      className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink outline-none focus:border-brand disabled:opacity-60"
                    />
                    {hasBudgetItems && (
                      <span className="mt-1 block text-[11px] text-ink-muted">
                        Dihitung otomatis dari rincian anggaran.
                      </span>
                    )}
                  </label>
                  <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
                    <span className="text-xs font-medium text-ink-muted">Total Rencana Bulanan</span>
                    <p className="mt-1 text-sm font-semibold text-ink">
                      {formatNumber(totalMonthly)} {divisionMeta.unit}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {totalMonthly === annualTarget
                        ? 'Sesuai target tahunan'
                        : `Selisih ${formatNumber(totalMonthly - annualTarget)} dari target tahunan`}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-ink">{formatRupiah(totalMonthlyBudget)}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {totalMonthlyBudget === annualBudget
                        ? 'Sesuai anggaran tahunan'
                        : `Selisih ${formatRupiah(totalMonthlyBudget - annualBudget)} dari anggaran tahunan`}
                    </p>
                  </div>
                  <label className="block">
                    <span className="text-xs font-medium text-ink-muted">Catatan</span>
                    <input
                      type="text"
                      value={note}
                      disabled={!canMutate}
                      placeholder="Opsional"
                      onChange={(event) => setNote(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand disabled:opacity-60"
                    />
                  </label>
                </div>

                <div>
                  <span className="text-xs font-medium text-ink-muted">
                    Target Wajib per Bulan ({divisionMeta.unit})
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                    {months.map((item) => (
                      <label key={item.month} className="block">
                        <span className="text-[11px] font-medium text-ink-muted">
                          {MONTH_LABELS[item.month - 1]}
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={item.target}
                          disabled={!canMutate}
                          onChange={(event) => updateMonthTarget(item.month, event.target.value)}
                          className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-ink outline-none focus:border-brand disabled:opacity-60"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-xs font-medium text-ink-muted">Anggaran per Bulan (Rp)</span>
                  {hasBudgetItems && (
                    <span className="mt-1 block text-[11px] text-ink-muted">
                      Dihitung otomatis dari rincian anggaran di bawah.
                    </span>
                  )}
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                    {months.map((item) => (
                      <label key={item.month} className="block">
                        <span className="text-[11px] font-medium text-ink-muted">
                          {MONTH_LABELS[item.month - 1]}
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={item.budget}
                          disabled={!canMutate || hasBudgetItems}
                          onChange={(event) => updateMonthBudget(item.month, event.target.value)}
                          className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm text-ink outline-none focus:border-brand disabled:opacity-60"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {canMutate && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleSave()}
                      disabled={isSaving}
                      className="inline-flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-50"
                    >
                      {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      {isSaving ? 'Menyimpan...' : 'Simpan Target & Anggaran'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <AnnualPlanBudgetPanel
            year={year}
            division={division}
            divisionLabel={divisionMeta.label}
            canMutate={canMutate}
            onChanged={handleBudgetChanged}
            onItemsCountChange={(count) => setHasBudgetItems(count > 0)}
            onYearChange={setYear}
          />

          <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
            <h2 className="text-base font-semibold text-ink">Control Panel</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Monitoring otomatis target vs realisasi {divisionMeta.kpiLabel} untuk sub-divisi{' '}
              {divisionMeta.label}, beserta kartu ringkasan, grafik, dan rincian anggaran bulanan.
            </p>
            <div className="mt-4">
              <AnnualPlanControlPanel year={year} division={division} refreshKey={refreshKey} />
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
